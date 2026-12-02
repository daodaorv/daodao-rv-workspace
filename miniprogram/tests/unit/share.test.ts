import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'

import { shareApi } from '../../api/share.ts'

const originalUni: unknown = Reflect.get(globalThis, 'uni')

function createPosterFlow(loggedIn: boolean, failure?: unknown) {
  const redirects: string[] = []
  const toasts: string[] = []
  let requests = 0
  let records = 0
  const source = stripTypeScriptTypes(readFileSync(new URL('../../composables/useShare.ts', import.meta.url), 'utf8'))
    .replace(/^import .* from .*$/gm, '')
    .replace(/^export /gm, '')
  const useShare = runInNewContext(`${source}\nuseShare`, {
    ref: (value: unknown) => ({ value }),
    computed: (getter: () => unknown) => ({ get value() { return getter() } }),
    requireLogin: (redirect: string) => { if (!loggedIn) redirects.push(redirect); return loggedIn },
    buildRedirectUrl: (path: string, query: Record<string, string>) => `${path}?${new URLSearchParams(query)}`,
    logger: { info() {}, warn() {}, error() {} },
    uni: { showToast: ({ title }: { title: string }) => toasts.push(title) },
    shareApi: { generatePoster: async () => {
      requests++
      if (failure) { loggedIn = false; throw failure }
      return { data: { url: 'https://assets.example.com/poster.png' } }
    } },
    shareManager: { noteShare: () => { records++ } }
  })
  const flow = useShare({ scene: 'vehicle', businessId: 'car-1', title: '房车', path: '/pages/vehicle/detail', query: { id: 'car-1' } })
  return { flow, redirects, toasts, requests: () => requests, records: () => records }
}

test('native share reads the loaded vehicle at tap time and attaches the server ticket', async () => {
  const source = stripTypeScriptTypes(readFileSync(new URL('../../composables/useShare.ts', import.meta.url), 'utf8'))
    .replace(/^import .* from .*$/gm, '').replace(/^export /gm, '')
  const recorded: string[] = []
  const useShare = runInNewContext(source + '\nuseShare', {
    ref: (value: unknown) => ({ value }), isLoggedIn: () => true,
    generateShareContent: (config: { title: string; path: string }) => ({title:config.title,path:config.path}),
    shareManager: { noteShare: (id: string) => recorded.push(id) },
    shareApi: { recordShare: async ({businessId}: {businessId:string}) => { assert.equal(businessId,'actual-car'); return {data:{id:'valid_ticket'}} } }
  })
  let vehicle = { id:'', title:'' }
  const flow = useShare(() => ({scene:'vehicle',businessId:vehicle.id,title:vehicle.title,path:'/pages/vehicle/detail'}))
  assert.equal(flow.getShareContent().path, '/pages/index/index')
  vehicle = {id:'actual-car',title:'实际加载的房车'}
  const card = flow.getShareContent()
  assert.equal(card.title, vehicle.title)
  assert.equal((await card.promise).path, '/pages/vehicle/detail?ticket=valid_ticket')
  assert.deepEqual(recorded, ['actual-car'])
})

test('poster share sends guests to login with detail parameters without calling backend', async () => {
  const state = createPosterFlow(false)
  await state.flow.handleShareSelect(0)
  assert.equal(state.requests(), 0)
  assert.deepEqual(state.redirects, ['/pages/vehicle/detail?id=car-1'])
  assert.equal(state.flow.isGeneratingPoster.value, false)
  assert.equal(state.flow.showPosterPopup.value, false)
  assert.equal(state.records(), 0)
})

test('poster share previews the backend resource for logged-in users', async () => {
  const state = createPosterFlow(true)
  await state.flow.handleShareSelect(0)
  assert.equal(state.requests(), 1)
  assert.equal(state.records(), 1)
  assert.equal(state.flow.posterImage.value, 'https://assets.example.com/poster.png')
  assert.equal(state.flow.showPosterPopup.value, true)
  assert.equal(state.flow.isGeneratingPoster.value, false)
})

test('poster share redirects expired sessions without a misleading generation failure toast', async () => {
  const state = createPosterFlow(true, { statusCode: 401, code: 401 })
  await state.flow.handleShareSelect(0)
  assert.deepEqual(state.redirects, ['/pages/vehicle/detail?id=car-1'])
  assert.equal(state.toasts.includes('海报生成失败'), false)
  assert.equal(state.flow.isGeneratingPoster.value, false)
  assert.equal(state.flow.showPosterPopup.value, false)
})

