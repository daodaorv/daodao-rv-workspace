import { afterEach, describe, expect, it, vi } from 'vitest'
import { startReceptionPolling } from '@/modules/customer-service/reception-polling'

afterEach(() => vi.useRealTimers())
describe('reception polling lifecycle', () => {
  it('polls every 3s, never overlaps, and aborts on disposal', async () => {
    vi.useFakeTimers()
    let resolve!: () => void
    const task = vi.fn(() => new Promise<void>((r) => { resolve = r }))
    const stop = startReceptionPolling(task, vi.fn(), () => false)
    await vi.advanceTimersByTimeAsync(3000)
    expect(task).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(6000)
    expect(task).toHaveBeenCalledTimes(1)
    resolve(); await vi.advanceTimersByTimeAsync(3000)
    expect(task).toHaveBeenCalledTimes(2)
    const signal = (task.mock.calls as unknown as Array<[AbortSignal]>)[1]![0]
    stop(); expect(signal.aborted).toBe(true)
    resolve(); await vi.advanceTimersByTimeAsync(60000)
    expect(task).toHaveBeenCalledTimes(2)
  })
  it('backs off after failure and returns to normal cadence after recovery', async () => {
    vi.useFakeTimers()
    const task = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const error = vi.fn(), stop = startReceptionPolling(task, error, () => false)
    await vi.advanceTimersByTimeAsync(3000); expect(error).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5999); expect(task).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1); expect(task).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3000); expect(task).toHaveBeenCalledTimes(3)
    stop()
  })
  it('slows down when hidden and refreshes immediately on returning to foreground', async () => {
    vi.useFakeTimers(); let hidden = true
    const task = vi.fn().mockResolvedValue(undefined), stop = startReceptionPolling(task, vi.fn(), () => hidden)
    await vi.advanceTimersByTimeAsync(9999); expect(task).not.toHaveBeenCalled()
    hidden = false; document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0); expect(task).toHaveBeenCalledOnce()
    stop(); document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(30000); expect(task).toHaveBeenCalledOnce()
  })
})
