import { publicLibraryPrefixes } from './media-library-selection.js'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { businessMediaFolder } from '../services/business-media-folder.js'
import { nanoid } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { env } from '../config/env.js'
import { createOssClient, isOssConfigUsable, ossObjectKey, resolveOssConfig } from '../services/oss-config-service.js'
import { persistOssAsset, type MediaAssetDatabase } from '../services/media-asset-service.js'
import type { MediaDescriptor, MediaDomain } from './media-contract.js'
import { isActiveUpload, isPublicUploadPath } from './public-upload-policy.js'
import { createBusinessHttpError } from './http-error.js'

function createBadRequest(message: string) {
  return createBusinessHttpError(400, message)
}

function relativeAssetPath(value: unknown, filename: string) {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : filename
  const normalized = raw.replaceAll('\\', '/')
  if (normalized.startsWith('/') || normalized.split('/').some(segment => segment === '..')) throw createBadRequest('文件夹路径无效')
  const segments = normalized.split('/').filter(segment => segment && segment !== '.')
  if (!segments.length) throw createBadRequest('文件夹路径无效')
  return segments.join('/')
}

export const proofMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const

export async function persistMultipartUpload(
  app: FastifyInstance,
  request: FastifyRequest,
  kind: string,
  options: ({ mediaOnly: true; allowedMimeTypes?: readonly string[] } | { mediaOnly: false; allowedMimeTypes: readonly string[] }) & {
    maxBytes: number
    allowLibrarySelection?: boolean
    imageOnly?: boolean
    archive?: { domain: MediaDomain; ownerId: string; title: string }
    mediaDescriptor?: MediaDescriptor
    persistMediaAsset?: MediaAssetDatabase['create']
    validateFile?: (input: { filename: string; mimetype: string; buffer: Buffer }) => void
  }
) {
  if (!options || (!options.mediaOnly && !options.allowedMimeTypes?.length)) throw createBadRequest('缺少上传类型限制')
  if (options.allowLibrarySelection && options.mediaDescriptor?.visibility === 'public' && request.headers['content-type']?.split(';')[0].trim() === 'application/json') {
    const body = request.body as { assetId?: unknown } | null
    if (typeof body?.assetId !== 'string' || !body.assetId.trim()) throw createBadRequest('请选择素材')
    const config = await resolveOssConfig(app.prisma)
    const asset = await app.prisma.fileAsset.findFirst({ where: { id: body.assetId, OR: publicLibraryPrefixes(config.pathPrefix).map(prefix => ({ objectKey: { startsWith: prefix } })) }, select: { id: true, mimeType: true, url: true } })
    if (!asset?.url || !/^(image|video)\//.test(asset.mimeType)) throw createBadRequest('素材不存在或不可选用')
    if (options.imageOnly && !asset.mimeType.startsWith('image/')) throw createBadRequest('该位置只支持图片')
    return { ...asset, publicPath: '', cleanup: undefined }
  }
  const part = await request.file({ limits: { fileSize: options.maxBytes, files: 1 } })
  if (!part) {
    throw createBadRequest('缺少上传文件')
  }

  const buffer = await part.toBuffer()
  if (isActiveUpload(part.filename, part.mimetype, buffer)) throw createBadRequest('不支持上传 HTML、SVG、JS、XML 等主动内容文件')
  if (options.allowedMimeTypes && !options.allowedMimeTypes.includes(part.mimetype)) {
    throw createBadRequest(`不支持的文件类型：${part.mimetype || 'unknown'}`)
  }
  options.validateFile?.({ filename: part.filename, mimetype: part.mimetype, buffer })
  if (options.imageOnly && !['image/jpeg', 'image/png', 'image/webp'].includes(part.mimetype)) throw createBadRequest('仅支持图片：JPG、PNG、WebP')

  const directory = path.resolve(env.UPLOAD_BASE_DIR, kind)

  const extensions: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/quicktime': '.mov' }
  if (options.mediaOnly && !extensions[part.mimetype]) throw createBadRequest('仅支持 JPG、PNG、WebP 图片及 MP4、MOV 视频')
  const extension = !options.mediaOnly && part.mimetype === 'application/pdf' ? '.pdf' : extensions[part.mimetype]
  if (!Object.hasOwn(extensions, part.mimetype) && extension !== '.pdf') throw createBadRequest('不支持的文件类型')
  const filename = `${Date.now()}-${nanoid(8)}${extension}`
  const relativePathField = part.fields?.relativePath
  const relativePathValue = relativePathField && !Array.isArray(relativePathField) && relativePathField.type === 'field' ? relativePathField.value : undefined
  const relativePath = relativeAssetPath(relativePathValue, part.filename)
  const relativeDirectory = path.posix.dirname(relativePath)
  const objectSuffix = relativeDirectory === '.' ? `${kind}/${filename}` : `${kind}/${relativeDirectory}/${filename}`
  const absolutePath = path.join(directory, filename)
  const valid = extension === '.pdf' ? buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))
    : part.mimetype === 'image/jpeg' ? buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : part.mimetype === 'image/png' ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : part.mimetype === 'image/webp' ? buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP'
    : buffer.toString('latin1', 4, 8) === 'ftyp'
  if (!valid) throw createBadRequest('文件内容与声明类型不符')
  if (options.mediaDescriptor) {
    const ossConfig = await resolveOssConfig(app.prisma)
    const client = createOssClient(ossConfig)
    if (!client || !isOssConfigUsable(ossConfig)) throw createBusinessHttpError(503, 'OSS 当前不可用，媒体上传失败')
    const archive = options.archive
    const selectedField = kind === 'media-library' ? part.fields?.folderId : undefined
    const selectedId = selectedField && !Array.isArray(selectedField) && selectedField.type === 'field' ? String(selectedField.value).trim() : ''
    const selectedFolder = selectedId ? await app.prisma.mediaAssetFolder.findUnique({ where: { id: selectedId } }) : null
    if (selectedId && !selectedFolder) throw createBadRequest('所选素材目录已不存在，请刷新后重试')
    const folder = archive ? await businessMediaFolder(app.prisma, archive.domain, archive.ownerId, archive.title) : selectedFolder
    const stored = await persistOssAsset({
      descriptor: { ...options.mediaDescriptor, domain: archive?.domain ?? options.mediaDescriptor.domain,
        entityId: archive?.ownerId ?? selectedFolder?.id ?? options.mediaDescriptor.entityId, archiveFolderName: folder?.name },
      filename: part.filename,
      mimeType: part.mimetype,
      buffer,
      kind,
      mediaBaseUrl: ossConfig.mediaBaseUrl,
      pathPrefix: ossConfig.pathPrefix,
      uploadedBy: request.user?.sub,
      storage: {
        put: async (key, content, uploadOptions) => { await client.put(key, content, uploadOptions) },
        delete: async key => { await client.delete(key) }
      },
      database: { create: options.persistMediaAsset ?? (async data => { const asset = await app.prisma.fileAsset.create({ data: { ...data, ...(folder ? { folderId: folder.id } : {}), ...(kind === 'media-library' ? { relativePath } : {}) } }); return { ...data, id: asset.id } }) }
    })
    return {
      id: stored.id,
      mimeType: part.mimetype,
      url: stored.url,
      publicPath: '',
      cleanup: async () => {
        await app.prisma.fileAsset.delete({ where: { id: stored.id } })
        await client.delete(stored.objectKey)
      }
    }
  }
  await mkdir(directory, { recursive: true })
  const publicPath = `/uploads/${kind}/${filename}`
  const ossConfig = await resolveOssConfig(app.prisma)
  const isPublic = isPublicUploadPath(`${kind}/${filename}`)
  const useOss = Boolean(isPublic && ossConfig.enabled && ossConfig.endpoint && ossConfig.accessKeyId && ossConfig.accessKeySecret && ossConfig.bucket && (options.mediaOnly || kind === 'community' || kind === 'ratings'))
  let url = isPublic ? `${env.PUBLIC_BASE_URL}${publicPath}` : ''
  let storedPath = absolutePath
  let storageProvider = 'local'
  let mirrorStatus = 'not_configured'
  let objectKey: string | null = null
  if (useOss) {
    const client = createOssClient(ossConfig)
    objectKey = ossObjectKey(ossConfig, objectSuffix)
    try {
      if (!client) throw new Error('OSS 配置不完整')
      await client.put(objectKey, buffer, { mime: part.mimetype })
      storedPath = objectKey
      url = `${ossConfig.mediaBaseUrl}/${objectKey}`
      storageProvider = 'oss'
      mirrorStatus = 'synced'
    } catch {
      // OSS 短暂不可用时保留本地文件和可追踪的待同步状态。
      await writeFile(absolutePath, buffer)
      mirrorStatus = 'pending'
    }
  } else {
    await writeFile(absolutePath, buffer)
  }

  const asset = await app.prisma.fileAsset.create({
    data: {
      kind,
      url,
      path: storedPath,
      filename: part.filename,
      relativePath,
      mimeType: part.mimetype,
      size: buffer.length,
      uploadedBy: request.user?.sub,
      storageProvider,
      mirrorStatus,
      objectKey
    }
  })

  return {
    id: asset.id,
    mimeType: asset.mimeType,
    url,
    publicPath
  }
}
