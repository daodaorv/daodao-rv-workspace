import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

function readSource(relativePath: string) {
  return readFileSync(join(root, relativePath), 'utf8')
}

test('微信两端按钮样式避开 WXSS 不支持的 :is 列表，并保留交互态和禁用条件', () => {
  for (const client of ['.', '../mobile-admin']) {
    const app = readSource(join(client, 'App.vue'))
    for (const state of [':hover', ':active']) {
      assert.ok(app.includes(`button[type='primary']:not([plain]):not([disabled])${state}`), `${client} ${state}`)
    }
    assert.ok(app.includes("button[type='primary'].button-hover:not([plain]):not([disabled])"))
    const dirs = client === '.' ? ['components', 'pages'] : ['components', 'pages', 'styles']
    const files = dirs.flatMap(dir => readdirSync(join(root, client, dir), { recursive: true, encoding: 'utf8' })
      .filter(file => /\.(vue|s?css)$/.test(file)).map(file => join(dir, file)))
    for (const file of ['App.vue', ...files]) {
      const path = join(client, file)
      assert.doesNotMatch(readSource(path), /:is\([^)]*,/, path)
    }
  }
})

test('uview platform detection explicitly supports HarmonyOS', () => {
  const stickySource = readSource('uni_modules/uview-plus/components/u-sticky/u-sticky.vue')
  const bridgeSource = readSource('uni_modules/uview-plus/libs/util/gcanvas/bridge/bridge-weex.js')
  const syncSource = readSource('scripts/sync-uview-plus.js')

  assert.match(stickySource, /platformName === 'harmonyos'/)
  assert.match(stickySource, /platformName === 'ohos'/)
  assert.match(bridgeSource, /const isWeexHarmony =/)
  assert.match(bridgeSource, /weexPlatform\.indexOf\('harmony'\)/)
  assert.doesNotMatch(bridgeSource, /\/ios\/i\.test\(WXEnvironment\.platform\)/)
  assert.match(syncSource, /patchHarmonyCompatibility/)
})

test('uview markdown uses semantic classes instead of unsupported tag selectors', () => {
  const markdownSource = readSource('uni_modules/uview-plus/components/u-markdown/u-markdown.vue')
  const syncSource = readSource('scripts/sync-uview-plus.js')

  assert.match(markdownSource, /addSemanticClasses\(html\)/)
  assert.match(markdownSource, /\.up-markdown-h1/)
  assert.match(markdownSource, /\.up-markdown-p/)
  assert.doesNotMatch(markdownSource, /::v-deep\s+(?:h[1-6]|p|a|ul|ol|li|blockquote|pre|code|table|th|td|tr|img|hr)\b/)
  assert.match(syncSource, /patchMarkdownMiniProgramSelectors/)
})

test('rich text pages use class selectors that compile safely for mini programs', () => {
  const helpArticleSource = readSource('pages/business/help/article.vue')
  const campsiteSource = readSource('pages/business/campsite/detail.vue')

  for (const [file, source] of [
    ['pages/business/help/article.vue', helpArticleSource],
    ['pages/business/campsite/detail.vue', campsiteSource]
  ] as const) {
    assert.doesNotMatch(
      source,
      /:deep\((?:h[1-6]|p|li|ul|ol|strong|a|blockquote|pre|code|table|img|hr)\)/,
      `${file} still contains a rich-text tag selector`
    )
  }

  assert.match(helpArticleSource, /article-rich-heading-1/)
  assert.match(helpArticleSource, /article-rich-paragraph/)
  assert.match(campsiteSource, /campsiteDescriptionNodes/)
  assert.match(campsiteSource, /campsite-rich-paragraph/)
})

