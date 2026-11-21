import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['tests/rental-payment-progression.unit.test.ts', 'tests/rental-guarantee.unit.test.ts'], environment: 'node' } })
