import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const ts = require('../../../backend/node_modules/typescript')
const vue = require('vue')

function readMiniFile(relativePath) {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), 'utf8')
}

function runVueSetup(relativePath, extraExports, dependencies, globals = {}) {
  const source = readMiniFile(relativePath)
  const script = source.split('<script setup lang="ts">')[1].split('</script>')[0]
  const compiled = ts.transpileModule(script + '\n' + extraExports, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  runInNewContext(compiled.outputText, {
    exports,
    ...globals,
    require(id) {
      if (id in dependencies) {
        return dependencies[id]
      }
      throw new Error(`未声明的测试依赖: ${id}`)
    }
  })
  return exports
}

test('BookingForm 头部补全部门店入口并携带当前 pickupCityId', () => {
  const source = readMiniFile('components/business/BookingForm.vue')
  assert.match(source, /全部门店/)
  assert.match(source, /@tap\.stop="goToAllStores"/)
  assert.match(source, /:city-id="currentPickerCityId"/)

  const navigated = []
  const ui = runVueSetup(
    'components/business/BookingForm.vue',
    'export { pickupCityId, goToAllStores }',
    {
      vue: { ...vue, onMounted() {} },
      dayjs: {
        default: Object.assign(
          () => ({ add: () => ({ format: () => '2026-12-20' }), format: () => '2026-12-20', diff: () => 24 }),
          { locale() {} }
        )
      },
      'dayjs/locale/zh-cn': {},
      './CityStorePicker.vue': {},
      '@/api/store': { getCities: async () => [], getStores: async () => [] },
      '@/utils/network-error': { isNetworkUnavailableError: () => false },
      '@/utils/logger': { logger: { error() {}, warn() {}, debug() {}, info() {} } },
      '@/utils/location': {
        findNearestStore: () => null,
        reverseGeocode: async () => '',
        sortStoresByDistance: () => [],
        sortStoresByName: () => []
      }
    },
    {
      defineProps: () => ({}),
      defineEmits: () => () => {},
      defineExpose: () => {},
      uni: {
        navigateTo({ url }) {
          navigated.push(url)
        },
        getStorageSync: () => null,
        setStorageSync() {},
        showToast() {}
      }
    }
  )

  ui.pickupCityId.value = ''
  ui.goToAllStores()
  ui.pickupCityId.value = 'city-bj'
  ui.goToAllStores()

  assert.deepEqual(navigated, [
    '/pages/business/store/list',
    '/pages/business/store/list?cityId=city-bj'
  ])
})

test('CityStorePicker 门店详情按钮阻止冒泡跳转，底部查看全部门店携带城市参数', () => {
  const source = readMiniFile('components/business/CityStorePicker.vue')
  assert.match(source, /@tap\.stop="goToStoreDetail\(store\)"/)
  assert.match(source, /查看全部门店/)
  assert.match(source, /@tap\.stop="goToAllStores"/)

  const navigated = []
  const emitted = []
  const props = {
    type: 'store',
    title: '选择取车门店',
    cityId: 'city-cd',
    selectedId: 'store-1',
    data: [{ id: 'store-1', name: '成都高新店', address: '高新区天府大道' }]
  }
  const ui = runVueSetup(
    'components/business/CityStorePicker.vue',
    'export { show, goToStoreDetail, goToAllStores, selectItem }',
    { vue },
    {
      defineProps: () => props,
      defineEmits: () => (event, payload) => emitted.push([event, payload]),
      defineExpose: () => {},
      uni: {
        navigateTo({ url }) {
          navigated.push(url)
        }
      }
    }
  )

  ui.show.value = true
  ui.goToStoreDetail({ id: 'store-1', name: '成都高新店' })
  assert.equal(ui.show.value, false)
  assert.equal(emitted.length, 0)
  assert.equal(navigated[0], '/pages/business/store/detail?id=store-1')

  ui.show.value = true
  ui.goToAllStores()
  assert.equal(ui.show.value, false)
  assert.equal(navigated[1], '/pages/business/store/list?cityId=city-cd')

  props.cityId = ''
  props.data = []
  ui.goToAllStores()
  assert.equal(navigated[2], '/pages/business/store/list')
})

test('special-offer 详情页仅在存在门店 ID 时跳转门店详情', () => {
  const source = readMiniFile('pages/business/special-offer/detail.vue')
  assert.match(source, /@tap="openStoreDetail\(offerDetail\.pickupStore\.id\)"/)
  assert.match(source, /@tap="openStoreDetail\(store\.id\)"/)
  assert.match(source, /v-if="offerDetail\.pickupStore\.id"\s+name="arrow-right"/)
  assert.match(source, /v-if="store\.id"\s+name="arrow-right"/)

  const navigated = []
  const ui = runVueSetup(
    'pages/business/special-offer/detail.vue',
    'export { openStoreDetail }',
    {
      vue,
      '@dcloudio/uni-app': { onLoad() {}, onShareAppMessage() {} },
      '@/api/reception': { callService: () => {} },
      '@/utils/logger': { logger: { info() {}, error() {} } },
      '@/utils/share': { resolveShareLanding: async () => null },
      '@/composables/useShare': {
        useShare: () => ({
          available: { poster: false, link: false },
          showShareSheet: vue.ref(false),
          showPosterPopup: vue.ref(false),
          posterImage: vue.ref(''),
          openShareSheet() {},
          handleShareSelect() {},
          savePoster() {},
          getShareContent: () => ({})
        })
      },
      '@/types/share': { ShareScene: { SPECIAL_OFFER: 'special_offer' } },
      '@/components/share/ShareSheet.vue': {},
      '@/components/share/PosterPreview.vue': {},
      '@/components/common/AnnouncementBar.vue': {},
      '@/api/special-offer': { getSpecialOfferDetail: async () => ({}) },
      '@/utils/special-offer': {
        createEmptySpecialOfferDetail: () => ({ id: '', route: { from: '', to: '' }, vehicle: { images: [], image: '' }, packagePrice: 0, originalPrice: 0, rentalDays: 1, pickupStore: { id: '', name: '', address: '' }, returnStores: [] }),
        createSpecialBookingId: () => 'b1',
        specialOfferBlockReason: () => '',
        specialOfferSavings: () => 0
      }
    },
    {
      uni: {
        navigateTo({ url }) {
          navigated.push(url)
        },
        redirectTo() {},
        showLoading() {},
        hideLoading() {},
        showToast() {}
      }
    }
  )

  ui.openStoreDetail('')
  ui.openStoreDetail('   ')
  ui.openStoreDetail(undefined)
  ui.openStoreDetail('store-9')
  assert.deepEqual(navigated, ['/pages/business/store/detail?id=store-9'])
})

test('about 页面包含全国门店入口并跳转门店列表', () => {
  const source = readMiniFile('pages/profile-sub/about.vue')
  assert.match(source, /全国门店/)
  assert.match(source, /@tap="openStoreList"/)
  assert.match(source, /\/pages\/business\/store\/list/)
  assert.doesNotMatch(source, /刀刀/)
})

test('门店列表页支持 cityId 路由初始化、无 isRecommended 角标、搜索空态和切换全部城市', async () => {
  const source = readMiniFile('pages/business/store/list.vue')
  assert.doesNotMatch(source, /isRecommended/)
  assert.match(source, /v-else-if="!loading && filteredStores\.length === 0"/)
  assert.match(source, /v-if="!hasMore && filteredStores\.length > 0"/)

  let loadHandler
  const storeRequests = []
  const toasts = []
  const mockCities = [
    { id: 'city-bj', name: '北京', storeCount: 2 },
    { id: 'city-cd', name: '成都', storeCount: 0 }
  ]
  const mockStoresByCity = {
    '': [
      { id: 's1', name: '北京朝阳店', address: '朝阳区建国路' },
      { id: 's2', name: '北京海淀店', address: '海淀区中关村' }
    ],
    'city-bj': [
      { id: 's1', name: '北京朝阳店', address: '朝阳区建国路' },
      { id: 's2', name: '北京海淀店', address: '海淀区中关村' }
    ],
    'city-cd': []
  }

  const ui = runVueSetup(
    'pages/business/store/list.vue',
    'export { cities, stores, selectedCityId, searchKeyword, filteredStores, isSearchEmpty, emptyStateText, emptyStateButtonText, handleEmptyAction, selectCity, loadCities }',
    {
      vue,
      '@dcloudio/uni-app': {
        onLoad(fn) {
          loadHandler = fn
        }
      },
      '@/api/store': {
        getCities: async () => mockCities,
        getStores: async (cityId) => {
          storeRequests.push(cityId)
          return mockStoresByCity[cityId] ?? []
        }
      },
      '@/components/base/EmptyState.vue': {},
      '@/utils/logger': { logger: { error() {}, debug() {} } }
    },
    {
      uni: {
        showToast(options) {
          toasts.push(options)
        },
        navigateTo() {},
        makePhoneCall() {},
        openLocation() {}
      }
    }
  )

  loadHandler({ cityId: 'city-bj' })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, 'city-bj')
  assert.equal(ui.stores.value.length, 2)

  // Search yields 0 matches while stores.length > 0
  ui.searchKeyword.value = '不存在的关键词'
  assert.equal(ui.filteredStores.value.length, 0)
  assert.equal(ui.isSearchEmpty.value, true)
  assert.equal(ui.emptyStateText.value, '未找到匹配的门店')
  assert.equal(ui.emptyStateButtonText.value, '清除搜索')
  ui.handleEmptyAction()
  assert.equal(ui.searchKeyword.value, '')
  assert.equal(ui.filteredStores.value.length, 2)

  // Switch to a city with 0 stores, then click empty state button -> switches to all cities (no toast)
  ui.selectCity('city-cd')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.stores.value.length, 0)
  assert.equal(ui.emptyStateText.value, '暂无门店信息')
  assert.equal(ui.emptyStateButtonText.value, '查看全部城市')
  ui.handleEmptyAction()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, '')
  assert.equal(ui.stores.value.length, 2)
  assert.equal(toasts.length, 0)

  // Unmatched cityId safely falls back to all cities ('')
  loadHandler({ cityId: 'city-not-found' })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, '')
  assert.equal(storeRequests.at(-1), '')
})

