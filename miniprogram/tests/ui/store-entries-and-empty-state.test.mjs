import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'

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

function createVirtualDomRenderer() {
  const createNode = (tag) => ({
    tag,
    props: {},
    text: '',
    children: [],
    parent: null
  })
  const { createApp } = vue.createRenderer({
    createElement: (tag) => createNode(tag),
    createText: (text) => ({ tag: '#text', props: {}, text: String(text), children: [], parent: null }),
    createComment: (text) => ({ tag: '#comment', props: {}, text: String(text), children: [], parent: null }),
    setText: (node, text) => { node.text = String(text) },
    setElementText: (node, text) => {
      node.children = []
      node.text = String(text)
    },
    insert: (child, parent, anchor) => {
      if (child.parent) {
        const prevIdx = child.parent.children.indexOf(child)
        if (prevIdx >= 0) child.parent.children.splice(prevIdx, 1)
      }
      child.parent = parent
      if (anchor) {
        const idx = parent.children.indexOf(anchor)
        if (idx >= 0) {
          parent.children.splice(idx, 0, child)
          return
        }
      }
      parent.children.push(child)
    },
    remove: (child) => {
      if (!child.parent) return
      const idx = child.parent.children.indexOf(child)
      if (idx >= 0) child.parent.children.splice(idx, 1)
      child.parent = null
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => {
      if (!node.parent) return null
      const idx = node.parent.children.indexOf(node)
      return idx >= 0 ? (node.parent.children[idx + 1] ?? null) : null
    },
    patchProp: (el, key, _prev, next) => {
      if (next === null || next === undefined) {
        delete el.props[key]
      } else {
        el.props[key] = next
      }
    }
  })
  return { createApp, createRoot: () => createNode('root') }
}

function collectNodes(node, predicate, out = []) {
  if (predicate(node)) out.push(node)
  for (const child of node.children || []) {
    collectNodes(child, predicate, out)
  }
  return out
}

function textContentOf(node) {
  if (node.tag === '#text') return node.text
  if (node.tag === '#comment') return ''
  return (node.text || '') + (node.children || []).map(textContentOf).join('')
}

const MINI_NATIVE_TAGS = new Set(['view', 'text', 'image', 'scroll-view', 'button'])
const miniTemplateCompilerOptions = {
  isCustomElement: (tag) => MINI_NATIVE_TAGS.has(tag)
}

function compileSfcComponent(relativePath, dependencies, globals = {}) {
  const source = readMiniFile(relativePath)
  const { descriptor, errors } = parse(source, { filename: relativePath })
  assert.deepEqual(errors, [], `${relativePath} SFC 解析失败`)
  const scriptBlock = compileScript(descriptor, {
    id: relativePath,
    inlineTemplate: true,
    templateOptions: { compilerOptions: miniTemplateCompilerOptions }
  })
  const transpiled = ts.transpileModule(scriptBlock.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const mod = { exports: {} }
  runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    ...globals,
    require(id) {
      if (id === 'vue') return vue
      if (id in dependencies) return dependencies[id]
      throw new Error(`未声明的 SFC 依赖 (${relativePath}): ${id}`)
    }
  })
  return mod.exports.default
}