test('WeChat u-icon source uses packaged SVG icons after compilation', () => {
  const source = readSource('uni_modules/uview-plus/components/u-icon/u-icon.vue')
  const utilSource = readSource('uni_modules/uview-plus/components/u-icon/util.js')

  assert.match(source, /#ifdef MP-WEIXIN[\s\S]*使用随包 SVG 图标/)
  assert.match(source, /class="u-icon__svg"[\s\S]*:src="wechatIconUrl"/)
  assert.doesNotMatch(source, /maskImage|webkitMaskImage/)
  assert.match(utilSource, /if \(config\.iconUrl\)/)
  assert.match(source, /#ifdef H5[\s\S]*url\(['"]\/static\/uicon-iconfont\.ttf/)
})

test('customer miniprogram does not expose staff account applications', () => {
  const profileSource = readSource('pages/profile/index.vue')
  const pagesSource = readSource('pages.json')

  assert.doesNotMatch(profileSource, /员工账号申请|staff-application/)
  assert.doesNotMatch(pagesSource, /staff-application/)
})

test('user-visible miniprogram pages do not contain known mojibake fragments', () => {
  const files = [
    'pages/index/index.vue',
    'pages/community-sub/publish.vue',
    'pages/community-sub/detail.vue',
    'pages/community-sub/user.vue'
  ]

  const brokenFragments = [
    '闄愭椂',
    '鎴胯溅',
    '鍙戝竷',
    '閫夋嫨',
    '娣诲姞',
    '鐐瑰嚮',
    '澶╄捣',
    '涓婁紶',
    '鎻愮ず',
    '纭畾',
    '璇峰～',
    '绀惧尯',
    '鍔犺浇',
    '鍖垮悕',
    '绮変笣',
    '鍏虫敞',
    '鑾疯禐',
    '钀ュ湴',
    '绉熻溅'
  ]

  for (const file of files) {
    const source = readSource(file)
    for (const fragment of brokenFragments) {
      assert.equal(source.includes(fragment), false, `${file} still contains mojibake fragment ${fragment}`)
    }
  }
})

test('real input and textarea selectors avoid H5 box-sizing focus risk', () => {
  const files = [
    'pages/community-sub/publish.vue',
    'pages/business/tour/booking.vue',
    'pages/hosting-sub/old-car/index.vue'
  ]

  for (const file of files) {
    assert.equal(
      readSource(file).includes('box-sizing: border-box'),
      false,
      `${file} still sets box-sizing: border-box on form controls`
    )
  }
})

test('community publish page no longer uses local mock product candidates', () => {
  const source = readSource('pages/community-sub/publish.vue')

  assert.equal(source.includes('getMockProducts'), false)
  assert.equal(source.includes('产品仍使用页面内静态候选'), false)
  assert.equal(source.includes("id: 'camp-1'"), false)
  assert.equal(source.includes("id: 'tour-1'"), false)
  assert.equal(source.includes("id: 'rental-1'"), false)
})

test('order list load more is not left as an empty mock implementation', () => {
  const source = readSource('pages/order/list.vue')

  assert.equal(source.includes('Mock load more'), false)
  assert.match(source, /const\s+loadMore\s*=\s*(?:async\s*)?\(\)\s*=>\s*{[\s\S]*page\.value/)
})

test('order api exposes reversible visibility actions instead of physical deletion', () => {
  const apiSource = readSource('api/order.ts')
  const smokeSource = readSource('scripts/real-api-smoke.mjs')
  const typeSource = readSource('types/order.ts')

  assert.doesNotMatch(apiSource, /\bdeleteOrder\b/)
  assert.doesNotMatch(apiSource, /import\s*{[^}]*\bdel\b[^}]*}\s*from\s*['"]@\/utils\/request['"]/)
  assert.match(apiSource, /visibility\?:\s*['"]visible['"]\s*\|\s*['"]hidden['"]\s*\|\s*['"]all['"]/)
  assert.match(apiSource, /export\s+function\s+hideOrder[\s\S]*post[\s\S]*\/hide/)
  assert.match(apiSource, /export\s+function\s+unhideOrder[\s\S]*post[\s\S]*\/unhide/)
  assert.doesNotMatch(
    smokeSource,
    /\bdeleteOrderPayload\b|throw\s+new\s+Error\(['"]order delete response invalid/
  )
  assert.doesNotMatch(
    smokeSource,
    /\/v1\/orders\/\$\{[^}]+\}`,[\s\S]{0,80}method:\s*['"]DELETE['"]/
  )
  assert.match(smokeSource, /\/v1\/orders\?visibility=visible/)
  assert.match(smokeSource, /\bhideOrderPayload\b[\s\S]*\/hide[\s\S]*method:\s*['"]POST['"]/)
  assert.match(typeSource, /customerHiddenAt\?:\s*string\s*\|\s*null/)
  assert.match(typeSource, /visibility\?:\s*['"]visible['"]\s*\|\s*['"]hidden['"]\s*\|\s*['"]all['"]/)
})

test('order list hides and restores terminal records without deletion language', () => {
  const source = readSource('pages/order/list.vue')

  assert.doesNotMatch(
    source,
    /text:\s*['"]删除订单['"]|删除后无法恢复|title:\s*['"]确认删除['"]|handleDelete|code:\s*['"]delete['"]/
  )
  assert.match(source, /label:\s*['"]已隐藏['"][\s\S]*value:\s*['"]hidden['"]/)
  assert.match(source, /visibility[\s\S]*['"]hidden['"]/)
  assert.match(source, /['"]completed['"][\s\S]*['"]cancelled['"][\s\S]*['"]refunded['"]/)
  assert.match(source, /隐藏记录/)
  assert.match(source, /恢复记录/)
  assert.match(source, /不会删除[\s\S]*(?:交易|支付)[\s\S]*凭证/)
})

test('membership purchase page does not keep dead mock payment helpers', () => {
  const source = readSource('pages/business/membership/purchase.vue')

  assert.equal(source.includes('mock_nonce'), false)
  assert.equal(source.includes('mock_prepay_id'), false)
  assert.equal(source.includes('mock_order_info'), false)
  assert.equal(source.includes('模拟调用后端获取支付参数'), false)
  assert.equal(source.includes('模拟通知后端支付成功'), false)
})

test('reset password page calls the real auth api instead of fake success delay', () => {
  const source = readSource('pages/auth/reset-password.vue')

  assert.match(source, /resetPassword/)
  assert.match(source, /reset_password/)
  assert.equal(source.includes('Mock: 模拟重置密码'), false)
  assert.equal(source.includes('setTimeout(resolve'), false)
})

test('uploads use the configured API base URL and shared authorization wrapper', () => {
  const uploadSource = readSource('api/upload.ts')
  const ratingSource = readSource('api/rating.ts')
  const transferPaySource = readSource('pages/order/transfer-pay.vue')

  assert.match(uploadSource, /export function uploadAsset/)
  assert.match(uploadSource, /header\.Authorization\s*=\s*`Bearer \$\{token\}`/)
  assert.doesNotMatch(ratingSource, /url:\s*['"]\/v1\/ratings\/upload-image['"]/)
  assert.match(ratingSource, /API_BASE_URL/)
  assert.match(ratingSource, /uploadAsset/)
  assert.match(transferPaySource, /uploadAsset/)
  assert.doesNotMatch(transferPaySource, /uni\.uploadFile/)
})

test('map reverse geocode key is not hardcoded in the order report page', () => {
  const reportSource = readSource('pages/order/report.vue')
  const mapConfigSource = readSource('config/map.ts')

  assert.doesNotMatch(reportSource, /XOUBZ-[A-Z0-9-]+/)
  assert.doesNotMatch(reportSource, /GQZBZ-[A-Z0-9-]+/)
  assert.match(reportSource, /reverseGeocodeLocation/)
  assert.doesNotMatch(mapConfigSource, /TENCENT_MAP_H5_KEY|TENCENT_MAP_WEBSERVICE_KEY/)
  assert.doesNotMatch(mapConfigSource, /GQZBZ-[A-Z0-9-]+/)
  assert.match(mapConfigSource, /MAP_REVERSE_GEOCODE_PROXY_URL/)
  assert.match(mapConfigSource, /\/v1\/location\/reverse-geocode/)
  assert.doesNotMatch(mapConfigSource, /https:\/\/apis\.map\.qq\.com\/ws\/geocoder\/v1\//)
})

test('booking location resolves the city through the backend map proxy', () => {
  const locationSource = readSource('utils/location.ts')
  assert.match(locationSource, /reverseGeocodeLocation/)
  assert.doesNotMatch(locationSource, /Mock：根据坐标范围判断城市/)
  assert.doesNotMatch(locationSource, /默认返回北京/)
})

test('share poster and ranking flows do not keep mock success fallbacks', () => {
  const useShareSource = readSource('composables/useShare.ts')
  const achievementSource = readSource('composables/useShareAchievement.ts')
  const shareButtonSource = readSource('components/share/ShareButton.vue')
  const promotionCenterSource = readSource('pages/profile-sub/promotion-center.vue')

  assert.doesNotMatch(useShareSource, /简化版|TODO: 完整的海报生成功能|使用业务图片作为临时海报|\/static\/logo\.png/)
  assert.doesNotMatch(achievementSource, /TODO: 调用排行榜API|Mock数据|picsum\.photos|myRank\.value\s*=\s*15/)
  assert.doesNotMatch(shareButtonSource, /TODO: 实现海报生成逻辑/)
  assert.doesNotMatch(promotionCenterSource, /picsum\.photos|generatePoster\(posterConfig\)/)
  assert.match(promotionCenterSource, /shareApi\.generatePoster/)
})

test('managed decoration pages consume the unified content api', () => {
  const files = [
    'pages/index/index.vue',
    'pages/business/coupon-mall/index.vue',
    'pages/business/membership/index.vue',
    'pages/community/index.vue',
    'pages/hosting/index.vue',
    'pages/profile-sub/promotion-center.vue'
  ]

  for (const file of files) {
    assert.match(
      readSource(file),
      /@\/api\/content/,
      `${file} should read managed page decoration data from @/api/content`
    )
  }
})

test('homepage booking components do not contain malformed source fragments', () => {
  const files = [
    'components/business/BookingForm.vue',
    'components/business/CityStorePicker.vue',
    'components/business/RentDatePicker.vue'
  ]

  const brokenFragments = ['?->', '?/view>', '?/text>', '?/button>', '鍏眥{']

  for (const file of files) {
    const source = readSource(file)
    for (const fragment of brokenFragments) {
      assert.equal(source.includes(fragment), false, `${file} still contains malformed fragment ${fragment}`)
    }
  }
})

test('location store helpers guard nullish collections before sorting', () => {
  const source = readSource('utils/location.ts')

  assert.match(source, /sortStoresByDistance[\s\S]*!Array\.isArray\(stores\) \|\| stores\.length === 0 \|\| !userLocation/)
  assert.match(source, /sortStoresByName[\s\S]*!Array\.isArray\(stores\) \|\| stores\.length === 0/)
  assert.match(source, /findNearestStore[\s\S]*sortStoresByDistance\(stores, userLocation\)/)
})

test('promotion center opens achievements in the business subpackage', () => {
  const source = readSource('pages/profile-sub/promotion-center.vue')

  assert.match(source, /@click="navigateTo\('\/pages\/business\/share\/achievements'\)"/)
})

test('share achievements do not request protected data without a login session', () => {
  const source = readSource('composables/useShareAchievement.ts')

  assert.match(source, /function hasAuthSession\(\)/)
  assert.match(source, /if \(!hasAuthSession\(\)\)[\s\S]*achievements\.value = \[\]/)
  assert.match(source, /rankings\.value = Array\.isArray\(response\.data\?\.list\)/)
  assert.match(source, /const locked = \[\.\.\.lockedAchievements\.value\]/)
})

test('tour booking page exposes real insurance and add-on choices', () => {
  const source = readSource('pages/business/tour/booking.vue')

  assert.equal(source.includes('旅游 MVP 当前统一使用基础出行险'), false)
  assert.match(source, /insurancePlans/)
  assert.match(source, /tour\.fees/)
  assert.match(source, /fee\.feeType === 'insurance_fee'/)
  assert.match(source, /fee\.feeType === 'services_fee'/)
  assert.match(source, /保险与附加服务只表达订单费用和运营准备/)
  assert.match(source, /additionalServices:\s*selectedAdditionalServices\.value/)
})
