export async function runWithCleanup({ cleanup, run }) {
  await cleanup()

  try {
    return await run()
  } finally {
    await cleanup().catch(() => null)
  }
}
