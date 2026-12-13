import { defineConfig } from 'vitest/config'

// Scoped-role unit tests use in-memory grants, not a database.
export default defineConfig({ test: { include: ['tests/headquarters-role-grants.test.ts'], environment: 'node' } })
