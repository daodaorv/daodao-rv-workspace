import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { nanoid } from 'nanoid'
import OSS from 'ali-oss'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { env } from '../config/env.js'

function createBadRequest(message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = 400
  return error
}

export async function persistMultipartUpload(
  app: FastifyInstance,
  request: FastifyRequest,
  kind: string,
  options?: { mediaOnly: boolean; maxBytes: number }
) {
  const part = await request.file(options ? { limits: { fileSize: options.maxBytes, files: 1 } } : undefined)
  if (!part) {
    throw createBadRequest('缂哄皯鏂囦欢')
  }

  const directory = path.resolve(env.UPLOAD_BASE_DIR, kind)
  await mkdir(directory, { recursive: true })

  const extensions: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/quicktime': '.mov' }
  if (options?.mediaOnly && !extensions[part.mimetype]) throw createBadRequest('仅支持 JPG、PNG、WebP 图片及 MP4、MOV 视频')
  const extension = options?.mediaOnly ? extensions[part.mimetype] : path.extname(part.filename) || '.jpg'
  const filename = `${Date.now()}-${nanoid(8)}${extension}`
  const absolutePath = path.join(directory, filename)
  const buffer = await part.toBuffer()
  if (options?.mediaOnly) {
    const valid = part.mimetype === 'image/jpeg' ? buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      : part.mimetype === 'image/png' ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : part.mimetype === 'image/webp' ? buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'
      : buffer.toString('ascii', 4, 8) === 'ftyp'
    if (!valid) throw createBadRequest('文件内容与图片或视频类型不符')
  }
  const publicPath = `/uploads/${kind}/${filename}`
  const useOss = Boolean(env.OSS_ENDPOINT && env.OSS_ACCESS_KEY_ID && env.OSS_ACCESS_KEY_SECRET && (options?.mediaOnly || kind === 'vehicle-models' || kind === 'community' || kind === 'ratings'))
  let url = `${env.PUBLIC_BASE_URL}${publicPath}`
  let storedPath = absolutePath
  if (useOss) {
    const client = new OSS({ region: env.OSS_REGION, endpoint: env.OSS_ENDPOINT, accessKeyId: env.OSS_ACCESS_KEY_ID, accessKeySecret: env.OSS_ACCESS_KEY_SECRET, bucket: env.OSS_BUCKET, secure: true })
    const objectKey = `${kind}/${filename}`
    await client.put(objectKey, buffer, { mime: part.mimetype })
    storedPath = objectKey
    url = `${env.OSS_MEDIA_BASE_URL}/${objectKey}`
  } else {
    await writeFile(absolutePath, buffer)
  }

  const asset = await app.prisma.fileAsset.create({
    data: {
      kind,
      url,
      path: storedPath,
      filename: part.filename,
      mimeType: part.mimetype,
      size: buffer.length,
      uploadedBy: request.user?.sub
    }
  })

  return {
    id: asset.id,
    mimeType: asset.mimeType,
    url,
    publicPath
  }
}