test('poster share still reports non-authentication failures', async () => {
  const state = createPosterFlow(true, { statusCode: 500 })
  await state.flow.handleShareSelect(0)
  assert.deepEqual(state.redirects, [])
  assert.deepEqual(state.toasts, ['海报生成失败'])
  assert.equal(state.flow.isGeneratingPoster.value, false)
})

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
  Reflect.set(globalThis, 'uni', {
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
  })
}

test.after(() => {
  Reflect.set(globalThis, 'uni', originalUni)
})

test('shareApi.previewCommission returns normalized preview when backend provides values', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/share/commission/preview')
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

test('shareApi.previewCommission hides an explicitly unconfigured commission plan', async () => {
  installUniRequestMock((options) => {
    options.success?.({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: { configured: false, totalEstimate: 0, plusRewardAmount: 0 } } })
  })
  const preview = await shareApi.previewCommission({ productType: 'campsite', productId: 'camp-001', estimatedPrice: 680 })
  assert.equal(preview, null)
})

test('shareApi.getMyCommissionEarnings forwards business and accounting-period filters', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/commission/my-earnings?page=1&pageSize=20&businessType=vehicle_rental&from=2026-01-01T00%3A00%3A00.000Z&to=2026-01-31T23%3A59%3A59.999Z')
    options.success?.({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: { items: [], total: 0, page: 1, pageSize: 20, summary: { amountCents: 0, adjustmentCents: 0, payableCents: 0 }, settlements: [], withdrawals: [] } } })
  })
  const result = await shareApi.getMyCommissionEarnings({ page: 1, pageSize: 20, businessType: 'vehicle_rental', from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T23:59:59.999Z' })
  assert.equal(result.data.total, 0)
})

test('shareApi.getMyCommissionEarnings works without URLSearchParams and omits empty filters', async (t) => {
  const original = globalThis.URLSearchParams
  Reflect.deleteProperty(globalThis, 'URLSearchParams')
  t.after(() => { Reflect.set(globalThis, 'URLSearchParams', original) })

  const baseUrl = 'http://127.0.0.1:39217/api/v1/commission/my-earnings'
  const urls: string[] = []
  installUniRequestMock((options) => {
    urls.push(options.url)
    options.success?.({ statusCode: 200, header: {}, data: { code: 0, message: 'success', data: {} } })
  })
  await shareApi.getMyCommissionEarnings()
  await shareApi.getMyCommissionEarnings({ page: undefined, status: '', from: null! })
  await shareApi.getMyCommissionEarnings({ status: "a b!~'()+*" })
  assert.deepEqual(urls, [baseUrl, baseUrl, `${baseUrl}?status=a+b%21%7E%27%28%29%2B*`])
})

test('shareApi.generateInviteCode sends an empty JSON object', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/invite/generate-code')
    assert.equal(options.method, 'POST')
    assert.deepEqual(options.data, {})
    assert.equal(options.header?.['Content-Type'], 'application/json')
    options.success?.({
      statusCode: 200,
      header: {},
      data: { code: 0, message: 'success', data: { inviteCode: 'TEST', inviteUrl: 'https://example.com/invite/TEST' } }
    })
  })
  const result = await shareApi.generateInviteCode()
  assert.equal(result.inviteCode, 'TEST')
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

test('shareApi.generatePoster returns backend poster url instead of local placeholder images', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/share/poster')
    assert.equal(options.method, 'POST')
    assert.deepEqual(options.data, {
      scene: 'vehicle',
      businessId: 'vehicle-001',
      page: '/pages/vehicle/detail',
      title: '大通旅行家 V90',
      subtitle: '适合 4 人出行',
      imageUrl: 'https://assets.example.com/vehicle.jpg',
      price: '¥680/天',
      width: 750
    })
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: {
          poster_url: 'http://127.0.0.1:39217/uploads/generated/share-poster-vehicle-001.png',
          mini_program_code_url: 'http://127.0.0.1:39217/uploads/generated/mini-program-code-vehicle-001.png'
        }
      }
    })
  })

  const response = await shareApi.generatePoster({
    scene: 'vehicle',
    businessId: 'vehicle-001',
    page: '/pages/vehicle/detail',
    title: '大通旅行家 V90',
    subtitle: '适合 4 人出行',
    imageUrl: 'https://assets.example.com/vehicle.jpg',
    price: '¥680/天',
    width: 750
  })

  assert.deepEqual(response.data, {
    url: 'http://127.0.0.1:39217/uploads/generated/share-poster-vehicle-001.png',
    miniProgramCodeUrl: 'http://127.0.0.1:39217/uploads/generated/mini-program-code-vehicle-001.png'
  })
})

