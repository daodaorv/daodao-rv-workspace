/**
 * 类型定义统一导出
 */

// 托管相关类型
export * from './hosting'

// 订单相关类型
export * from './order'
export type { ContactInfo } from './order'
export type { ContactInfo as HostingContactInfo } from './hosting'

// 会员相关类型
export * from './membership'

// 通用类型
export * from './common'
