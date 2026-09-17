const baseUrl = process.env.BACKEND_READY_URL || 'http://127.0.0.1:3001/ready'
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