test('shareApi.getShareRankings normalizes ranking payload and current user rank', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/share/rankings')
    assert.equal(options.method, 'GET')
    assert.deepEqual(options.data, { page: 1, pageSize: 10 })
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: {
          list: [
            {
              rank: 1,
              user_id: 'user-001',
              username: '张三',
              avatar: 'https://assets.example.com/a.png',
              share_count: 12,
              view_count: 88,
              conversion_count: 6
            },
            {
              rank: 0,
              username: 'invalid'
            }
          ],
          my_rank: 3,
          total: 1,
          page: 1,
          page_size: 10,
          has_more: false
        }
      }
    })
  })

  const response = await shareApi.getShareRankings({ page: 1, pageSize: 10 })

  assert.deepEqual(response.data, {
    list: [
      {
        rank: 1,
        userId: 'user-001',
        username: '张三',
        avatar: 'https://assets.example.com/a.png',
        shareCount: 12,
        viewCount: 88,
        conversionCount: 6
      }
    ],
    myRank: 3,
    total: 1,
    page: 1,
    pageSize: 10,
    hasMore: false
  })
})

test('shareApi.getShareStats and getShareAchievements normalize real-world payloads', async () => {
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

  const [statsResponse, achievementsResponse] = await Promise.all([
    shareApi.getShareStats(),
    shareApi.getShareAchievements()
  ])

  assert.deepEqual(statsResponse.data, {
    totalShares: 21,
    totalViews: 70,
    totalConversions: 7,
    byScene: {
      vehicle: {
        shares: 10,
        views: 40,
        conversions: 4
      }
    }
  })
  assert.deepEqual(achievementsResponse.data, [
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

test('推广中心和邀请弹层按海报能力隐藏入口，禁用时拦截生成', async () => {
  const page = readFileSync(new URL('../../pages/profile-sub/promotion-center.vue', import.meta.url), 'utf8')
  const sheet = readFileSync(new URL('../../components/share/InviteSheet.vue', import.meta.url), 'utf8')
  assert.match(page, /v-if="posterEnabled"[^>]*@click="handleGeneratePoster"/)
  assert.match(page, /<InviteSheet\b[^>]*:poster="posterEnabled"/)
  assert.match(sheet, /v-if="poster"[^>]*@click="handleGeneratePoster"/)

  let enabled = false
  let posterRequests = 0
  const toasts: string[] = []
  const source = stripTypeScriptTypes(page.split('<script setup lang="ts">')[1].split('</script>')[0])
    .replace(/^import .* from .*$/gm, '')
    .replace('import.meta.env', '{ VITE_COMMISSION_MANAGEMENT_ENABLED: "false" }')
  const { handleGeneratePoster, posterEnabled } = runInNewContext(source + '\n;({ handleGeneratePoster, posterEnabled })', {
    ref: (value: unknown) => ({ value }),
    computed: (getter: () => unknown) => ({ get value() { return getter() } }),
    onLoad() {},
    onShow() {},
    onMounted() {},
    Error,
    useInvite: () => ({ inviteCode: { value: 'TESTCODE' } }),
    useShareAchievement: () => ({}),
    ShareScene: { INVITE: 'invite' },
    shareApi: {
      capabilities: async () => ({ data: { poster: enabled, link: false } }),
      generatePoster: async () => {
        posterRequests++
        enabled = false
        throw Object.assign(new Error('服务暂不可用，请稍后再试'), { statusCode: 503 })
      }
    },
    uni: { showToast: ({ title }: { title: string }) => toasts.push(title) }
  })

  assert.equal(posterEnabled.value, false)
  await handleGeneratePoster()
  assert.equal(posterRequests, 0)
  assert.equal(toasts.pop(), '微信分享海报尚未启用')

  enabled = true
  await handleGeneratePoster()
  assert.equal(posterRequests, 1)
  assert.equal(posterEnabled.value, false)
  assert.equal(toasts.pop(), '微信分享海报尚未启用')
})
