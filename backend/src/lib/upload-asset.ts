import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { nanoid } from 'nanoid'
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
  kind: string
) {
  const part = await request.file()
  if (!part) {
    throw createBadRequest('缂哄皯鏂囦欢')
  }

  const directory = path.resolve(env.UPLOAD_BASE_DIR, kind)
  await mkdir(directory, { recursive: true })

  const extension = path.extname(part.filename) || '.jpg'
  const filename = `${Date.now()}-${nanoid(8)}${extension}`
  const absolutePath = path.join(directory, filename)
  const buffer = await part.toBuffer()
  await writeFile(absolutePath, buffer)

  const publicPath = `/uploads/${kind}/${filename}`
  const url = `${env.PUBLIC_BASE_URL}${publicPath}`

  await app.prisma.fileAsset.create({
    data: {
      kind,
      url,
      path: absolutePath,
      filename: part.filename,
      mimeType: part.mimetype,
      size: buffer.length,
      uploadedBy: request.user?.sub
    }
  })

  return {
    url,
    publicPath
  }
}
