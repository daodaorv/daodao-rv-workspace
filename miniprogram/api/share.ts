/**
 * 分享相关API
 * @description 分享记录、统计、邀请关系等API接口
 */

import { get, post } from '../utils/request.ts'
import type {
  ShareRecord,
  ShareStats,
  InviteRecord,
  InviteStats,
  ShareAchievement,
  ShareRankingItem,
  ShareRecordResponse,
  ShareStatsResponse,
  InviteRecordsResponse,
  InviteStatsResponse,
  PosterUrlResponse,
  ShareAchievementsResponse,
  ShareRankingResponse
} from '../types/share.ts'

interface CommissionPreview {
  isPlusReward?: boolean
  plusRewardAmount?: number
  totalEstimate: number
  configured?: boolean
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function pickNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function pickArray<T>(value: unknown) {
  return Array.isArray(value) ? (value as T[]) : []
}

function pickRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function normalizeInviteStats(input: unknown): InviteStats {
  const data = pickRecord(input)
  const configured = typeof data.configured === 'boolean' ? data.configured : undefined
  return {
    totalInvites: pickNumber(data.totalInvites),
    successfulRegistrations: pickNumber(data.successfulRegistrations),
    completedFirstOrders: pickNumber(data.completedFirstOrders),
    totalRewards: pickNumber(data.totalRewards)
  }
}

function normalizeInviteRecord(input: unknown): InviteRecord | null {
  const data = pickRecord(input)
  const id = trimString(data.id) || trimString(data.inviteId) || trimString(data.userId)
  const username = trimString(data.username) || trimString(data.userName) || '邀请用户'
  const registerTime = trimString(data.registerTime) || trimString(data.createdAt) || ''
  const rawStatus = trimString(data.status)
  const status: InviteRecord['status'] = rawStatus === 'first_order_completed' ? 'first_order_completed' : 'registered'
  const rewardStatus: InviteRecord['rewardStatus'] = trimString(data.rewardStatus) === 'granted' ? 'granted' : 'pending'

  if (!id) {
    return null
  }

  return {
    id,
    username,
    avatar: trimString(data.avatar) || trimString(data.userAvatar) || undefined,
    registerTime,
    status,
    rewardStatus,
    rewardAmount: pickNumber(data.rewardAmount) || undefined
  }
}

function normalizeShareStats(input: unknown): ShareStats {
  const data = pickRecord(input)
  const bySceneInput = pickRecord(data.byScene)
  const byScene = Object.entries(bySceneInput).reduce<ShareStats['byScene']>((result, [scene, value]) => {
    const item = pickRecord(value)
    result[scene as keyof ShareStats['byScene']] = {
      shares: pickNumber(item.shares),
      views: pickNumber(item.views),
      conversions: pickNumber(item.conversions)
    }
    return result
  }, {} as ShareStats['byScene'])

  return {
    totalShares: pickNumber(data.totalShares),
    totalViews: pickNumber(data.totalViews),
    totalConversions: pickNumber(data.totalConversions),
    byScene
  }
}

function normalizeShareAchievement(input: unknown): ShareAchievement | null {
  const data = pickRecord(input)
  const id = trimString(data.id)
  const name = trimString(data.name)

  if (!id || !name) {
    return null
  }

  return {
    id,
    name,
    description: trimString(data.description),
    icon: trimString(data.icon),
    unlocked: data.unlocked === true,
    unlockTime: trimString(data.unlockTime) || undefined,
    progress: pickNumber(data.progress),
    target: Math.max(0, pickNumber(data.target))
  }
}

function normalizePosterUrlResponse(input: unknown) {
  const data = pickRecord(input)
  return {
    url: trimString(data.url) || trimString(data.posterUrl) || trimString(data.codeUrl) || trimString(data.imageUrl),
    miniProgramCodeUrl: trimString(data.miniProgramCodeUrl) || trimString(data.codeUrl) || undefined
  }
}

function normalizeShareRankingItem(input: unknown): ShareRankingItem | null {
  const data = pickRecord(input)
  const rank = pickNumber(data.rank)
  const userId = trimString(data.userId) || trimString(data.accountId)

  if (rank <= 0 || !userId) {
    return null
  }

  return {
    rank,
    userId,
    username: trimString(data.username) || trimString(data.nickname) || '分享用户',
    avatar: trimString(data.avatar),
    shareCount: pickNumber(data.shareCount),
    viewCount: pickNumber(data.viewCount),
    conversionCount: pickNumber(data.conversionCount)
  }
}

function normalizeShareRankingResponse(input: unknown) {
  const data = pickRecord(input)
  const myRank = pickNumber(data.myRank)
  return {
    list: pickArray(data.list)
      .map((item) => normalizeShareRankingItem(item))
      .filter((item): item is ShareRankingItem => item !== null),
    myRank: myRank > 0 ? myRank : null,
    total: pickNumber(data.total),
    page: Math.max(1, pickNumber(data.page) || 1),
    pageSize: Math.max(1, pickNumber(data.pageSize) || 20),
    hasMore: data.hasMore === true
  }
}

function normalizeCommissionPreview(input: unknown): CommissionPreview | null {
  const data = pickRecord(input)
  const totalEstimate = pickNumber(data.totalEstimate)
  const plusRewardAmount = pickNumber(data.plusRewardAmount)

  if (data.configured === false || (totalEstimate <= 0 && plusRewardAmount <= 0)) {
    return null
  }

  const configured = typeof data.configured === 'boolean' ? data.configured : undefined
  return {
    isPlusReward: data.isPlusReward === true,
    plusRewardAmount: plusRewardAmount > 0 ? plusRewardAmount : undefined,
    totalEstimate,
    ...(configured === undefined ? {} : { configured })
  }
}

/**
 * 分享API
 */
export const shareApi = {
  getMyCommissionEarnings(params?: { page?: number; pageSize?: number; status?: string; businessType?: string; from?: string; to?: string }) {
    const query = new URLSearchParams()
    Object.entries(params ?? {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value))
      }
    })
    const queryString = query.toString()
    const url = queryString ? `/v1/commission/my-earnings?${queryString}` : '/v1/commission/my-earnings'

    return get<{ items: Array<{ id: string; orderId: string; orderNo?: string | null; partyRole: string; amountCents: number; adjustmentCents: number; payableCents: number; status: string; settledAt?: string | null; createdAt: string }>; total: number; page: number; pageSize: number; summary: { amountCents: number; adjustmentCents: number; payableCents: number }; settlements: Array<{ id: string; allocationId?: string | null; amountCents: number; balanceAfterCents: number; createdAt: string }>; withdrawals: Array<{ id: string; withdrawalNo: string; amountCents: number; accountType: string; status: string; reviewRemark?: string | null; reviewedAt?: string | null; createdAt: string }> }>(url)
  },
  /**
   * 记录分享行为
   * @param data 分享数据
   */
  recordShare(data: {
    scene: string
    method: string
    businessId: string
    shareTime: string
  }): Promise<ShareRecordResponse> {
    return post<ShareRecord>('/v1/share/record', data)
  },

  /**
   * 记录分享访问
   * @param data 访问数据
   */
  recordShareView(data: {
    scene: string
    businessId: string
    shareFrom: string
    viewTime: string
  }): Promise<ShareRecordResponse> {
    return post<ShareRecord>('/v1/share/view', data)
  },

  /**
   * 获取分享统计
   * @returns 分享统计数据
   */
  getShareStats(): Promise<ShareStatsResponse> {
    return get<ShareStats>('/v1/share/stats').then((response) => ({
      ...response,
      data: normalizeShareStats(response.data)
    }))
  },

  /**
   * 获取分享历史记录
   * @param params 查询参数
   */
  getShareHistory(params?: {
    page?: number
    pageSize?: number
    scene?: string
  }): Promise<ShareRecordResponse> {
    return get<ShareRecord>('/v1/share/history', params)
  },

  /**
   * 获取邀请记录
   * @param params 查询参数
   */
  getInviteRecords(params?: {
    page?: number
    pageSize?: number
  }): Promise<InviteRecordsResponse> {
    return get<{ list?: InviteRecord[] } | InviteRecord[]>('/v1/invite/records', params).then((response) => {
      const payload = Array.isArray(response.data)
        ? response.data
        : pickArray(pickRecord(response.data).list)

      return {
        ...response,
        data: payload
          .map((item) => normalizeInviteRecord(item))
          .filter((item): item is InviteRecord => item !== null)
      }
    })
  },

  /**
   * 获取邀请统计
   * @returns 邀请统计数据
   */
  getInviteStats(): Promise<InviteStatsResponse> {
    return get<InviteStats>('/v1/invite/stats').then((response) => ({
      ...response,
      data: normalizeInviteStats(response.data)
    }))
  },

  /**
   * 生成小程序码
   * @param data 小程序码参数
   */
  generateMiniProgramCode(data: {
    scene: string
    page: string
    width?: number
  }): Promise<PosterUrlResponse> {
    return post<{ url?: string; codeUrl?: string; imageUrl?: string }>('/v1/share/mini-program-code', data).then(
      (response) => ({
        ...response,
        data: normalizePosterUrlResponse(response.data)
      })
    )
  },

  /**
   * 生成分享海报
   */
  generatePoster(data: {
    scene: string
    businessId: string
    page: string
    title: string
    subtitle?: string
    imageUrl?: string
    price?: string
    width?: number
  }): Promise<PosterUrlResponse> {
    return post('/v1/share/poster', data).then((response) => ({
      ...response,
      data: normalizePosterUrlResponse(response.data)
    }))
  },

  /**
   * 绑定邀请关系
   * @param data 邀请码
   */
  bindInviteRelation(data: {
    inviteCode: string
  }): Promise<ShareRecordResponse> {
    return post<ShareRecord>('/v1/invite/bind', data)
  },

  /**
   * 获取分享成就列表
   * @returns 成就列表
   */
  getShareAchievements(): Promise<ShareAchievementsResponse> {
    return get<ShareAchievement[]>('/v1/share/achievements').then((response) => ({
      ...response,
      data: pickArray(response.data)
        .map((item) => normalizeShareAchievement(item))
        .filter((item): item is ShareAchievement => item !== null)
    }))
  },

  /**
   * 获取分享排行榜
   */
  getShareRankings(params?: {
    page?: number
    pageSize?: number
  }): Promise<ShareRankingResponse> {
    return get('/v1/share/rankings', params).then((response) => ({
      ...response,
      data: normalizeShareRankingResponse(response.data)
    }))
  },

  /**
   * 生成邀请码
   */
  generateInviteCode(): Promise<{ inviteCode: string; inviteUrl: string }> {
    return post('/v1/invite/generate-code').then((response) => {
      const data = pickRecord(response.data)
      return {
        inviteCode: trimString(data.inviteCode),
        inviteUrl: trimString(data.inviteUrl)
      }
    })
  },

  /**
   * 预览分享佣金
   * @param params 佣金预览参数
   */
  previewCommission(params: {
    productType: string
    productId: string | number
    estimatedPrice: number
  }): Promise<CommissionPreview | null> {
    return post('/v1/share/commission/preview', params)
      .then((response) => normalizeCommissionPreview(response.data))
      .catch((error: unknown) => {
        const statusCode = typeof error === 'object' && error !== null ? (error as { statusCode?: number }).statusCode : undefined
        const code = typeof error === 'object' && error !== null ? (error as { code?: number }).code : undefined
        if (statusCode === 404 || statusCode === 405 || code === 404) {
          return null
        }
        throw error
      })
  },

  /**
   * 验证分享行为（防作弊）
   * @param data 验证数据
   */
  verifyShare(data: {
    scene: string
    businessId: string
    timestamp: number
  }): Promise<ShareRecordResponse> {
    return post<ShareRecord>('/v1/share/verify', data)
  },

  /**
   * 上报异常分享行为
   * @param data 异常数据
   */
  reportAbnormalShare(data: {
    scene: string
    businessId: string
    reason: string
    timestamp: number
  }): Promise<ShareRecordResponse> {
    return post<ShareRecord>('/v1/share/report-abnormal', data)
  }
}