function compileRealUEmptyComponent() {
  const source = readMiniFile('uni_modules/uview-plus/components/u-empty/u-empty.vue')
  const { descriptor, errors } = parse(source, { filename: 'u-empty.vue' })
  assert.deepEqual(errors, [])
  const templateResult = compileTemplate({
    source: descriptor.template.content,
    filename: 'u-empty.vue',
    id: 'u-empty',
    compilerOptions: miniTemplateCompilerOptions
  })
  assert.deepEqual(templateResult.errors, [])
  const transpiled = ts.transpileModule(templateResult.code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const mod = { exports: {} }
  runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    require(id) {
      if (id === 'vue') return vue
      throw new Error(`未声明的 u-empty 依赖: ${id}`)
    }
  })
  return {
    name: 'u-empty',
    props: {
      show: { type: Boolean, default: true },
      mode: { type: String, default: 'data' },
      icon: { type: String, default: '' },
      text: { type: String, default: '' },
      textColor: { type: String, default: '#c0c4cc' },
      textSize: { type: [String, Number], default: 14 },
      iconColor: { type: String, default: '#c0c4cc' },
      iconSize: { type: [String, Number], default: 90 },
      width: { type: [String, Number], default: 160 },
      height: { type: [String, Number], default: 160 },
      marginTop: { type: [String, Number], default: 0 },
      customStyle: { type: Object, default: () => ({}) }
    },
    data() {
      return { icons: { search: '没有搜索结果', data: '数据为空' } }
    },
    computed: {
      emptyStyle() { return {} },
      textStyle() { return {} },
      isSrc() { return typeof this.icon === 'string' && this.icon.includes('/') }
    },
    methods: {
      addUnit: (v) => String(v)
    },
    render: mod.exports.render
  }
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

