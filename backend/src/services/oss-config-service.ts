import { openSystemConfig } from './system-settings-service.js'
import OSS from 'ali-oss'
import type { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'

export interface OssRuntimeConfig {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  accessKeySecret: string
  mediaBaseUrl: string
  pathPrefix: string
}

export async function resolveOssConfig(db?: Pick<PrismaClient, 'systemConfig'>): Promise<OssRuntimeConfig> {
  const record = db ? await db.systemConfig.findUnique({ where: { category: 'oss' } }) : null
  const value = record?.value && typeof record.value === 'object' && !Array.isArray(record.value)
    ? openSystemConfig('oss', record.value)
    : {}
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : Boolean(env.OSS_ENDPOINT && env.OSS_ACCESS_KEY_ID && env.OSS_ACCESS_KEY_SECRET),
    endpoint: String(value.endpoint ?? env.OSS_ENDPOINT ?? '').trim(),
    region: String(value.region ?? env.OSS_REGION ?? 'cn-shenzhen').trim(),
    bucket: String(value.bucket ?? env.OSS_BUCKET ?? '').trim(),
    accessKeyId: String(value.accessKeyId ?? env.OSS_ACCESS_KEY_ID ?? '').trim(),
    accessKeySecret: String(value.accessKeySecret ?? env.OSS_ACCESS_KEY_SECRET ?? '').trim(),
    mediaBaseUrl: String(value.mediaBaseUrl ?? env.OSS_MEDIA_BASE_URL ?? '').trim().replace(/\/$/, ''),
    pathPrefix: String(value.pathPrefix ?? '').trim().replace(/^\/+|\/+$/g, '')
  }
}

export function isOssConfigUsable(config: OssRuntimeConfig) {
  return config.enabled && Boolean(config.endpoint && config.region && config.bucket && config.accessKeyId && config.accessKeySecret)
}

export function createOssClient(config: OssRuntimeConfig) {
  if (!isOssConfigUsable(config)) return null
  // Respect an explicitly configured HTTP endpoint for local and CI object
  // storage. Cloud OSS endpoints remain HTTPS by default when no scheme is
  // supplied or when the endpoint uses HTTPS.
  const secure = !config.endpoint.trim().toLowerCase().startsWith('http://')
  return new OSS({ region: config.region, endpoint: config.endpoint, accessKeyId: config.accessKeyId, accessKeySecret: config.accessKeySecret, bucket: config.bucket, secure })
}

export function ossObjectKey(config: OssRuntimeConfig, key: string) {
  return [config.pathPrefix, key].filter(Boolean).join('/')
}
