import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError } from '../routes/admin-helpers.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from './oss-config-service.js'
import { persistOssAsset, readOssAssetContent } from './media-asset-service.js'
import type { MediaDescriptor } from '../lib/media-contract.js'

export const acceptanceMediaKind = (taskId: string) => `vehicle-acceptance:${taskId}`
export const acceptancePaperKind = (taskId: string) => `vehicle-acceptance-paper:${taskId}`

export async function saveAcceptancePhoto(app: FastifyInstance, request: FastifyRequest, taskId: string, paper = false) {
  const part = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } })
  if (!part) throw createHttpError(400, '请选择车况照片')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(part.mimetype)) throw createHttpError(400, '仅支持JPG、PNG和WebP照片')
  const data = await part.toBuffer()
  const valid = part.mimetype === 'image/jpeg' ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : part.mimetype === 'image/png' ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
  if (!valid || part.file.truncated) throw createHttpError(400, '照片内容无效或超过5MB')
  const kind = paper ? acceptancePaperKind(taskId) : acceptanceMediaKind(taskId)
  await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${taskId} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId } })
      if (!['pending', 'accepted', 'in_progress'].includes(task.status)) throw createHttpError(409, '任务已结束，不能上传验收照片')
      const acceptance = await tx.vehicleAcceptance.findUnique({ where: { taskId }, select: { status: true } })
      if (paper ? acceptance?.status !== 'awaiting_signatures' : acceptance && acceptance.status !== 'draft') throw createHttpError(409, paper ? '仅待签署版本可以回传纸签照片' : '验收资料已冻结，不能再上传照片')
      if (request.user.userType === 'mobile_admin' && task.assigneeId !== request.user.sub) throw createHttpError(409, '任务已改派，请刷新')
      if (await tx.fileAsset.count({ where: { kind } }) >= 100) throw createHttpError(409, '本次验收照片已达到100张上限')
  })
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，验收照片上传失败')
  const descriptor: MediaDescriptor = { domain: 'vehicle-acceptance', entityId: taskId, purpose: paper ? 'paper' : 'photo', visibility: 'private' }
  const asset = await persistOssAsset({ descriptor, filename: part.filename, mimeType: part.mimetype, buffer: data, kind, mediaBaseUrl: config.mediaBaseUrl, pathPrefix: config.pathPrefix, uploadedBy: request.user.sub, storage: { put: async (key, content, options) => { await client.put(key, content, options) }, delete: async key => { await client.delete(key) } }, database: { create: async input => { const row = await app.prisma.fileAsset.create({ data: input }); return { ...input, id: row.id } } } })
  await app.prisma.fileAssetReference.create({ data: {
    assetId: asset.id,
    ownerType: 'vehicle-acceptance-task',
    ownerId: taskId,
    field: paper ? 'paperPhotos' : 'photos',
    purpose: paper ? 'paper' : 'evidence',
    visibility: 'private'
  } }).catch(async error => {
    try { await client.delete(asset.objectKey) } catch { /* best effort compensation */ }
    await app.prisma.fileAsset.delete({ where: { id: asset.id } }).catch(() => undefined)
    throw error
  })
  return { id: asset.id, mimeType: asset.mimeType, size: asset.size }
}

export async function acceptancePhotoContent(app: FastifyInstance, asset: { storageProvider: string; objectKey: string | null; mimeType: string }) {
  if (asset.storageProvider !== 'oss' || !asset.objectKey) throw createHttpError(409, '验收照片尚未进入 OSS')
  const config = await resolveOssConfig(app.prisma)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用，无法读取验收照片')
  return readOssAssetContent({ objectKey: asset.objectKey, storage: { get: key => client.get(key) } })
}

export async function acceptancePhotoDataUrl(app: FastifyInstance, asset: { storageProvider: string; objectKey: string | null; mimeType: string }) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(asset.mimeType)) throw createHttpError(409, '照片格式无效')
  try { return `data:${asset.mimeType};base64,${(await acceptancePhotoContent(app, asset)).toString('base64')}` }
  catch (error) { if (error && typeof error === 'object' && 'statusCode' in error) throw error; throw createHttpError(409, '照片文件缺失，请恢复后再打印完整单据') }
}
