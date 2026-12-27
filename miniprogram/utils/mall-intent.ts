import type { MallCancelledAppointment } from './mall-progress'
export type MallIntentState = { busy: boolean; message: string; success: '' | 'lead' | 'appointment'; uncertain?: boolean }
type Dependencies = {
  session: () => string
  submitMallLead: (data: { listingId: string }) => Promise<unknown>
  submitViewingAppointment: (data: { listingId: string; slotId: string; idempotencyKey: string; contact: { source: string } }) => Promise<unknown>
  onChange: (state: MallIntentState) => void
}

function idle(): MallIntentState { return { busy: false, message: '', success: '' } }

function unknownResult(): MallIntentState {
  return { ...idle(), uncertain: true, message: '未能确认提交结果，请先查看本人进度' }
}

function hasReceipt(value: unknown): value is { id: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('id' in value)) return false
  return typeof value.id === 'string' && /^\S+$/.test(value.id)
}

export function createMallIntent(deps: Dependencies) {
  let visible = false
  let disposed = false
  let owner = ''
  let generation = 0
  let busy = false
  const keys = new Map<string, string>()
  const completed = new Set<string>()
  const appointments = new Map<string, string>()
  const cancellations = new Map<string, Set<string>>()
  const uncertain = new Set<string>()
  let pending = new Set<string>()
  function reset(session: string) {
    generation++
    busy = false
    if (session !== owner) {
      keys.clear()
      completed.clear()
      appointments.clear()
      cancellations.clear()
      uncertain.clear()
      pending = new Set<string>()
      owner = session
    }
    deps.onChange(idle())
  }
  function show() {
    if (disposed) return
    const session = deps.session()
    if (!visible || owner !== session) reset(session)
    visible = true
  }
  function hide() {
    if (disposed) return
    visible = false
    reset(deps.session())
  }
  let sequence = 0
  function nextKey() {
    return `mall-${Date.now()}-${(++sequence).toString(36).padStart(5, '0')}${Math.random().toString(36).slice(2)}`
  }
  async function submit(listingId: string, slotId?: string) {
    if (!visible) return
    const session = deps.session()
    if (!session || session !== owner) return reset(session)
    if (busy || !listingId.trim() || (slotId !== undefined && !slotId.trim())) return
    const ticket = generation
    const intent = JSON.stringify([listingId, slotId])
    const success = slotId ? 'appointment' : 'lead'
    const message = slotId ? '看车预约已提交' : '咨询已提交'
    if (completed.has(intent)) return deps.onChange({ ...idle(), success, message: slotId ? '已提交过该时段的预约，请查看最新进度' : message })
    if (uncertain.has(intent)) return deps.onChange(unknownResult())
    const active = pending
    if (active.has(intent)) return deps.onChange({ ...idle(), message: '正在确认提交结果，请勿重复提交' })
    active.add(intent)
    busy = true
    deps.onChange({ ...idle(), busy: true })
    let result: MallIntentState
    let receipt: unknown
    try {
      if (slotId) {
        const send = (idempotencyKey: string) => {
          keys.set(intent, idempotencyKey)
          return deps.submitViewingAppointment({ listingId, slotId, idempotencyKey, contact: { source: 'miniprogram' } })
        }
        const matches = (value: unknown): value is { id: string; status: string } => hasReceipt(value) &&
          'listingId' in value && value.listingId === listingId && 'slotId' in value && value.slotId === slotId &&
          'status' in value && typeof value.status === 'string'
        // 取消事件只能提示刷新。未知创建必须由本次手动操作用原键核对，不能凭同槽换键。
        const evidence = new Set(cancellations.get(intent))
        receipt = await send(keys.get(intent) ?? nextKey())
        if (matches(receipt) && receipt.status === 'cancelled' && evidence.has(receipt.id) &&
          visible && !disposed && generation === ticket && active === pending && session === deps.session()) {
          cancellations.delete(intent)
          receipt = await send(nextKey())
        }
        const valid = matches(receipt) && ['requested', 'confirmed'].includes(receipt.status) &&
          !evidence.has(receipt.id) && !cancellations.get(intent)?.has(receipt.id)
        result = valid ? { ...idle(), success, message } : unknownResult()
      } else {
        receipt = await deps.submitMallLead({ listingId })
        result = hasReceipt(receipt) ? { ...idle(), success, message } : unknownResult()
      }
    } catch (error) {
      const status = (error as { statusCode?: number } | null)?.statusCode
      // 2xx 也可能只有截断的响应，不能据此认定写入失败并重发咨询。
      const rejected = typeof status === 'number' && status >= 400 && status < 500 && status !== 408
      result = rejected ? { ...idle(), message: '提交未通过，请核对后重试' } : unknownResult()
    }
    active.delete(intent)
    if (active !== pending || disposed) return
    if (session === deps.session()) {
      if (result.success) {
        completed.add(intent)
        if (slotId && hasReceipt(receipt)) {
          appointments.set(receipt.id, intent)
          cancellations.delete(intent)
        }
      }
      if (!slotId && result.uncertain) uncertain.add(intent)
    }
    if (ticket !== generation || !visible) return
    if (session !== deps.session()) return reset(deps.session())
    busy = false
    deps.onChange(result)
  }
  return {
    show, hide,
    releaseCancelled(value: MallCancelledAppointment) {
      if (disposed || !owner || owner !== deps.session() || !hasReceipt(value) || value.status !== 'cancelled') return false
      const intent = JSON.stringify([value.listingId, value.slotId])
      if (!keys.has(intent)) return false
      if (completed.has(intent)) {
        if (appointments.get(value.id) !== intent || pending.has(intent)) return false
        appointments.delete(value.id)
        completed.delete(intent)
        keys.delete(intent)
      } else {
        const evidence = cancellations.get(intent) ?? new Set<string>()
        if (evidence.has(value.id)) return false
        evidence.add(value.id)
        cancellations.set(intent, evidence)
      }
      return true
    },
    dispose() { if (!disposed) { visible = false; disposed = true; reset('') } },
    lead: (listingId: string) => submit(listingId),
    appointment: (listingId: string, slotId: string) => submit(listingId, slotId)
  }
}

