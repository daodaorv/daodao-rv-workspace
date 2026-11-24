/**
 * 分享工具函数
 * @description 封装微信小程序分享功能，包括分享内容生成、追踪记录、频次限制等
 */

import { logger } from './logger'
import type {
  ShareConfig,
  ShareContent,
  ShareCache
} from '@/types/share'
import { shareApi } from '@/api/share'

/**
 * 分享管理器
 */
class ShareManager {
  private readonly CACHE_KEY = 'share_cache'

  // 频次限制配置
  private readonly LIMITS = {
    // 单内容5分钟内最多分享3次
    SINGLE_CONTENT_INTERVAL: 5 * 60 * 1000,
    SINGLE_CONTENT_MAX_COUNT: 3,
    // 全局1小时内最多分享20次
    GLOBAL_INTERVAL: 60 * 60 * 1000,
    GLOBAL_MAX_COUNT: 20
  }

  /**
   * 生成分享内容
   * @param config 分享配置
   * @returns 分享内容（含追踪参数）
   */
  generateShareContent(config: ShareConfig): ShareContent {
    const { title, path, imageUrl, query = {} } = config

    const fullPath = this.buildPath(path, query)

    return {
      title,
      path: fullPath,
      ...(imageUrl ? { imageUrl } : {})
    }
  }

  /**
   * 构建路径（添加查询参数）
   * @param path 基础路径
   * @param params 查询参数
   * @returns 完整路径
   */
  private buildPath(path: string, params: Record<string, string>): string {
    const queryString = Object.entries(params)
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join('&')

    return queryString ? `${path}?${queryString}` : path
  }

  /**
   * 检查分享频次限制
   * @param businessId 业务ID
   * @returns 是否允许分享
   */
  checkShareLimit(businessId: string): { allowed: boolean; message?: string; remainingTime?: number } {
    const cache = this.getShareCache()
    const now = Date.now()

    // 检查单内容频次限制
    const contentCache = cache[businessId]
    if (contentCache) {
      const recentShares = contentCache.timestamps.filter(
        time => now - time < this.LIMITS.SINGLE_CONTENT_INTERVAL
      )

      if (recentShares.length >= this.LIMITS.SINGLE_CONTENT_MAX_COUNT) {
        const oldestShare = Math.min(...recentShares)
        const remainingTime = Math.ceil(
          (this.LIMITS.SINGLE_CONTENT_INTERVAL - (now - oldestShare)) / 1000
        )
        return {
          allowed: false,
          message: '分享过于频繁，请稍后再试',
          remainingTime
        }
      }
    }

    // 检查全局频次限制
    const allTimestamps: number[] = []
    Object.values(cache).forEach(item => {
      allTimestamps.push(...item.timestamps)
    })
    const recentGlobalShares = allTimestamps.filter(
      time => now - time < this.LIMITS.GLOBAL_INTERVAL
    )

    if (recentGlobalShares.length >= this.LIMITS.GLOBAL_MAX_COUNT) {
      const oldestShare = Math.min(...recentGlobalShares)
      const remainingTime = Math.ceil(
        (this.LIMITS.GLOBAL_INTERVAL - (now - oldestShare)) / 1000
      )
      return {
        allowed: false,
        message: '本小时分享次数已达上限，请稍后再试',
        remainingTime
      }
    }

    return { allowed: true }
  }

  /**
   * 更新分享缓存
   * @param businessId 业务ID
   */
  noteShare(businessId: string): void {
    try {
      const cache = this.getShareCache()
      const now = Date.now()

      if (!cache[businessId]) {
        cache[businessId] = {
          count: 0,
          lastShareTime: now,
          timestamps: []
        }
      }

      cache[businessId].count++
      cache[businessId].lastShareTime = now
      cache[businessId].timestamps.push(now)

      // 清理过期的时间戳（保留最近1小时的）
      cache[businessId].timestamps = cache[businessId].timestamps.filter(
        time => now - time < this.LIMITS.GLOBAL_INTERVAL
      )

      uni.setStorageSync(this.CACHE_KEY, cache)
    } catch (error) {
      logger.error('更新分享缓存失败', error)
    }
  }

  /**
   * 获取分享缓存
   * @returns 分享缓存对象
   */
  private getShareCache(): ShareCache {
    try {
      return uni.getStorageSync(this.CACHE_KEY) || {}
    } catch (error) {
      logger.error('获取分享缓存失败', error)
      return {}
    }
  }

  /**
   * 清理过期的分享缓存
   * @description 定期调用以清理过期数据
   */
  cleanExpiredCache(): void {
    try {
      const cache = this.getShareCache()
      const now = Date.now()
      const cleanedCache: ShareCache = {}

      Object.entries(cache).forEach(([businessId, data]) => {
        const validTimestamps = data.timestamps.filter(
          time => now - time < this.LIMITS.GLOBAL_INTERVAL
        )

        if (validTimestamps.length > 0) {
          cleanedCache[businessId] = {
            count: validTimestamps.length,
            lastShareTime: Math.max(...validTimestamps),
            timestamps: validTimestamps
          }
        }
      })

      uni.setStorageSync(this.CACHE_KEY, cleanedCache)
      logger.info('分享缓存清理完成')
    } catch (error) {
      logger.error('清理分享缓存失败', error)
    }
  }
}

// 导出单例
export const shareManager = new ShareManager()

/**
 * 便捷方法：生成分享内容
 */
export function generateShareContent(config: ShareConfig): ShareContent {
  return shareManager.generateShareContent(config)
}

/**
 * 便捷方法：处理分享来源
 */
export async function resolveShareLanding(options: Record<string, any> | undefined, page: string) {
  const query = options || {}
  const ticket = query.ticket || query.scene
  if (!ticket) return query
  if (page === '/pages/auth/register' && /^DD[A-Z2-9]{8}$/.test(ticket)) return { inviteCode: ticket }
  try {
    let visitor = uni.getStorageSync('share_visitor')
    if (!visitor) {
      visitor = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
      uni.setStorageSync('share_visitor', visitor)
    }
    const { data } = await shareApi.recordShareView({ ticket, visitor })
    if (data.page !== page) throw new Error('分享页面不匹配')
    return data.scene === 'invite' ? { inviteCode: data.businessId } : { id: data.businessId, shareTicket: ticket }
  } catch {
    uni.showModal({ title: '分享无法打开', content: '内容可能已下架或链接已过期。', showCancel: false, success: () => uni.switchTab({ url: '/pages/index/index' }) })
    return null
  }
}

/**
 * 便捷方法：检查分享限制
 */
export function checkShareLimit(businessId: string): ReturnType<typeof shareManager.checkShareLimit> {
  return shareManager.checkShareLimit(businessId)
}
