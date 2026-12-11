import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { evidenceQuery, watermarkedPhoto } from './acceptance-watermark.js'
import { canEditAcceptanceTask } from './rental-handoff-scope.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError } from '../routes/admin-helpers.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from './oss-config-service.js'
import { persistOssAsset, readOssAssetContent } from './media-asset-service.js'
import type { MediaDescriptor } from '../lib/media-contract.js'

export const acceptanceMediaKind = (taskId: string) => `vehicle-acceptance:${taskId}`

export async function saveAcceptancePhoto(
  app: FastifyInstance,
  request: FastifyRequest,
  taskId: string,
  vehicleLabel: string,
  action: string,
  channel: 'mobile' | 'pc'
) {
  const part = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } })
  if (!part) throw createHttpError(400, '请选择车况照片')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(part.mimetype))
    throw createHttpError(400, '仅支持JPG、PNG和WebP照片')
  const data = await part.toBuffer()
  const valid =
    part.mimetype === 'image/jpeg'
      ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      : part.mimetype === 'image/png'
        ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
  if (!valid || part.file.truncated) throw createHttpError(400, '照片内容无效或超过5MB')
  const kind = acceptanceMediaKind(taskId)
  const parsed = evidenceQuery.safeParse(request.query)
  if (!parsed.success) throw createHttpError(400, '请提供有效的照片来源、部位和采集信息')
  const { source, capturedAt, latitude, longitude, accuracy, locationAt, place, label } = parsed.data
  if (source === 'camera' && (channel !== 'mobile' || request.user.userType !== 'staff'))
    throw createHttpError(400, '现场拍摄仅支持移动管理端')
  const receivedAt = new Date()
  if (capturedAt && Date.parse(capturedAt) > receivedAt.getTime() + 60000)
    throw createHttpError(400, '拍摄时间不能晚于上传时间')
  try {
    await sharp(data, { limitInputPixels: 40000000 }).resize(1, 1).toBuffer()
  } catch {
    throw createHttpError(400, '照片损坏或尺寸过大，请重新选择')
  }
  const requestKey = createHash('sha256')
    .update(JSON.stringify([taskId, request.user.sub, parsed.data.requestKey]))
    .digest('hex')
  const findReceipt = () => app.prisma.acceptancePhotoEvidence.findUnique({
    where: { requestKey },
    select: { asset: { select: { id: true, mimeType: true, size: true } } }
  })
  const prior = await findReceipt()
  if (prior) return prior.asset
  async function assertEditable(tx: Prisma.TransactionClient) {
    await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
    const task = await tx.fulfillmentTask.findUniqueOrThrow({
      where: { id: taskId },
      include: { order: true, intake: { select: { storeId: true } } }
    })
    if (!['pending', 'accepted', 'in_progress'].includes(task.status))
      throw createHttpError(409, '任务已结束，不能上传验收照片')
    const acceptance = await tx.vehicleAcceptance.findUnique({ where: { taskId }, select: { status: true } })
    if (acceptance && acceptance.status !== 'draft')
      throw createHttpError(409, '验收资料已冻结，不能再上传照片')
    if (request.user.userType === 'staff' && !(await canEditAcceptanceTask(tx, request.user.sub, task, request.user.sessionId)))
      throw createHttpError(409, '订单节点权限已变化，请刷新')
    if ((await tx.fileAsset.count({ where: { kind } })) >= 100)
      throw createHttpError(409, '本次验收照片已达到100张上限')
  }
  await app.prisma.$transaction(assertEditable)
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，验收照片上传失败')
  const descriptor: MediaDescriptor = {
    domain: 'vehicle-acceptance',
    entityId: taskId,
    purpose: 'photo',
    visibility: 'private'
  }
  const asset = await persistOssAsset({
    descriptor,
    filename: part.filename,
    mimeType: part.mimetype,
    buffer: data,
    kind,
    mediaBaseUrl: config.mediaBaseUrl,
    pathPrefix: config.pathPrefix,
    uploadedBy: request.user.sub,
    storage: {
      put: async (key, content, options) => {
        await client.put(key, content, options)
      },
      delete: async (key) => {
        await client.delete(key)
      }
    },
    database: {
      create: (input) =>
        app.prisma.$transaction(async (tx) => {
          await assertEditable(tx)
          const row = await tx.fileAsset.create({ data: input })
          await tx.acceptancePhotoEvidence.create({
            data: {
              assetId: row.id,
              requestKey,
              vehicleLabel,
              action,
              label,
              source,
              receivedAt,
              capturedAt: capturedAt ? new Date(capturedAt) : null,
              latitude,
              longitude,
              accuracy,
              locationAt: locationAt ? new Date(locationAt) : null,
              place
            }
          })
          await tx.fileAssetReference.create({
            data: {
              assetId: row.id,
              ownerType: 'vehicle-acceptance-task',
              ownerId: taskId,
              field: 'photos',
              purpose: 'evidence',
              visibility: 'private'
            }
          })
          return { ...input, id: row.id }
        })
    }
  }).catch(async (error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const receipt = await findReceipt()
      if (receipt) return receipt.asset
    }
    throw error
  })
  return { id: asset.id, mimeType: asset.mimeType, size: asset.size }
}

export async function acceptancePhotoContent(
  app: FastifyInstance,
  asset: { id: string; storageProvider: string; objectKey: string | null; mimeType: string },
  original = false
) {
  if (asset.storageProvider !== 'oss' || !asset.objectKey) throw createHttpError(409, '验收照片尚未进入 OSS')
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，无法读取验收照片')
  const data = await readOssAssetContent({
    objectKey: asset.objectKey,
    storage: { get: (key) => client.get(key) }
  })
  const evidence = original
    ? null
    : await app.prisma.acceptancePhotoEvidence.findUnique({ where: { assetId: asset.id } })
  return evidence ? watermarkedPhoto(data, evidence, asset.mimeType) : data
}
export async function acceptancePhotoDataUrl(
  app: FastifyInstance,
  asset: { id: string; storageProvider: string; objectKey: string | null; mimeType: string }
) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType))
    throw createHttpError(409, '照片格式无效')
  try {
    return `data:${asset.mimeType};base64,${(await acceptancePhotoContent(app, asset)).toString('base64')}`
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createHttpError(409, '照片文件缺失，请恢复后再打印完整单据')
  }
}
