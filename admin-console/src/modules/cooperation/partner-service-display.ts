export type VehicleCase = 'in_library' | 'outside_library'
export type VehicleDisposition = 'return_to_partner' | 'intake_to_store'

type ServiceRates = { handoverPairCents?: number; parkingDayCents?: number }

export type BookingDisplay = {
  vehicleName?: string | null
  licensePlate: string
  orderType?: string
  vehicleCase?: VehicleCase | null
  disposition?: VehicleDisposition | null
  status: string
  services: string[]
  expectedStartAt: string
  expectedEndAt: string | null
  contactName?: string | null
  contactPhone?: string | null
  frozenRates?: ServiceRates | null
  ruleSnapshot?: { vehicleCase?: VehicleCase | null; disposition?: VehicleDisposition | null; config?: ServiceRates } | null
  parking?: { amountCents?: number | null } | null
  handoverAmountCents?: number | null
}

export const statusFilters = {
  pending: '待执行',
  in_progress: '执行中',
  pending_partner_handover: '待交接给合作商',
  completed: '已完成',
}

const states: Record<string, string> = {
  ...statusFilters,
  submitted: '待执行',
  confirmed: '待执行',
  executing: '执行中',
  handed_over: '执行中',
  recovered: '执行中',
  awaiting_storage: '执行中',
  pending_intake: '执行中',
  rejected: '已拒绝',
  withdrawn: '已撤回',
}

export function serviceStatus(item: BookingDisplay) {
  return states[item.status] ?? '待核对'
}

export function vehicleLabel(item: BookingDisplay) {
  return [item.licensePlate, item.vehicleName].filter(Boolean).join(' · ')
}

export function dispositionLabel(item: BookingDisplay) {
  switch (item.disposition ?? item.ruleSnapshot?.disposition) {
    case 'return_to_partner': return '库外车 · 返回合作商'
    case 'intake_to_store': return '库外车 · 直接入库'
    default: return (item.vehicleCase ?? item.ruleSnapshot?.vehicleCase) === 'in_library' ? '库内车' : '—'
  }
}

export function serviceNames(item: BookingDisplay) {
  return [
    item.services.some(value => ['handover', 'pickup', 'return'].includes(value)) ? '取还' : '',
    item.services.includes('parking') ? '停车' : '',
  ].filter(Boolean).join('、') || '—'
}

const money = (amount: number | null | undefined) => typeof amount === 'number' ? (amount / 100).toFixed(2) + ' 元' : '待核定'

export function displayFees(item: BookingDisplay) {
  const rates = item.frozenRates ?? item.ruleSnapshot?.config
  const names = serviceNames(item)
  return [
    names.includes('取还') ? '取还 ' + money(item.handoverAmountCents ?? rates?.handoverPairCents) : '',
    names.includes('停车') ? '停车 ' + (item.parking?.amountCents != null ? money(item.parking.amountCents) : money(rates?.parkingDayCents) + '／天') : '',
  ].filter(Boolean).join('；') || '—'
}

export const displayDate = (value?: string | null) => value
  ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
  : '—'
