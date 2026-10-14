/**
 * 通知相关API接口
 */

import { request } from '@/utils/request'
import { logger } from '@/utils/logger'

// ==================== 类型定义 ====================

// ==================== API 函数 ====================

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
  getNotifications,
  markNotificationRead,
  getUnreadCount
};

export default notificationApi;
