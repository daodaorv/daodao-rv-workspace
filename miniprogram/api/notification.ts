/**
 * 通知相关API接口
 */

import { request } from '@/utils/request'
import { logger } from '@/utils/logger'

// ==================== 类型定义 ====================

interface NotificationData {
  type: string;
  orderNo: string;
  userId: string;
  title?: string;
  content?: string;
}

interface StoreNotificationData {
  storeId: string;
  orderNo: string;
  type: 'new_order' | 'payment_success';
}

// ==================== API 函数 ====================

/**
 * 发送通知
 */
export function sendNotification(data: NotificationData) {
  logger.debug('发送通知', data);
  return request({
    url: '/v1/notifications/send',
    method: 'POST',
    data
  });
}

/**
 * 通知门店（新订单）
 */
export function notifyStore(data: StoreNotificationData) {
  logger.debug('通知门店', data);
  return request({
    url: '/v1/notifications/notify-store',
    method: 'POST',
    data
  });
}

/**
 * 获取用户通知列表
 */
export function getNotifications(params?: {
  page?: number;
  limit?: number;
  type?: string;
}) {
  return request({
    url: '/v1/notifications',
    method: 'GET',
    data: params
  });
}

/**
 * 标记通知为已读
 */
export function markNotificationRead(notificationId: string) {
  logger.debug('标记通知已读', { notificationId });
  return request({
    url: `/v1/notifications/${notificationId}/read`,
    method: 'PUT'
  });
}

/**
 * 获取未读通知数量
 */
export function getUnreadCount() {
  return request({
    url: '/v1/notifications/unread-count',
    method: 'GET'
  });
}

// 默认导出对象，方便使用 notificationApi.xxx() 的方式调用
export const notificationApi = {
  sendNotification,
  notifyStore,
  getNotifications,
  markNotificationRead,
  getUnreadCount
};

export default notificationApi;
