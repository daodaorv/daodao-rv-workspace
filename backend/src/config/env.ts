import { originalUrlSchema } from '../lib/original-url.js'
import dotenv from 'dotenv'
import { z } from 'zod'
import { assertMySqlDatabaseUrl } from '../lib/mysql-database-readiness.js'

if (process.env.NODE_ENV !== 'test') dotenv.config()

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(39217),
  JWT_SECRET: z.string().min(16).default('dev_access_secret_replace_me'),
  CORS_ALLOWED_ORIGINS: z.string().default(''),
  JWT_EXPIRES_IN: z.string().default('1h'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  DATABASE_URL: z.string().min(1),
  UPLOAD_BASE_DIR: z.string().default('./storage/uploads'),
  PUBLIC_BASE_URL: originalUrlSchema.default('http://127.0.0.1:39217'),
  OSS_ENDPOINT: z.string().default(''),
  OSS_REGION: z.string().default('cn-shenzhen'),
  OSS_BUCKET: z.string().default('daodaorv-media-prod'),
  OSS_ACCESS_KEY_ID: z.string().default(''),
  OSS_ACCESS_KEY_SECRET: z.string().default(''),
  OSS_MEDIA_BASE_URL: originalUrlSchema.default('https://media.daodaorv.com'),
  CHANNEL_CALLBACK_SECRETS: z.string().default('')
  ,ISOLATED_TEST_TOKEN: z.string().default('')
})

export const env = schema.parse(process.env)
assertMySqlDatabaseUrl(env.DATABASE_URL)
