export function validateSecurityConfig(nodeEnv: string, jwtSecret: string, origins: string) {
  if (nodeEnv === 'production' && (jwtSecret.length < 32 || ['dev_access_secret_replace_me', 'daodao-dev-jwt-secret'].includes(jwtSecret))) {
    throw new Error('生产环境必须配置至少 32 位的独立 JWT_SECRET')
  }
  const allowedOrigins = [...new Set(origins.split(',').map(value => value.trim()).filter(Boolean))]
  for (const origin of allowedOrigins) {
    let url: URL
    try { url = new URL(origin) } catch { throw new Error('CORS_ALLOWED_ORIGINS 必须为完整的 HTTP/HTTPS 来源') }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error('CORS_ALLOWED_ORIGINS 不允许通配符、路径、凭证或查询参数')
    }
  }
  if (nodeEnv === 'production' && !allowedOrigins.length) throw new Error('生产环境必须配置 CORS_ALLOWED_ORIGINS')
  return allowedOrigins
}
