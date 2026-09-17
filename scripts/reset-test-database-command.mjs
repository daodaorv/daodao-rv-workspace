import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseSimpleEnvSource } from './docker-backend.lib.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(root, '.env')
const fileEnv = fs.existsSync(envPath)
  ? parseSimpleEnvSource(fs.readFileSync(envPath, 'utf8'))
  : {}

process.env.NODE_ENV ||= fileEnv.NODE_ENV || 'test'
process.env.TEST_DATABASE_URL ||= fileEnv.TEST_DATABASE_URL
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || ''
process.env.ALLOW_TEST_DATA_MUTATION ||= fileEnv.ALLOW_TEST_DATA_MUTATION || 'true'

await import('./reset-test-database.mjs')
