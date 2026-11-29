import { get, put } from '@/utils/request'

export interface CustomerNotification {
  id: string
  title: string
  content: string
  createdAt: string
  readAt: string | null
}

const base = '/v1/notifications'

export async function listNotifications(page: number) {
  return (await get<{
    notifications: CustomerNotification[]
    pagination: { total: number }
  }>(base, { page, limit: 20 })).data
}

export async function getUnreadNotifications() {
  return (await get<{ unreadCount: number }>(`${base}/unread-count`)).data.unreadCount
}

export async function readNotification(id: string) {
  return (await put<CustomerNotification>(`${base}/${encodeURIComponent(id)}/read`)).data
}