export type MallSellState = { busy: boolean; message: string; success: boolean; canRetry: boolean; locked: boolean }
type SellInput = { brandModelText: string; phone: string; images: string[] }
type SellDependencies = {
  session: () => string
  submitSellApplication: (data: { brandModelText: string; contact: { phone: string }; vehicleInfo: { description: string } }) => Promise<{ id: string }>
  uploadSellApplicationImage: (id: string, path: string, key: string) => Promise<{ assetId: string }>
  onChange: (state: MallSellState) => void
}

function sellIdle(): MallSellState {
  return { busy: false, message: '', success: false, canRetry: false, locked: false }
}

export function createMallSell(deps: SellDependencies) {
  let visible = false
  let disposed = false
  let owner = ''
  let generation = 0
  let applicationId = ''
  let remaining: { path: string; key: string }[] = []
  let state = sellIdle()
  function publish(next: MallSellState) {
    state = next
    if (visible) deps.onChange({ ...next })
  }
  function reset(session: string) {
    generation++
    owner = session
    applicationId = ''
    remaining = []
    publish(sellIdle())
  }
  function current(ticket: number) {
    if (disposed || ticket !== generation) return false
    const session = deps.session()
    if (session && owner === session) return true
    reset(session)
    return false
  }
  function show() {
    if (disposed) return
    visible = true
    const session = deps.session()
    if (owner !== session) reset(session)
    else deps.onChange({ ...state })
  }
  function hide() {
    if (disposed) return
    visible = false
    if (owner !== deps.session()) reset('')
    deps.onChange(sellIdle())
  }
  function incomplete() {
    publish({ ...sellIdle(), locked: true, canRetry: true, message: '卖车意向已提交，部分图片上传失败，请重试' })
  }
  async function upload(ticket: number) {
    while (remaining.length) {
      if (!current(ticket)) return
      if (!visible) return incomplete()
      try {
        const result = await deps.uploadSellApplicationImage(applicationId, remaining[0].path, remaining[0].key)
        if (!current(ticket)) return
        if (!result?.assetId) return incomplete()
        remaining.shift()
      } catch {
        if (current(ticket)) incomplete()
        return
      }
    }
    if (current(ticket)) publish({ ...sellIdle(), locked: true, success: true, message: '卖车意向已提交' })
  }
  async function submit(input: SellInput) {
    const ticket = generation
    if (!visible || !current(ticket) || state.locked) return
    const brandModelText = input.brandModelText.trim()
    const phone = input.phone.trim()
    if (!brandModelText || !phone) return publish({ ...sellIdle(), message: '请填写车辆和联系电话' })
    if (input.images.length > 20) return publish({ ...sellIdle(), message: '最多上传20张图片' })
    remaining = input.images.map((path, index) => ({ path, key: `mall-image-${index}-${Date.now()}-${Math.random().toString(36).slice(2)}` }))
    publish({ ...sellIdle(), busy: true, locked: true })
    try {
      const result = await deps.submitSellApplication({ brandModelText, contact: { phone }, vehicleInfo: { description: brandModelText } })
      if (!current(ticket)) return
      if (!result?.id?.trim()) throw new Error('缺少申请编号')
      applicationId = result.id
    } catch (error) {
      if (!current(ticket)) return
      remaining = []
      const status = (error as { statusCode?: number } | null)?.statusCode
      if (status === 400 || status === 422) return publish({ ...sellIdle(), message: '资料未通过校验，请检查后重试' })
      return publish({ ...sellIdle(), locked: true, message: '未能确认提交结果，请先查看本人进度，避免重复提交' })
    }
    await upload(ticket)
  }
  async function retryImages() {
    const ticket = generation
    if (!visible || !current(ticket) || !state.canRetry || !applicationId) return
    publish({ ...sellIdle(), busy: true, locked: true })
    await upload(ticket)
  }
  return { show, hide, submit, retryImages, dispose() { if (!disposed) { hide(); disposed = true; reset('') } } }
}
