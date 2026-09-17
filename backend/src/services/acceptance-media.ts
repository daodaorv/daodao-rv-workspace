import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { env } from '../config/env.js'
import { createHttpError } from '../routes/admin-helpers.js'

const directory = path.resolve(env.UPLOAD_BASE_DIR, '..', 'private-vehicle-acceptance')
export const acceptanceMediaKind = (taskId: string) => `vehicle-acceptance:${taskId}`
export const acceptancePaperKind = (taskId: string) => `vehicle-acceptance-paper:${taskId}`

export async function saveAcceptancePhoto(app: FastifyInstance, request: FastifyRequest, taskId: string, paper = false) {
  const part = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } })
  if (!part) throw createHttpError(400, '请选择车况照片')
  const types: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }
  const extension = types[part.mimetype]
  if (!extension) throw createHttpError(400, '仅支持JPG、PNG和WebP照片')
  const data = await part.toBuffer()
  const valid = part.mimetype === 'image/jpeg' ? data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : part.mimetype === 'image/png' ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
  if (!valid || part.file.truncated) throw createHttpError(400, '照片内容无效或超过5MB')
  await mkdir(directory, { recursive: true })
  const filename = `${randomUUID()}${extension}`
  const filePath = path.join(directory, filename)
  await writeFile(filePath, data, { flag: 'wx' })
  try {
    const asset = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "FulfillmentTask" WHERE "id" = ${taskId} FOR UPDATE`
      const task = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId } })
      if (!['pending', 'accepted', 'in_progress'].includes(task.status)) throw createHttpError(409, '任务已结束，不能上传验收照片')
      const acceptance = await tx.vehicleAcceptance.findUnique({ where: { taskId }, select: { status: true } })
      if (paper ? acceptance?.status !== 'awaiting_signatures' : acceptance && acceptance.status !== 'draft') throw createHttpError(409, paper ? '仅待签署版本可以回传纸签照片' : '验收资料已冻结，不能再上传照片')
      if (request.user.userType === 'mobile_admin' && task.assigneeId !== request.user.sub) throw createHttpError(409, '任务已改派，请刷新')
      const kind = paper ? acceptancePaperKind(taskId) : acceptanceMediaKind(taskId)
      if (await tx.fileAsset.count({ where: { kind } }) >= 100) throw createHttpError(409, '本次验收照片已达到100张上限')
      return tx.fileAsset.create({ data: { kind, url: '', path: filePath, filename, mimeType: part.mimetype, size: data.length, uploadedBy: request.user.sub } })
    })
    return { id: asset.id, mimeType: asset.mimeType, size: asset.size }
  } catch (error) {
    await unlink(filePath).catch(() => undefined)
    throw error
  }
}

export function acceptancePhotoStream(filePath: string) {
  ensurePrivatePath(filePath)
  return createReadStream(filePath)
}

function ensurePrivatePath(filePath: string) {
  const relative = path.relative(directory, path.resolve(filePath))
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw createHttpError(404, '照片不存在')
}

export async function acceptancePhotoDataUrl(filePath: string, mimeType: string) {
  ensurePrivatePath(filePath)
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) throw createHttpError(409, '照片格式无效')
  try { return `data:${mimeType};base64,${(await readFile(filePath)).toString('base64')}` }
  catch { throw createHttpError(409, '照片文件缺失，请恢复后再打印完整单据') }
}
