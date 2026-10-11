import { Readable } from 'node:stream'

export type MemoryOssFailureOperation = 'put' | 'delete' | 'get' | 'getStream' | 'list' | 'head'

export interface MemoryOssObject {
  key: string
  content: Buffer
  mime?: string
  acl: 'private' | 'public-read'
  createdAt: Date
  etag: string
}

export interface MemoryOssPutOptions {
  mime?: string
  headers?: Record<string, string | undefined>
  [key: string]: unknown
}

export interface MemoryOssClientOptions {
  /** Optional base URL included in ali-oss compatible put responses. */
  mediaBaseUrl?: string
}

/**
 * Deterministic, process-local OSS replacement for tests.
 *
 * It intentionally models the guarantees required by media persistence:
 * private/public ACL, forbid-overwrite, object reads, listing and injectable
 * dependency failures. It never reads credentials or the filesystem.
 */
export class MemoryOssClient {
  private readonly objects = new Map<string, MemoryOssObject>()
  private readonly failures = new Map<MemoryOssFailureOperation, Error>()
  private readonly options: MemoryOssClientOptions

  constructor(options: MemoryOssClientOptions = {}) {
    this.options = options
  }

  setFailure(operation: MemoryOssFailureOperation, error: Error | string = `${operation} failed`) {
    this.failures.set(operation, typeof error === 'string' ? new Error(error) : error)
  }

  clearFailure(operation?: MemoryOssFailureOperation) {
    if (operation) this.failures.delete(operation)
    else this.failures.clear()
  }

  clear() {
    this.objects.clear()
    this.clearFailure()
  }

  has(key: string) {
    return this.objects.has(key)
  }

  object(key: string) {
    const object = this.objects.get(key)
    return object ? { ...object, content: Buffer.from(object.content), createdAt: new Date(object.createdAt) } : undefined
  }

  keys() {
    return [...this.objects.keys()]
  }

  private fail(operation: MemoryOssFailureOperation) {
    const error = this.failures.get(operation)
    if (error) throw error
  }

  async put(key: string, content: Buffer | Uint8Array | string, options: MemoryOssPutOptions = {}) {
    this.fail('put')
    if (!key || key.includes('..')) throw new Error('Invalid object key')
    const forbidOverwrite = options.headers?.['x-oss-forbid-overwrite'] === 'true'
    if (forbidOverwrite && this.objects.has(key)) throw new Error(`Object already exists: ${key}`)
    const acl = options.headers?.['x-oss-object-acl'] === 'private' ? 'private' : 'public-read'
    const buffer = Buffer.isBuffer(content) ? Buffer.from(content) : Buffer.from(content)
    const now = new Date()
    const etag = `"${Buffer.from(`${key}:${buffer.length}`).toString('base64url')}"`
    this.objects.set(key, { key, content: buffer, mime: options.mime, acl, createdAt: now, etag })
    return { name: key, url: this.options.mediaBaseUrl ? `${this.options.mediaBaseUrl.replace(/\/$/u, '')}/${key}` : key, res: { status: 200, headers: { etag } } }
  }

  async delete(key: string) {
    this.fail('delete')
    this.objects.delete(key)
    return { res: { status: 204 } }
  }

  async get(key: string) {
    this.fail('get')
    const object = this.objects.get(key)
    if (!object) throw new Error(`NoSuchKey: ${key}`)
    return { content: Buffer.from(object.content), res: { status: 200, headers: { 'content-type': object.mime ?? 'application/octet-stream', etag: object.etag } } }
  }

  async getStream(key: string) {
    this.fail('getStream')
    const object = this.objects.get(key)
    if (!object) throw new Error(`NoSuchKey: ${key}`)
    return { stream: Readable.from([Buffer.from(object.content)]), res: { status: 200, headers: { 'content-type': object.mime ?? 'application/octet-stream', etag: object.etag } } }
  }

  async head(key: string) {
    this.fail('head')
    const object = this.objects.get(key)
    if (!object) throw new Error(`NoSuchKey: ${key}`)
    return { meta: { 'content-type': object.mime ?? 'application/octet-stream', 'content-length': String(object.content.length), etag: object.etag, 'x-oss-object-acl': object.acl }, res: { status: 200 } }
  }

  async list(query: { prefix?: string; 'max-keys'?: number } = {}) {
    this.fail('list')
    const prefix = query.prefix ?? ''
    const maxKeys = query['max-keys'] ?? 1000
    const objects = [...this.objects.values()]
      .filter(object => object.key.startsWith(prefix))
      .sort((left, right) => left.key.localeCompare(right.key))
      .slice(0, maxKeys)
      .map(object => ({ name: object.key, size: object.content.length, etag: object.etag, lastModified: object.createdAt.toISOString() }))
    return { objects, isTruncated: objects.length === maxKeys }
  }
}

export function createMemoryOssClient(options?: MemoryOssClientOptions) {
  return new MemoryOssClient(options)
}
