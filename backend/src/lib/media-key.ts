import { isMediaPurposeAllowed, type MediaDescriptor } from './media-contract.js'

function assertSegment(value: string, message: string) {
  if (!value.trim() || value === '.' || value === '..' || value.includes('/') || value.includes('\\') || value.includes('..') || [...value].some((char) => char.charCodeAt(0) < 0x20)) {
    throw new Error(message)
  }
}

function normalizeFilename(filename: string) {
  const value = filename.trim().replaceAll('\\', '/')
  if (!value || value.split('/').some(segment => segment === '..')) throw new Error('文件名无效')
  const base = value.split('/').filter(Boolean).pop() ?? ''
  if (!base || base === '.' || base === '..') throw new Error('文件名无效')
  const normalized = base.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')
  if (!normalized) throw new Error('文件名无效')
  return normalized
}

export function buildMediaObjectKey(descriptor: MediaDescriptor, filename: string) {
  assertSegment(descriptor.domain, '媒体目录标识无效')
  assertSegment(descriptor.entityId, '媒体目录标识无效')
  assertSegment(descriptor.purpose, '媒体目录标识无效')
  assertSegment(descriptor.visibility, '媒体目录标识无效')
  if (!isMediaPurposeAllowed(descriptor.domain, descriptor.purpose)) throw new Error('媒体用途与业务域不匹配')
  if (descriptor.draftSessionId) {
    assertSegment(descriptor.draftSessionId, '上传会话标识无效')
    return `${descriptor.visibility}/draft/${descriptor.draftSessionId}/${descriptor.purpose}/${normalizeFilename(filename)}`
  }
  if (descriptor.archiveFolderName && descriptor.visibility === 'public') {
    const folder = descriptor.archiveFolderName.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 120) || '素材'
    return `public/${descriptor.domain}/${descriptor.entityId}/${folder}/${normalizeFilename(filename)}`
  }
  return `${descriptor.visibility}/${descriptor.domain}/${descriptor.entityId}/${descriptor.purpose}/${normalizeFilename(filename)}`
}

/**
 * Checks an already persisted OSS key against one exact media descriptor.
 * The optional pathPrefix is the configured bucket namespace and is stripped
 * only as a whole path segment; substring matches are deliberately rejected.
 */
export function matchesMediaObjectKey(objectKey: string | null | undefined, descriptor: MediaDescriptor, pathPrefix = '') {
  if (!objectKey || descriptor.draftSessionId) return false
  try {
    assertSegment(descriptor.domain, '媒体目录标识无效')
    assertSegment(descriptor.entityId, '媒体目录标识无效')
    assertSegment(descriptor.purpose, '媒体目录标识无效')
    assertSegment(descriptor.visibility, '媒体目录标识无效')
    if (!isMediaPurposeAllowed(descriptor.domain, descriptor.purpose)) return false
    const normalizedPrefix = pathPrefix.trim().replace(/^\/+|\/+$/g, '')
    if (normalizedPrefix.includes('\\') || (normalizedPrefix && normalizedPrefix.split('/').some((segment) => !segment || segment === '.' || segment === '..'))) return false
    const prefix = [normalizedPrefix, descriptor.visibility, descriptor.domain, descriptor.entityId, descriptor.purpose]
      .filter(Boolean)
      .join('/') + '/'
    if (objectKey.includes('\\') || [...objectKey].some((char) => char.charCodeAt(0) < 0x20)) return false
    const filename = objectKey.slice(prefix.length)
    return objectKey.startsWith(prefix) && filename.length > 0 && filename !== '.' && filename !== '..' && !filename.includes('/')
  } catch {
    return false
  }
}
