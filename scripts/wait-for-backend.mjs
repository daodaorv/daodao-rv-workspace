import { fileURLToPath } from 'node:url'
import { readRuntimeConfig } from './dev-runtime-config.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const baseUrl = process.env.BACKEND_READY_URL || readRuntimeConfig(root).readyUrl
const timeoutMs = Number(process.env.BACKEND_READY_TIMEOUT_MS || 120000)
const startedAt = Date.now()

while (Date.now() - startedAt < timeoutMs) {
  try {
    const response = await fetch(baseUrl)
    if (response.ok) {
      console.log(`backend ready: ${baseUrl}`)
      process.exit(0)
    }
  } catch {
    // Wait and retry.
  }

  await new Promise((resolve) => setTimeout(resolve, 2000))
}

throw new Error(`backend not ready within ${timeoutMs}ms: ${baseUrl}`)