test('门店详情页对 openingDate/description/facilities/services 进行空值防护', () => {
  const source = readMiniFile('pages/business/store/detail.vue')
  assert.match(source, /v-if="hasOpeningDate"/)
  assert.match(source, /v-if="hasDescription"/)
  assert.match(source, /v-if="visibleFacilities\.length > 0"/)
  assert.match(source, /v-if="visibleServices\.length > 0"/)

  const ui = runVueSetup(
    'pages/business/store/detail.vue',
    'export { store, hasOpeningDate, hasDescription, visibleFacilities, visibleServices }',
    {
      vue: { ...vue, onMounted() {} },
      '@/api/store': { getStoreDetail: async () => null },
      '@/utils/logger': { logger: { error() {} } }
    },
    {
      getCurrentPages: () => [{ options: {} }],
      uni: { showToast() {}, makePhoneCall() {}, openLocation() {}, navigateTo() {} }
    }
  )

  ui.store.value = {
    openingDate: '   ',
    description: '',
    facilities: ['', '  '],
    services: []
  }
  assert.equal(ui.hasOpeningDate.value, false)
  assert.equal(ui.hasDescription.value, false)
  assert.deepEqual(ui.visibleFacilities.value, [])
  assert.deepEqual(ui.visibleServices.value, [])

  ui.store.value = {
    openingDate: '2024-05-01',
    description: '标准房车服务门店',
    facilities: ['免费停车', '充电桩'],
    services: ['异地还车']
  }
  assert.equal(ui.hasOpeningDate.value, true)
  assert.equal(ui.hasDescription.value, true)
  assert.deepEqual(ui.visibleFacilities.value, ['免费停车', '充电桩'])
  assert.deepEqual(ui.visibleServices.value, ['异地还车'])
})
