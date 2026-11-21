/**
 * 订单状态统一工具。
 * 共享状态码以 miniprogram/types/enums.ts 为准，这里只做兼容映射与展示扩展。
 */

import { OrderStatus as SharedOrderStatus, ORDER_STATUS_MAP } from '../types/enums'

export const BackendOrderStatus = {
  PENDING: SharedOrderStatus.PENDING,
  PAID: SharedOrderStatus.PAID,
  CONFIRMED: SharedOrderStatus.CONFIRMED,
  READY: SharedOrderStatus.READY,
  IN_USE: SharedOrderStatus.IN_USE,
  SUSPENDED: SharedOrderStatus.SUSPENDED,
  SETTLED_PENDING_PAYMENT: SharedOrderStatus.SETTLED_PENDING_PAYMENT,
  COMPLETED: SharedOrderStatus.COMPLETED,
  CANCELLED: SharedOrderStatus.CANCELLED,
  REFUNDED: SharedOrderStatus.REFUNDED,
  // 兼容旧页面常量
  PICKED_UP: SharedOrderStatus.IN_USE,
  RETURNED: SharedOrderStatus.COMPLETED
} as const

export type BackendOrderStatus = (typeof BackendOrderStatus)[keyof typeof BackendOrderStatus]

export const FrontendOrderStatus = {
  PENDING_PAYMENT: 'pending_payment',
  PENDING_CONFIRMATION: 'pending_confirmation',
  PENDING_PICKUP: 'pending_pickup',
  IN_PROGRESS: 'in_progress',
  RENTING: 'renting',
  PENDING_RETURN: 'pending_return',
  PENDING_ADMIN_CONFIRM: 'pending_admin_confirm',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
} as const

const STATUS_ALIASES: Record<string, SharedOrderStatus> = {
  pending: SharedOrderStatus.PENDING,
  pending_payment: SharedOrderStatus.PENDING,
  paid: SharedOrderStatus.PAID,
  pending_confirmation: SharedOrderStatus.PAID,
  pending_admin_confirm: SharedOrderStatus.PAID,
  confirmed: SharedOrderStatus.CONFIRMED,
  ready: SharedOrderStatus.READY,
  pending_pickup: SharedOrderStatus.READY,
  in_use: SharedOrderStatus.IN_USE,
  suspended: SharedOrderStatus.SUSPENDED,
  settled_pending_payment: SharedOrderStatus.SETTLED_PENDING_PAYMENT,
  in_progress: SharedOrderStatus.IN_USE,
  renting: SharedOrderStatus.IN_USE,
  picked_up: SharedOrderStatus.IN_USE,
  pending_return: SharedOrderStatus.IN_USE,
  completed: SharedOrderStatus.COMPLETED,
  returned: SharedOrderStatus.COMPLETED,
  cancelled: SharedOrderStatus.CANCELLED,
  refunded: SharedOrderStatus.REFUNDED
}

interface StatusConfig {
  name: string
  color: string
  icon: string
  bgGradient?: string
  description?: string
}

const STATUS_CONFIG: Record<SharedOrderStatus, StatusConfig> = {
  [SharedOrderStatus.PENDING]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.PENDING].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.PENDING].color,
    icon: 'clock',
    bgGradient: 'linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%)',
    description: '请尽快完成支付，超时后订单可能被系统取消'
  },
  [SharedOrderStatus.PAID]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.PAID].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.PAID].color,
    icon: 'hourglass',
    bgGradient: 'linear-gradient(135deg, #409EFF 0%, #6FB8FF 100%)',
    description: '订单已支付，等待平台确认'
  },
  [SharedOrderStatus.CONFIRMED]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.CONFIRMED].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.CONFIRMED].color,
    icon: 'checkmark-circle-fill',
    bgGradient: 'linear-gradient(135deg, #409EFF 0%, #73C0FF 100%)',
    description: '平台已确认订单，正在准备履约'
  },
  [SharedOrderStatus.READY]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.READY].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.READY].color,
    icon: 'car',
    bgGradient: 'linear-gradient(135deg, #52C41A 0%, #95DE64 100%)',
    description: '车辆已可交付，请按时到店取车'
  },
  [SharedOrderStatus.IN_USE]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.IN_USE].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.IN_USE].color,
    icon: 'car-fill',
    bgGradient: 'linear-gradient(135deg, #00B578 0%, #4CAF50 100%)',
    description: '订单正在履约中，请注意行程和还车时间'
  },
  [SharedOrderStatus.COMPLETED]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.COMPLETED].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.COMPLETED].color,
    icon: 'checkmark-circle-fill',
    bgGradient: 'linear-gradient(135deg, #909399 0%, #B1B3B8 100%)',
    description: '订单已完成，期待再次为您服务'
  },
  [SharedOrderStatus.SUSPENDED]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.SUSPENDED].name,
    color: '#E6A23C',
    icon: 'pause-circle',
    description: '履约已暂停，请联系平台处理异常'
  },
  [SharedOrderStatus.SETTLED_PENDING_PAYMENT]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.SETTLED_PENDING_PAYMENT].name,
    color: '#E6A23C',
    icon: 'clock',
    description: '还车已结算，请按异常补款单完成补款'
  },
  [SharedOrderStatus.CANCELLED]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.CANCELLED].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.CANCELLED].color,
    icon: 'close-circle-fill',
    bgGradient: 'linear-gradient(135deg, #909399 0%, #B1B3B8 100%)',
    description: '订单已取消'
  },
  [SharedOrderStatus.REFUNDED]: {
    name: ORDER_STATUS_MAP[SharedOrderStatus.REFUNDED].name,
    color: ORDER_STATUS_MAP[SharedOrderStatus.REFUNDED].color,
    icon: 'reload',
    bgGradient: 'linear-gradient(135deg, #F56C6C 0%, #FF9B9B 100%)',
    description: '订单已退款'
  }
}

export function normalizeStatus(status: string): SharedOrderStatus | 'unknown' {
  return Object.prototype.hasOwnProperty.call(STATUS_ALIASES, status) ? STATUS_ALIASES[status] : 'unknown'
}

export function getStatusConfig(status: string): StatusConfig {
  const normalized = normalizeStatus(status)
  return normalized === 'unknown'
    ? { name: '未知状态', color: '#909399', icon: 'question-circle', description: '订单状态暂不可识别，请刷新或联系平台' }
    : STATUS_CONFIG[normalized]
}

export function getStatusColor(status: string): string {
  return getStatusConfig(status).color
}

export function getStatusName(status: string): string {
  return getStatusConfig(status).name
}

export function getStatusIcon(status: string): string {
  return getStatusConfig(status).icon
}

export function canCancelOrder(status: string): boolean {
  const normalized = normalizeStatus(status)
  return [
    SharedOrderStatus.PENDING,
    SharedOrderStatus.PAID,
    SharedOrderStatus.CONFIRMED,
    SharedOrderStatus.READY
  ].some((allowed) => allowed === normalized)
}

export function canPayOrder(status: string): boolean {
  return normalizeStatus(status) === SharedOrderStatus.PENDING
}

export function isOrderInProgress(status: string): boolean {
  return normalizeStatus(status) === SharedOrderStatus.IN_USE
}

export function isOrderCompleted(status: string): boolean {
  return normalizeStatus(status) === SharedOrderStatus.COMPLETED
}