test('真实模板渲染 store/list -> EmptyState -> u-empty 插槽链路，验证三种空态按钮真实可见并可点击触发', async () => {
  const EmptyStateComponent = compileSfcComponent('components/base/EmptyState.vue', {})
  const UEmptyComponent = compileRealUEmptyComponent()

  let loadHandler
  const storeRequests = []
  let shouldFailStores = false
  const mockCities = [
    { id: 'city-bj', name: '北京', storeCount: 2 },
    { id: 'city-cd', name: '成都', storeCount: 0 }
  ]
  const mockStoresByCity = {
    '': [
      { id: 's1', name: '北京朝阳店', address: '朝阳区建国路', images: ['/static/logo.png'], facilities: [] },
      { id: 's2', name: '北京海淀店', address: '海淀区中关村', images: ['/static/logo.png'], facilities: [] }
    ],
    'city-bj': [
      { id: 's1', name: '北京朝阳店', address: '朝阳区建国路', images: ['/static/logo.png'], facilities: [] },
      { id: 's2', name: '北京海淀店', address: '海淀区中关村', images: ['/static/logo.png'], facilities: [] }
    ],
    'city-cd': []
  }

  const StoreListComponent = compileSfcComponent(
    'pages/business/store/list.vue',
    {
      '@dcloudio/uni-app': {
        onLoad(fn) {
          loadHandler = fn
        }
      },
      '@/api/store': {
        getCities: async () => mockCities,
        getStores: async (cityId) => {
          storeRequests.push(cityId)
          if (shouldFailStores) throw new Error('网络异常')
          return mockStoresByCity[cityId] ?? []
        }
      },
      '@/components/base/EmptyState.vue': { default: EmptyStateComponent },
      '@/utils/logger': { logger: { error() {}, debug() {} } }
    },
    {
      uni: {
        showToast() {},
        navigateTo() {},
        makePhoneCall() {},
        openLocation() {}
      }
    }
  )

  const { createApp, createRoot } = createVirtualDomRenderer()
  const root = createRoot()
  let searchModelUpdate = null
  const app = createApp(StoreListComponent)
  app.component('scroll-view', {
    render() {
      return vue.h('scroll-view', this.$slots.default?.())
    }
  })
  app.component('u-empty', UEmptyComponent)
  app.component('u-button', {
    props: ['text'],
    emits: ['click'],
    render() {
      return vue.h('u-button-rendered', { onClick: () => this.$emit('click') }, this.text)
    }
  })
  app.component('u-search', {
    props: ['modelValue'],
    emits: ['update:modelValue', 'search', 'clear'],
    setup(_props, { emit }) {
      searchModelUpdate = (val) => emit('update:modelValue', val)
      return () => vue.h('u-search-stub')
    }
  })
  app.component('u-icon', { render: () => vue.h('u-icon-stub') })
  app.component('up-icon', { render: () => vue.h('up-icon-stub') })
  app.component('u-skeleton', { render: () => vue.h('u-skeleton-stub') })
  app.component('u-loading-icon', { render: () => vue.h('u-loading-stub') })
  app.mount(root)

  const flush = async () => {
    await Promise.resolve()
    await vue.nextTick()
    await new Promise((resolve) => setImmediate(resolve))
    await vue.nextTick()
  }

  const findEmptyButton = () => collectNodes(root, (n) => n.tag === 'u-button-rendered')[0]

  // 1. 打开有门店的城市并输入不匹配搜索词 -> 真实渲染「清除搜索」按钮且点击可恢复门店列表
  loadHandler({ cityId: 'city-bj' })
  await flush()
  assert.equal(findEmptyButton(), undefined)

  searchModelUpdate('不存在的关键词')
  await flush()
  const clearBtn = findEmptyButton()
  assert.ok(clearBtn, '搜索空态必须在真实 u-empty 默认插槽中渲染出操作按钮')
  assert.equal(textContentOf(clearBtn), '清除搜索')
  assert.match(textContentOf(root), /未找到匹配的门店/)
  clearBtn.props.onClick()
  await flush()
  assert.equal(findEmptyButton(), undefined)

  // 2. 切到空城市且同时带有搜索词 -> 仍优先展示搜索空态（「未找到匹配的门店」+「清除搜索」），不误判为普通「暂无门店」
  const cityItems = collectNodes(root, (n) => n.props?.class?.includes?.('city-item'))
  const chengduTab = cityItems.find((n) => textContentOf(n).includes('成都'))
  assert.ok(chengduTab)
  searchModelUpdate('朝阳')
  chengduTab.props.onClick()
  await flush()
  const searchEmptyOnEmptyCityBtn = findEmptyButton()
  assert.ok(searchEmptyOnEmptyCityBtn)
  assert.equal(textContentOf(searchEmptyOnEmptyCityBtn), '清除搜索')
  assert.match(textContentOf(root), /未找到匹配的门店/)

  // 清除搜索后露出单城无门店空态 -> 真实渲染「查看全部城市」按钮，点击后真实切到全部城市
  searchEmptyOnEmptyCityBtn.props.onClick()
  await flush()
  const switchAllBtn = findEmptyButton()
  assert.ok(switchAllBtn, '单城空态必须真实渲染「查看全部城市」按钮')
  assert.equal(textContentOf(switchAllBtn), '查看全部城市')

  // 模拟切到全部城市时网络失败 -> 露出「刷新门店」按钮，点击刷新时重试全部城市而非重放初始 city-bj
  shouldFailStores = true
  switchAllBtn.props.onClick()
  await flush()
  const refreshBtn = findEmptyButton()
  assert.ok(refreshBtn, '全城失败空态必须真实渲染「刷新门店」按钮')
  assert.equal(textContentOf(refreshBtn), '刷新门店')

  shouldFailStores = false
  refreshBtn.props.onClick()
  await flush()
  assert.equal(storeRequests.at(-1), '', '点击刷新门店必须重试全部城市，不能重放旧路由 cityId')
  assert.equal(findEmptyButton(), undefined)
  assert.match(textContentOf(root), /北京朝阳店/)

  app.unmount()
})

