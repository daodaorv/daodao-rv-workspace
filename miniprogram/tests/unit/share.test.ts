import test from 'node:test'
import assert from 'node:assert/strict'

import { shareApi } from '../../api/share.ts'
import { useShareAchievement } from '../../composables/useShareAchievement.ts'

const originalUni = globalThis.uni

type RequestOptions = {
  url: string
  method?: string
  data?: unknown
  header?: Record<string, string>
  success?: (response: { statusCode: number; data: unknown; header: Record<string, string> }) => void
  fail?: (error: { errMsg?: string }) => void
}

function installUniRequestMock(handler: (options: RequestOptions) => void) {
  const storage = new Map<string, unknown>()
  globalThis.uni = {
    getStorageSync(key: string) {
      return storage.get(key)
    },
    setStorageSync(key: string, value: unknown) {
      storage.set(key, value)
    },
    removeStorageSync(key: string) {
      storage.delete(key)
    },
    request(options: RequestOptions) {
      handler(options)
    },
    showToast() {
      return undefined
    }
  } as typeof globalThis.uni
}

test.after(() => {
  globalThis.uni = originalUni
})

test('shareApi.previewCommission returns normalized preview when backend provides values', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:3001/api/v1/share/commission/preview')
    assert.equal(options.method, 'POST')
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: {
          total_estimate: 188,
          plus_reward_amount: 88,
          is_plus_reward: true
        }
      }
    })
  })

  const preview = await shareApi.previewCommission({
    productType: 'vehicle',
    productId: 1,
    estimatedPrice: 680
  })

  assert.deepEqual(preview, {
    totalEstimate: 188,
    plusRewardAmount: 88,
    isPlusReward: true
  })
})

test('shareApi.previewCommission gracefully degrades when endpoint is not available', async () => {
  installUniRequestMock((options) => {
    options.success?.({
      statusCode: 404,
      header: {},
      data: {
        code: 404,
        message: 'not found',
        data: null
      }
    })
  })

  const preview = await shareApi.previewCommission({
    productType: 'vehicle',
    productId: 1,
    estimatedPrice: 680
  })

  assert.equal(preview, null)
})

test('shareApi.getInviteRecords and getInviteStats normalize mixed backend payloads', async () => {
  installUniRequestMock((options) => {
    if (options.url.endsWith('/v1/invite/records')) {
      options.success?.({
        statusCode: 200,
        header: {},
        data: {
          code: 0,
          message: 'success',
          data: [
            {
              invite_id: 'invite-001',
              user_name: '新用户A',
              user_avatar: 'https://example.com/avatar-a.png',
              created_at: '2026-05-01T10:00:00.000Z',
              status: 'first_order_completed',
              reward_status: 'granted',
              reward_amount: 66
            },
            {
              userName: 'missing-id'
            }
          ]
        }
      })
      return
    }

    if (options.url.endsWith('/v1/invite/stats')) {
      options.success?.({
        statusCode: 200,
        header: {},
        data: {
          code: 0,
          message: 'success',
          data: {
            total_invites: 12,
            successful_registrations: 8,
            completed_first_orders: 5,
            total_rewards: 188
          }
        }
      })
      return
    }

    throw new Error(`unexpected request: ${options.url}`)
  })

  const [recordsResponse, statsResponse] = await Promise.all([
    shareApi.getInviteRecords({ page: 1, pageSize: 5 }),
    shareApi.getInviteStats()
  ])

  assert.deepEqual(recordsResponse.data, [
    {
      id: 'invite-001',
      username: '新用户A',
      avatar: 'https://example.com/avatar-a.png',
      registerTime: '2026-05-01T10:00:00.000Z',
      status: 'first_order_completed',
      rewardStatus: 'granted',
      rewardAmount: 66
    }
  ])

  assert.deepEqual(statsResponse.data, {
    totalInvites: 12,
    successfulRegistrations: 8,
    completedFirstOrders: 5,
    totalRewards: 188
  })
})

test('useShareAchievement refresh keeps safe stats and achievements from real-world payloads', async () => {
  installUniRequestMock((options) => {
    if (options.url.endsWith('/v1/share/stats')) {
      options.success?.({
        statusCode: 200,
        header: {},
        data: {
          code: 0,
          message: 'success',
          data: {
            total_shares: 21,
            total_views: 70,
            total_conversions: 7,
            by_scene: {
              vehicle: {
                shares: 10,
                views: 40,
                conversions: 4
              }
            }
          }
        }
      })
      return
    }

    if (options.url.endsWith('/v1/share/achievements')) {
      options.success?.({
        statusCode: 200,
        header: {},
        data: {
          code: 0,
          message: 'success',
          data: [
            {
              id: 'achievement-001',
              name: '分享达人',
              description: '完成 20 次分享',
              icon: 'star',
              unlocked: true,
              progress: 20,
              target: 20
            },
            {
              id: '',
              name: 'invalid'
            }
          ]
        }
      })
      return
    }

    throw new Error(`unexpected request: ${options.url}`)
  })

  const achievementState = useShareAchievement()
  await achievementState.refresh()

  assert.equal(achievementState.totalShares.value, 21)
  assert.equal(achievementState.totalViews.value, 70)
  assert.equal(achievementState.totalConversions.value, 7)
  assert.equal(achievementState.conversionRate.value, 10)
  assert.deepEqual(achievementState.achievements.value, [
    {
      id: 'achievement-001',
      name: '分享达人',
      description: '完成 20 次分享',
      icon: 'star',
      unlocked: true,
      unlockTime: undefined,
      progress: 20,
      target: 20
    }
  ])
})
