import { describe, expect, it } from 'vitest'
import { validateSecurityConfig } from '../src/config/security.js'

describe('生产安全配置', () => {
  it.each(['dev_access_secret_replace_me', 'daodao-dev-jwt-secret', 'short'])('拒绝弱密钥 %s', secret => {
    expect(() => validateSecurityConfig('production', secret, 'https://admin.example.test')).toThrow('JWT_SECRET')
  })
  it.each(['*', 'https://example.test/path', 'https://user:pass@example.test', 'file:///tmp', 'https://example.test?q=x'])('拒绝无效来源 %s', origin => {
    expect(() => validateSecurityConfig('production', 'a'.repeat(32), origin)).toThrow('CORS_ALLOWED_ORIGINS')
  })
  it('生产必须有来源且去除重复来源', () => {
    expect(() => validateSecurityConfig('production', 'a'.repeat(32), '')).toThrow('CORS_ALLOWED_ORIGINS')
    expect(validateSecurityConfig('production', 'a'.repeat(32), 'https://admin.example.test, https://admin.example.test')).toEqual(['https://admin.example.test'])
  })
  it('开发环境允许空白名单', () => {
    expect(validateSecurityConfig('development', 'daodao-dev-jwt-secret', '')).toEqual([])
  })
})
