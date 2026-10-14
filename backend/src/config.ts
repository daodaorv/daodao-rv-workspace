import { env } from './config/env.js'
import { validateSecurityConfig } from './config/security.js'

export interface AppConfig {
  nodeEnv: string
  port: number
  databaseUrl: string
  jwtSecret: string
  refreshTokenTtlDays: number
  publicBaseUrl: string
  uploadBaseDir: string
  corsAllowedOrigins: string[]
  isolatedTestToken: string
}

export function getConfig(): AppConfig {
  const corsAllowedOrigins = validateSecurityConfig(env.NODE_ENV, env.JWT_SECRET, env.CORS_ALLOWED_ORIGINS)

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    publicBaseUrl: env.PUBLIC_BASE_URL,
    uploadBaseDir: env.UPLOAD_BASE_DIR,
    corsAllowedOrigins
    ,isolatedTestToken: env.ISOLATED_TEST_TOKEN
  }
}
