import { defineConfig } from 'vitest/config'

// Pure pricing tests must not initialize or reset a database.
export default defineConfig({ test: { include: ['tests/daily-rental-coupon.test.ts'], environment: 'node' } })