test('门店列表页支持 generation 乱序保护、切城失败清空旧门店、route cityId 仅首次消费', async () => {
  const source = readMiniFile('pages/business/store/list.vue')
  assert.doesNotMatch(source, /isRecommended/)
  assert.match(source, /v-else-if="!loading && filteredStores\.length === 0"/)
  assert.match(source, /v-if="!hasMore && filteredStores\.length > 0"/)

  let loadHandler
  const toasts = []
  let citiesList = [
    { id: 'city-bj', name: '北京', storeCount: 2 },
    { id: 'city-sh', name: '上海', storeCount: 1 }
  ]
  const pendingStoreCalls = []

  const ui = runVueSetup(
    'pages/business/store/list.vue',
    'export { cities, stores, selectedCityId, searchKeyword, loading, filteredStores, isSearchEmpty, emptyStateText, emptyStateButtonText, handleEmptyAction, selectCity, loadCities }',
    {
      vue,
      '@dcloudio/uni-app': {
        onLoad(fn) {
          loadHandler = fn
        }
      },
      '@/api/store': {
        getCities: async () => citiesList,
        getStores: (cityId) => new Promise((resolve, reject) => {
          pendingStoreCalls.push({ cityId, resolve, reject })
        })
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

  // 1. 首次 onLoad 携带 city-bj，慢请求未完成前用户切到 city-sh
  loadHandler({ cityId: 'city-bj' })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, 'city-bj')
  assert.equal(pendingStoreCalls.length, 1)
  const slowBj = pendingStoreCalls[0]

  ui.selectCity('city-sh')
  assert.equal(pendingStoreCalls.length, 2)
  const fastSh = pendingStoreCalls[1]

  // 上海先返回
  fastSh.resolve([{ id: 'sh-1', name: '上海浦东店', address: '浦东新区' }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.loading.value, false)
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['sh-1'])

  // 慢北京晚归（成功）-> 必须忽略，不得覆盖上海门店
  slowBj.resolve([{ id: 'bj-1', name: '北京朝阳店', address: '朝阳区' }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['sh-1'])
  assert.equal(toasts.length, 0)

  // 2. 再次切城时旧慢请求晚归失败 -> 不得清空新城市门店也不得弹错误 toast
  ui.selectCity('city-bj')
  const slowBjReject = pendingStoreCalls[2]
  ui.selectCity('city-sh')
  const fastSh2 = pendingStoreCalls[3]
  fastSh2.resolve([{ id: 'sh-2', name: '上海虹桥店', address: '闵行区' }])
  await new Promise((resolve) => setImmediate(resolve))
  slowBjReject.reject(new Error('旧请求超时'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['sh-2'])
  assert.equal(toasts.length, 0)

  // 3. 最新切城/刷新请求失败 -> 必须清空旧门店，防止残留错误城市数据
  ui.selectCity('city-sh')
  const latestFail = pendingStoreCalls[4]
  latestFail.reject(new Error('接口错误'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual([...ui.stores.value], [])
  assert.equal(ui.loading.value, false)
  assert.equal(toasts.length, 1)

  // 4. 用户切到全部城市('')后再刷新 loadCities -> 不重放旧路由 city-bj
  ui.selectCity('')
  pendingStoreCalls[5].resolve([])
  await new Promise((resolve) => setImmediate(resolve))
  const refreshPromise = ui.loadCities()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, '')
  assert.equal(pendingStoreCalls[6].cityId, '')
  pendingStoreCalls[6].resolve([{ id: 'all-1', name: '全国门店', address: '全国' }])
  await refreshPromise

  // 5. 若当前选中城市在新城市列表中消失，loadCities 自动清空为全部城市
  ui.selectCity('city-sh')
  pendingStoreCalls[7].resolve([])
  await new Promise((resolve) => setImmediate(resolve))
  citiesList = [{ id: 'city-bj', name: '北京', storeCount: 2 }]
  const vanishedRefresh = ui.loadCities()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, '')
  assert.equal(pendingStoreCalls[8].cityId, '')
  pendingStoreCalls[8].resolve([])
  await vanishedRefresh
})

test('门店列表页跨代际保护：旧城市刷新失败不清空新北京门店；失效上海重置全城后拒绝飞行中上海门店覆盖', async () => {
  const toasts = []
  const pendingCityCalls = []
  const pendingStoreCalls = []

  const ui = runVueSetup(
    'pages/business/store/list.vue',
    'export { cities, stores, selectedCityId, loading, selectCity, loadCities }',
    {
      vue,
      '@dcloudio/uni-app': { onLoad() {} },
      '@/api/store': {
        getCities: () => new Promise((resolve, reject) => {
          pendingCityCalls.push({ resolve, reject })
        }),
        getStores: (cityId) => new Promise((resolve, reject) => {
          pendingStoreCalls.push({ cityId, resolve, reject })
        })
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

  // 场景 1：旧城市刷新挂起期间用户切到北京并成功加载 -> 旧城市刷新失败严禁清空北京结果或弹失败 toast
  const staleCityRefresh = ui.loadCities()
  assert.equal(pendingCityCalls.length, 1)

  ui.selectCity('city-bj')
  assert.equal(pendingStoreCalls.length, 1)
  pendingStoreCalls[0].resolve([{ id: 'bj-1', name: '北京朝阳店', address: '朝阳区' }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['bj-1'])
  assert.equal(ui.loading.value, false)

  pendingCityCalls[0].reject(new Error('旧城市请求超时'))
  await staleCityRefresh
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['bj-1'])
  assert.equal(ui.selectedCityId.value, 'city-bj')
  assert.equal(toasts.length, 0)

  // 场景 2：城市刷新挂起期间用户切到上海（上海门店请求在途）-> 迟到城市响应发现上海已失效，
  // 必须重置为全部城市并立即触发新的全城门店请求，拒绝之前飞行中的上海门店响应覆盖界面
  const cityRefresh2 = ui.loadCities()
  assert.equal(pendingCityCalls.length, 2)

  ui.selectCity('city-sh')
  assert.equal(pendingStoreCalls.length, 2)
  const inFlightShanghai = pendingStoreCalls[1]
  assert.equal(inFlightShanghai.cityId, 'city-sh')

  // 城市响应只含北京（不含上海）-> 必须重置 selectedCityId='' 并立即发起第 3 次全城 getStores('')
  pendingCityCalls[1].resolve([{ id: 'city-bj', name: '北京', storeCount: 1 }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ui.selectedCityId.value, '')
  assert.equal(pendingStoreCalls.length, 3)
  const allCitiesReq = pendingStoreCalls[2]
  assert.equal(allCitiesReq.cityId, '')

  // 飞行中的旧上海门店响应先到达 -> 必须被新代际丢弃
  inFlightShanghai.resolve([{ id: 'sh-stale', name: '已下线上海店', address: '浦东' }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual([...ui.stores.value], [])
  assert.equal(ui.loading.value, true)

  // 全城门店响应到达 -> 正确展示全部城市门店
  allCitiesReq.resolve([{ id: 'bj-2', name: '北京通州店', address: '通州区' }])
  await cityRefresh2
  assert.deepEqual(ui.stores.value.map((s) => s.id), ['bj-2'])
  assert.equal(ui.loading.value, false)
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

test('车辆详情有门店和评价时生成编码入口，无数据时隐藏链接和箭头', () => {
  const source = readMiniFile('pages/vehicle/detail.vue')
  const routeSetup = source.slice(source.indexOf('const storeDetailUrl'), source.indexOf('const createDefaultVehicle'))
  const vehicle = vue.ref({ id: '车/1&', storeId: '', reviewCount: 0 })
  const { storeDetailUrl, ratingsUrl } = runInNewContext(`${routeSetup}\n({ storeDetailUrl, ratingsUrl })`, {
    vehicle, computed: vue.computed
  })
  const linkedStore = source.match(/<navigator v-if="storeDetailUrl"[\s\S]*?<\/navigator>/)[0]
  const staticStore = source.match(/<view v-else class="store-tag">[\s\S]*?<\/view>/)[0]
  assert.match(linkedStore, /:url="storeDetailUrl"[\s\S]*arrow-right/)
  assert.doesNotMatch(staticStore, /arrow-right|@tap|@click/)
  assert.match(source, /<navigator v-if="ratingsUrl"[^>]*:url="ratingsUrl"/)
  assert.match(readMiniFile('pages.json'), /"path": "pages\/vehicle\/ratings"/)
  assert.equal(storeDetailUrl.value, '')
  assert.equal(ratingsUrl.value, '')
  vehicle.value.storeId = '店/1&'
  vehicle.value.reviewCount = 2
  assert.equal(storeDetailUrl.value, '/pages/business/store/detail?id=%E5%BA%97%2F1%26')
  assert.equal(ratingsUrl.value, '/pages/vehicle/ratings?id=%E8%BD%A6%2F1%26')
})

function mountRatings(getVehicleRatings) {
  let onLoad
  const previews = []
  const component = compileSfcComponent('pages/vehicle/ratings.vue', {
    '@dcloudio/uni-app': { onLoad(callback) { onLoad = callback } },
    '@/api/rating': { getVehicleRatings }
  }, { uni: { previewImage: (options) => previews.push(options) } })
  const { createApp, createRoot } = createVirtualDomRenderer()
  const root = createRoot()
  createApp(component).mount(root)
  return { root, onLoad, previews }
}

const waitForRatingRender = async () => {
  await new Promise((resolve) => setImmediate(resolve))
  await vue.nextTick()
}

test('车辆评价展示真实汇总和晒图，首屏失败后重试，翻页失败后保留首屏并重试同页', async () => {
  const calls = []
  const firstReview = { id: 'review-1', userName: '房车用户', content: '第一条评价',
    images: ['pic-a', 'pic-b'], date: '2026-12-20', rating: 5 }
  const { root, onLoad, previews } = mountRatings(async (id, { page, pageSize }) => {
    calls.push([id, page, pageSize])
    if (calls.length % 2 === 1) throw new Error('网络错误')
    return {
      list: page === 1 ? [firstReview] : [firstReview, {
        ...firstReview, id: 'review-2', content: '第二条评价', images: []
      }],
      averageRating: 4.37, total: 12, hasMore: page === 1, page
    }
  })
  const button = (label) => collectNodes(root, (node) => node.tag === 'button' && textContentOf(node) === label)[0]
  onLoad({ id: '车/1' })
  await waitForRatingRender()
  assert.match(textContentOf(root), /评价加载失败/)
  assert.doesNotMatch(textContentOf(root), /暂无评价/)
  const retry = button('重试').props.onTap
  retry()
  retry()
  await waitForRatingRender()
  assert.match(textContentOf(root), /平均评分 4\.4 \/ 5.*共 12 条评价.*第一条评价/)
  const photo = collectNodes(root, (node) => node.props['aria-label'] === '查看第 2 张评价图片')[0]
  photo.props.onTap()
  assert.equal(previews[0].current, 'pic-b')
  assert.deepEqual(previews[0].urls, ['pic-a', 'pic-b'])
  button('加载更多评价').props.onTap()
  await waitForRatingRender()
  assert.match(textContentOf(root), /第一条评价.*评价加载失败/)
  button('重试').props.onTap()
  await waitForRatingRender()
  assert.match(textContentOf(root), /第一条评价.*第二条评价/)
  assert.equal(textContentOf(root).match(/第一条评价/g).length, 1)
  assert.equal(button('加载更多评价'), undefined)
  assert.deepEqual(calls, [['车/1', 1, 10], ['车/1', 1, 10], ['车/1', 2, 10], ['车/1', 2, 10]])
})

test('车辆评价空态和缺车辆信息提示有各自的展示', async () => {
  const empty = mountRatings(async () => ({ list: [], total: 0, averageRating: 0, page: 1, hasMore: false }))
  empty.onLoad({ id: 'vehicle' })
  await waitForRatingRender()
  assert.match(textContentOf(empty.root), /暂无评价/)
  assert.doesNotMatch(textContentOf(empty.root), /平均评分|重试/)
  const missing = mountRatings(() => assert.fail('缺少车辆 ID 时不得请求'))
  missing.onLoad({})
  await waitForRatingRender()
  assert.match(textContentOf(missing.root), /缺少车辆信息/)
  assert.equal(collectNodes(missing.root, (node) => node.tag === 'button').length, 0)
})

test('我的评价保留隐藏状态、晒图样式、分页和编辑入口', async () => {
  const calls = []
  const navigation = []
  const rating = { id: 'review', orderId: 'order', type: 'VEHICLE', targetId: 'vehicle', targetName: '房车', status: 'HIDDEN' }
  const { getStatusName, loadRatings, loadMore, ratingList, handleEdit } = runVueSetup(
    'pages/business/rating/list.vue', 'export { getStatusName, handleEdit, loadRatings, loadMore, ratingList }', {
      vue, '@dcloudio/uni-app': { onLoad() {}, onShow() {} },
      '@/utils/logger': { logger: { error: assert.fail } },
      '@/utils/auth': { buildRedirectUrl: (path, { id }) => `${path}?id=${id}` },
      '@/api/rating': { getMyRatings: async ({ page }) => {
        calls.push(page)
        return { list: [page === 1 ? rating : { ...rating, id: 'second' }], hasMore: page === 1 }
      } }
    }, { uni: { navigateTo: ({ url }) => navigation.push(url) } }
  )
  assert.equal(getStatusName('HIDDEN'), '已隐藏')
  await loadRatings()
  loadMore()
  await waitForRatingRender()
  assert.deepEqual(calls, [1, 2])
  assert.deepEqual(Array.from(ratingList.value, ({ id }) => id), ['review', 'second'])
  handleEdit(rating)
  assert.deepEqual(navigation, ['/pages/business/rating/create?id=review'])
  for (const name of ['list', 'create']) {
    const source = readMiniFile(`pages/business/rating/${name}.vue`)
    assert.match(source, /<image[\s\S]*?class="image"/)
    assert.match(source, /\.image \{/)
  }
  assert.match(readMiniFile('pages/business/rating/list.vue'), /\.status-hidden/)
})

test('个人评价创建提交图文，编辑提交版本且保留未修改的图片', async () => {
  const writes = []
  const modals = []
  let onLoad
  const body = '  房车设施齐全，下次还会预约。  '
  const existing = {
    orderId: 'order', type: 'VEHICLE', targetId: 'vehicle', targetName: '房车', rating: 4,
    content: body, tags: ['设施齐全'], images: ['existing-photo'], imageAssetIds: ['existing-asset'],
    updatedAt: '2026-12-21T04:00:00.000Z'
  }
  const setup = () => runVueSetup('pages/business/rating/create.vue',
    'export { handleSubmit, content, images, imageAssetIds }', {
      vue, '@dcloudio/uni-app': { onLoad: (callback) => { onLoad = callback } },
      '@/utils/logger': { logger: { error: assert.fail } },
      '@/api/rating': {
        createRating: async (payload) => { writes.push({ payload }); return { rewardPoints: 0 } },
        getMyRating: async () => existing,
        updateRating: async (id, payload) => { writes.push({ id, payload }); return {} }
      }
    }, { uni: {
      showLoading() {}, hideLoading() {}, showToast: assert.fail, showModal: ({ title }) => modals.push(title)
    } }
  )
  const created = setup()
  await onLoad({ orderId: 'order', type: 'VEHICLE', targetId: 'vehicle', targetName: '房车' })
  created.content.value = body
  created.images.value = ['new-photo']
  created.imageAssetIds.value = ['new-asset']
  await created.handleSubmit()
  assert.deepEqual(JSON.parse(JSON.stringify(writes[0])), {
    payload: { orderId: 'order', type: 'VEHICLE', targetId: 'vehicle', targetName: '房车', rating: 5,
      content: body.trim(), tags: [], images: ['new-photo'], imageAssetIds: ['new-asset'] }
  })
  const edited = setup()
  await onLoad({ id: 'rating' })
  assert.deepEqual(edited.images.value, ['existing-photo'])
  await edited.handleSubmit()
  assert.deepEqual(JSON.parse(JSON.stringify(writes[1])), {
    id: 'rating', payload: { expectedUpdatedAt: existing.updatedAt, rating: 4, content: body.trim(), tags: ['设施齐全'] }
  })
  assert.deepEqual(modals, ['评价成功', '修改成功'])
})
