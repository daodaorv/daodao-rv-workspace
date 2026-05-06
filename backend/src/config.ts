import { env } from './config/env.js'

export interface AppConfig {
  nodeEnv: string
  port: number
  databaseUrl: string
  jwtSecret: string
  refreshTokenTtlDays: number
  publicBaseUrl: string
  uploadBaseDir: string
}

export function getConfig(): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    publicBaseUrl: env.PUBLIC_BASE_URL,
    uploadBaseDir: env.UPLOAD_BASE_DIR
  }
}
