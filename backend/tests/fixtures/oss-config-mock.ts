import type { OssRuntimeConfig } from '../../src/services/oss-config-service.js'
import { createMemoryOssClient } from './memory-oss.js'

// Import this module through vi.mock in a success-path contract test. It does
// not read server settings, credentials or the network.
export const memoryOss = createMemoryOssClient({ mediaBaseUrl: 'https://media.test' })
export const testOssConfig: OssRuntimeConfig = {
  enabled: true,
  endpoint: 'https://oss.test.invalid',
  region: 'oss-cn-test',
  bucket: 'contract-test-only',
  accessKeyId: 'test-only-id',
  accessKeySecret: 'test-only-secret',
  mediaBaseUrl: 'https://media.test',
  pathPrefix: ''
}

export async function resolveOssConfig() {
  return { ...testOssConfig }
}

export function isOssConfigUsable(config: OssRuntimeConfig) {
  return config.enabled && Boolean(config.endpoint && config.region && config.bucket && config.accessKeyId && config.accessKeySecret)
}

export function createOssClient(config: OssRuntimeConfig) {
  return isOssConfigUsable(config) ? memoryOss : null
}

export function ossObjectKey(config: OssRuntimeConfig, key: string) {
  return [config.pathPrefix, key].filter(Boolean).join('/')
}
