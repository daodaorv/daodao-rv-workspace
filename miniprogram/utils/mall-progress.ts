export type MallCancelledAppointment = { id: string; listingId: string; slotId: string; status: 'cancelled' }
export type MallProgressRow = { id: string; label: string; time: string; canCancel: boolean }
export type MallProgressState = {
  phase: 'loggedOut' | 'loading' | 'ready' | 'error'
  leads: MallProgressRow[]
  appointments: MallProgressRow[]
  applications: MallProgressRow[]
  cancelling: boolean
  message: string
}

type Dependencies = {
  /** 仅供比较的会话代次，未登录返回空串。 */
  session: () => string
  getMyMallProgress: () => Promise<{ leads: unknown; appointments: unknown; applications: unknown }>
  cancelViewingAppointment: (id: string) => Promise<unknown>
  onCancelled?: (value: MallCancelledAppointment) => void
  confirm: () => Promise<boolean>
  onChange: (state: MallProgressState) => void
}

const leadLabels = new Map(Object.entries({
  new: '待跟进', contacted: '已联系', viewing: '看车中', negotiating: '沟通中', won: '咨询已结束', lost: '咨询已结束'
}))
const appointmentLabels = new Map(Object.entries({
  requested: '待确认', confirmed: '已确认', cancelled: '已取消', completed: '已完成', no_show: '未到店'
}))

const applicationLabels = new Map(Object.entries({
  submitted: '已提交', reviewing: '评估中', evaluating: '评估中', completed: '已完成', rejected: '未通过', closed: '已结束'
}))

// 会话代次仅在当前页面内有效，不向视图传递账号或凭据。
export function createMallSession() {
  let token = ''
  let id = ''
  let version = 0
  return () => {
    try {
      const current = uni.getStorageSync('token')
      const stored = uni.getStorageSync('userInfo')
      const account = (typeof stored === 'string' ? JSON.parse(stored) : stored)?.id
      if (typeof current === 'string' && current && typeof account === 'string' && account) {
        if (current !== token || account !== id) version++
        token = current
        id = account
        return String(version)
      }
    } catch { /* 存储不可读时按退出处理 */ }
    token = ''
    id = ''
    return ''
  }
}

function project(data: unknown, labels: Map<string, string>): MallProgressRow[] {
  if (!Array.isArray(data)) throw new Error('记录格式错误')
  const appointment = labels === appointmentLabels
  return data.map(item => {
    const date = appointment ? item?.startsAt : item?.createdAt
    const timestamp = typeof date === 'string' ? Date.parse(date) : NaN
    if (typeof item?.id !== 'string' || !item.id.trim() || !Number.isFinite(timestamp)) throw new Error('记录不完整')
    return {
      id: item.id,
      label: labels.get(item.status) ?? '处理中',
      time: new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' '),
      canCancel: appointment && ['requested', 'confirmed'].includes(item.status)
    }
  })
}

function empty(phase: MallProgressState['phase'], message = ''): MallProgressState {
  return { phase, leads: [], appointments: [], applications: [], cancelling: false, message }
}

export function createMallProgress(deps: Dependencies) {
  const slots = new Map<string, { listingId: string; slotId: string }>()
  let state = empty('loggedOut')
  let generation = 0
  let owner = ''
  let visible = false
  let disposed = false
  function publish(next: MallProgressState) {
    if (next.phase !== 'ready') slots.clear()
    state = next
    deps.onChange(next)
  }
  function hide() {
    if (disposed) return
    visible = false
    owner = ''
    generation++
    publish(empty('loggedOut'))
  }
  function current(ticket: number) {
    if (!visible || generation !== ticket) return false
    if (owner && owner === deps.session()) return true
    generation++
    owner = ''
    publish(empty('loggedOut'))
    return false
  }
  async function show() {
    if (disposed) return
    visible = true
    const ticket = ++generation
    owner = deps.session()
    if (!owner) return publish(empty('loggedOut'))
    publish(empty('loading'))
    try {
      const { leads, appointments, applications } = await deps.getMyMallProgress()
      if (!current(ticket)) return
      if (Array.isArray(appointments)) {
        for (const item of appointments) {
          if (typeof item?.listingId === 'string' && /^\S+$/.test(item.listingId) && typeof item.slotId === 'string' && /^\S+$/.test(item.slotId)) {
            slots.set(item.id, { listingId: item.listingId, slotId: item.slotId })
          }
        }
      }
      publish({
        ...empty('ready'), leads: project(leads, leadLabels), appointments: project(appointments, appointmentLabels),
        applications: project(applications, applicationLabels)
      })
    } catch {
      if (current(ticket)) publish(empty('error', '进度加载失败，请重试'))
    }
  }
  async function cancel(id: string) {
    const ticket = generation
    if (!current(ticket) || state.cancelling || !state.appointments.some(row => row.id === id && row.canCancel)) return
    publish({ ...state, cancelling: true, message: '' })
    try {
      const confirmed = await deps.confirm()
      if (!current(ticket)) return
      if (!confirmed) return publish({ ...state, cancelling: false })
      const receipt = await deps.cancelViewingAppointment(id)
      if (!current(ticket)) return
      if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt) || !('id' in receipt) || receipt.id !== id ||
        !('status' in receipt) || receipt.status !== 'cancelled') {
        return publish(empty('error', '未能确认取消结果，请重新加载进度'))
      }
      const slot = slots.get(id)
      if (slot && 'listingId' in receipt && 'slotId' in receipt && receipt.listingId === slot.listingId && receipt.slotId === slot.slotId) {
        deps.onCancelled?.({ id, ...slot, status: 'cancelled' })
      }
      if (current(ticket)) await show()
    } catch {
      if (current(ticket)) publish(empty('error', '未能确认取消结果，请重新加载进度'))
    }
  }
  return {
    show, hide, cancel,
    async retry() { if (visible && !state.cancelling && state.phase !== 'loading') await show() },
    dispose() { hide(); disposed = true }
  }
}
