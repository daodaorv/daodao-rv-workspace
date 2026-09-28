/** Serial polling: no overlapping requests, bounded requests, cancellable on route disposal. */
export function startReceptionPolling(
  task: (signal: AbortSignal) => Promise<void>,
  onError: () => void,
  hidden: () => boolean = () => document.hidden
) {
  let stopped = false
  let failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  const schedule = () => {
    if (!stopped) timer = setTimeout(tick, Math.min(30000, (hidden() ? 10000 : 3000) * 2 ** failures))
  }
  const tick = async () => {
    if (stopped || active) return
    const controller = new AbortController()
    active = controller
    const timeout = setTimeout(() => controller.abort(), 12000)
    try { await task(controller.signal); failures = 0 }
    catch { if (!stopped) { failures = Math.min(failures + 1, 4); onError() } }
    finally { clearTimeout(timeout); active = undefined; schedule() }
  }
  const resume = () => {
    if (!hidden() && !stopped && !active) { clearTimeout(timer); void tick() }
  }
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('online', resume)
  schedule()
  return () => {
    stopped = true; clearTimeout(timer); active?.abort()
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
  }
}
