import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()

function readSource(relativePath: string) {
  return readFileSync(join(root, relativePath), 'utf8')
}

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
    'pages/hosting-sub/crowdfunding/participate.vue',
    'pages/hosting-sub/crowdfunding/create.vue',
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

test('membership purchase page does not keep dead mock payment helpers', () => {
  const source = readSource('pages/business/membership/purchase.vue')

  assert.equal(source.includes('mock_nonce'), false)
  assert.equal(source.includes('mock_prepay_id'), false)
  assert.equal(source.includes('mock_order_info'), false)
  assert.equal(source.includes('模拟调用后端获取支付参数'), false)
  assert.equal(source.includes('模拟通知后端支付成功'), false)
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
  assert.match(mapConfigSource, /TENCENT_MAP_H5_KEY/)
  assert.match(mapConfigSource, /MAP_REVERSE_GEOCODE_PROXY_URL/)
  assert.match(mapConfigSource, /\/v1\/location\/reverse-geocode/)
  assert.doesNotMatch(mapConfigSource, /https:\/\/apis\.map\.qq\.com\/ws\/geocoder\/v1\//)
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

test('tour booking page exposes real insurance and add-on choices', () => {
  const source = readSource('pages/business/tour/booking.vue')

  assert.equal(source.includes('旅游 MVP 当前统一使用基础出行险'), false)
  assert.match(source, /insurancePlans/)
  assert.match(source, /equipment_pack/)
  assert.match(source, /driver_service/)
  assert.match(source, /cleaning_pack/)
  assert.match(source, /保险与附加服务只表达订单费用和运营准备/)
  assert.match(source, /additionalServices:\s*selectedAdditionalServices\.value/)
})
