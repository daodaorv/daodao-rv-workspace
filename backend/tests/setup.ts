import { assertTestDataMutationAllowed } from '../src/lib/test-data-mutation-guard.js'

process.env.NODE_ENV = process.env.NODE_ENV ?? 'test'
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test_secret_1234567890'
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h'
process.env.REFRESH_TOKEN_TTL_DAYS = process.env.REFRESH_TOKEN_TTL_DAYS ?? '30'
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? 'http://127.0.0.1:3001'
process.env.UPLOAD_BASE_DIR = process.env.UPLOAD_BASE_DIR ?? './storage/test-uploads'
process.env.CHANNEL_CALLBACK_SECRETS = process.env.CHANNEL_CALLBACK_SECRETS ?? 'prod_bank:test_bank_secret,prod_insurer:test_insurer_secret'
// CI deliberately leaves TEST_DATABASE_URL empty so the guarded runner can
// derive a fresh daodao_test_run_* database from DATABASE_URL. Treat an empty
// value as unset; nullish coalescing would otherwise erase the derived URL.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL

assertTestDataMutationAllowed()
