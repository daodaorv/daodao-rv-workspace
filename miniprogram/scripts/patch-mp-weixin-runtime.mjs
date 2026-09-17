import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const DEFAULT_MP_WEIXIN_ROOT = path.join(projectRoot, 'unpackage', 'dist', 'dev', 'mp-weixin')
const DEFAULT_VENDOR_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'common', 'vendor.js')
const DEFAULT_CONTENT_API_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'api', 'content.js')
const DEFAULT_ORDER_CONFIRM_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'pages', 'order', 'confirm.js')
const DEFAULT_ORDER_PAY_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'pages', 'order', 'pay.js')
const DEFAULT_U_ICON_STYLE_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'uni_modules', 'uview-plus', 'components', 'u-icon', 'u-icon.wxss')
const DEFAULT_U_ICON_UTIL_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'uni_modules', 'uview-plus', 'components', 'u-icon', 'util.js')
const DEFAULT_U_ICON_FONT_PATH = path.join(projectRoot, 'static', 'uicon-iconfont.ttf')
const DEFAULT_PROJECT_CONFIG_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'project.config.json')
const DEFAULT_PROJECT_PRIVATE_CONFIG_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'project.private.config.json')
const STABLE_WECHAT_LIB_VERSION = '3.15.2'

const invalidCloseCodePattern = /socket\.close\(\{\s*code:\s*1006,\s*reason:\s*(["'])connect timeout\1\s*\}\);/m
const propsOptionsDestructurePattern = /const (\[[^\]]+\]) = instance\.propsOptions;/g
const propsOptionsForInPattern = /for \(const key in instance\.propsOptions\[0\]\) \{/g
const propsOptionsIndexPattern = /const ([A-Za-z_$][\w$]*) = instance\.propsOptions\[0\];/g
const normalizePropsOptionsReturnDestructurePattern = /const (\[[^\]]+\]) = (normalizePropsOptions\([^;]+\));/g
const runtimeSocketStartupPattern = /\binitRuntimeSocketService\(\);/g
const uniStatisticsStartupPattern = /\binstallPublicStat\(\);/g
const runtimeSocketServiceFunctionPattern =
  /function initRuntimeSocketService\(\) \{[\s\S]*?\n\}(?=\n(?:initRuntimeSocketService\(\);|\/\/ miniprogram: HBuilderX runtime log socket disabled|const ERROR_CHAR =))/m
const exportSfcPropsPattern = /for \(const \[key, val\] of (props2|props)\) \{/g

const generatedContentHelpers = `const PAGE_DECORATION_IMAGE_FALLBACKS = {
  banner: "/static/logo.png",
  visual_hero: "/static/images/member-plus-bg.png",
  feature_card: "/static/logo.png",
  empty_state: "/static/images/empty-vehicle.png",
  poster_template: "/static/invite-poster.jpg",
  "feature_card:campsite": "/static/images/campsite-1.jpg",
  "feature_card:tour": "/static/场景推荐2.jpg"
};
function isPlaceholderRemoteImageUrl(url) {
  const value = trimString(url);
  return /^https?:\\/\\/example\\.com(?::\\d+)?\\//i.test(value);
}
function resolveDecorationImage(block, fallback) {
  const key = trimString(block && block.config && block.config.key);
  const scopedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[\`\${block.type}:\${key}\`];
  const typedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[block.type];
  const image = trimString(block && block.config && block.config.image);
  if (!image || isPlaceholderRemoteImageUrl(image)) {
    return scopedFallback || fallback || typedFallback || "/static/logo.png";
  }
  return image;
}
function isNotFoundError(error) {
  return Boolean(error && typeof error === "object" && (error.statusCode === 404 || error.code === 404));
}
async function getOptionalContentPage(pageKey) {
  try {
    return await getContentPage(pageKey);
  } catch (error) {
    if (isNotFoundError(error)) {
      return normalizeContentPage(requirePageKey(pageKey), null);
    }
    throw error;
  }
}
`

const generatedOrderHelpers = `function isGeneratedPlaceholderRemoteImageUrl(url) {
  const value = typeof url === "string" ? url.trim() : "";
  return /^https?:\\/\\/example\\.com(?::\\d+)?\\//i.test(value);
}
function resolveGeneratedImageUrl(url, fallback) {
  const value = typeof url === "string" ? url.trim() : "";
  return value && !isGeneratedPlaceholderRemoteImageUrl(value) ? value : fallback;
}
function resolveGeneratedVehicleImageUrl(url) {
  return resolveGeneratedImageUrl(url, "/static/场景推荐2.jpg");
}
function resolveGeneratedLicensePreviewUrl(url) {
  return resolveGeneratedImageUrl(url, "/static/empty-contacts.png");
}
`

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function replaceFirstInFunction(source, functionName, search, replacement) {
  const pattern = new RegExp(`(function ${functionName}\\([\\s\\S]*?)${escapeRegExp(search)}`)
  return source.replace(pattern, `$1${replacement}`)
}

function injectGeneratedContentHelpers(source) {
  if (source.includes('PAGE_DECORATION_IMAGE_FALLBACKS')) {
    return source
  }

  const requestImportPattern = /const utils_request = require\("\.\.\/utils\/request\.js"\);\r?\n/
  if (requestImportPattern.test(source)) {
    return source.replace(requestImportPattern, (match) => `${match}${generatedContentHelpers}`)
  }

  return `${generatedContentHelpers}${source}`
}

function injectGeneratedOrderHelpers(source) {
  if (source.includes('resolveGeneratedVehicleImageUrl')) {
    return source
  }

  const specialOfferImportPattern = /const utils_specialOffer = require\("\.\.\/\.\.\/utils\/special-offer\.js"\);\r?\n/
  if (specialOfferImportPattern.test(source)) {
    return source.replace(specialOfferImportPattern, (match) => `${match}${generatedOrderHelpers}`)
  }

  return `${generatedOrderHelpers}${source}`
}

export function patchGeneratedRuntimeSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  const nextSource = source
    .replace(invalidCloseCodePattern, (match) => match.replace('code: 1006', 'code: 1000'))
    .replace(
      propsOptionsDestructurePattern,
      'const $1 = instance.propsOptions || EMPTY_ARR;'
    )
    .replace(
      propsOptionsForInPattern,
      'for (const key in (instance.propsOptions && instance.propsOptions[0] || EMPTY_OBJ)) {'
    )
    .replace(
      propsOptionsIndexPattern,
      'const $1 = instance.propsOptions && instance.propsOptions[0];'
    )
    .replace(
      normalizePropsOptionsReturnDestructurePattern,
      'const $1 = $2 || EMPTY_ARR;'
    )
    .replace(
      runtimeSocketServiceFunctionPattern,
      'function initRuntimeSocketService() {\n  return Promise.resolve(false);\n}'
    )
    .replace(runtimeSocketStartupPattern, '// miniprogram: HBuilderX runtime log socket disabled')
    .replace(uniStatisticsStartupPattern, '// miniprogram: uni statistics disabled in local mp-weixin runtime')
    .replace(
      exportSfcPropsPattern,
      'for (const [key, val] of (Array.isArray($1) ? $1.filter(Array.isArray) : EMPTY_ARR)) {'
    )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchGeneratedIconStyleSource(source, fontDataUrl) {
  if (typeof source !== 'string') throw new TypeError('source must be a string')
  if (typeof fontDataUrl !== 'string' || !fontDataUrl.startsWith('data:font/ttf;base64,')) {
    throw new TypeError('fontDataUrl must be an inline TTF data URL')
  }
  const nextSource = source.replace(/@font-face\s*\{[^{}]*\}/g, (block) =>
    /font_2225171_8kdcwk4po24\.ttf|data:font\/(?:ttf|truetype)/.test(block) ? '' : block
  )
  return { changed: nextSource !== source, source: nextSource }
}

export function patchGeneratedIconUtilSource(source) {
  if (typeof source !== 'string') throw new TypeError('source must be a string')
  const nextSource = source.replace(
    'if (!isInlineFontSource(uni_modules_uviewPlus_libs_config_config.config.iconUrl)) {',
    'if (uni_modules_uviewPlus_libs_config_config.config.iconUrl) {'
  )
  return { changed: nextSource !== source, source: nextSource }
}

export function patchGeneratedProjectConfigSource(source) {
  if (typeof source !== 'string') throw new TypeError('source must be a string')

  let config
  try {
    config = JSON.parse(source)
  } catch (error) {
    throw new Error('generated WeChat project config must be valid JSON', { cause: error })
  }

  if (config.libVersion === STABLE_WECHAT_LIB_VERSION) {
    return { changed: false, source }
  }

  config.libVersion = STABLE_WECHAT_LIB_VERSION
  return { changed: true, source: `${JSON.stringify(config, null, 2)}\n` }
}

function createInlineIconFontDataUrl() {
  if (!fs.existsSync(DEFAULT_U_ICON_FONT_PATH)) {
    throw new Error(`uView icon font missing: ${DEFAULT_U_ICON_FONT_PATH}`)
  }
  return `data:font/ttf;base64,${fs.readFileSync(DEFAULT_U_ICON_FONT_PATH).toString('base64')}`
}

export function patchGeneratedOrderConfirmSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  let nextSource = injectGeneratedOrderHelpers(source)
  nextSource = nextSource
    .replace(
      'front: renterForm.value.driverLicenseFront || "",\n        back: renterForm.value.driverLicenseBack || ""',
      'front: renterForm.value.driverLicenseFront ? resolveGeneratedLicensePreviewUrl(renterForm.value.driverLicenseFront) : "",\n        back: renterForm.value.driverLicenseBack ? resolveGeneratedLicensePreviewUrl(renterForm.value.driverLicenseBack) : ""'
    )
    .replace(
      'orderData.value.vehicleImage = detail.vehicle.image || detail.vehicle.images[0] || "/static/logo.png";',
      'orderData.value.vehicleImage = resolveGeneratedVehicleImageUrl(detail.vehicle.image || (detail.vehicle.images && detail.vehicle.images[0]));'
    )
    .replace(
      'orderData.value.vehicleImage = resolveGeneratedVehicleImageUrl(detail.vehicle.image || detail.vehicle.images[0]);',
      'orderData.value.vehicleImage = resolveGeneratedVehicleImageUrl(detail.vehicle.image || (detail.vehicle.images && detail.vehicle.images[0]));'
    )
    .replace(
      'orderData.value.vehicleImage = vehicle.image || "/static/场景推荐2.jpg";',
      'orderData.value.vehicleImage = resolveGeneratedVehicleImageUrl(vehicle.image || (vehicle.images && vehicle.images[0]));'
    )
    .replace(
      'const orderNo = orderResult.orderNo;\n        utils_logger.logger.debug("订单信息", { orderId, orderNo });\n        common_vendor.index.navigateTo({\n          url: `/pages/order/pay?orderId=${orderId}&orderNo=${orderNo}&amount=${totalPrice.value}`\n        });',
      'const orderNo = orderResult.orderNo;\n        const payableAmount = Number(orderResult.actualAmount ?? orderResult.actualPrice ?? orderResult.totalAmount ?? orderResult.totalPrice ?? totalPrice.value);\n        utils_logger.logger.debug("订单信息", { orderId, orderNo, payableAmount });\n        common_vendor.index.navigateTo({\n          url: `/pages/order/pay?orderId=${orderId}&orderNo=${orderNo}&amount=${payableAmount}`\n        });'
    )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchGeneratedOrderPaySource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  const nextSource = source.replace(
    'if (!(cachedRouteParams == null ? void 0 : cachedRouteParams.amount)) {\n          orderAmount.value = Number(order.actualAmount ?? order.totalAmount ?? 0);\n        }',
    'orderAmount.value = Number(order.actualAmount ?? order.actualPrice ?? order.totalAmount ?? order.totalPrice ?? 0);'
  )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchGeneratedContentSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  let nextSource = injectGeneratedContentHelpers(source)
  nextSource = replaceFirstInFunction(
    nextSource,
    'toBannerItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.banner);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toVisualHeroItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.visual_hero);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toFeatureCardItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.feature_card);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toEmptyStateItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.empty_state);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toPosterTemplateItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.poster_template);'
  )
  nextSource = nextSource.replace(
    'const page = await getContentPage("hosting");',
    'const page = await getOptionalContentPage("hosting");'
  )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchMpWeixinRuntimeFile(filePath, patchSource) {
  if (!fs.existsSync(filePath)) {
    return {
      patched: false,
      reason: 'missing'
    }
  }

  const source = fs.readFileSync(filePath, 'utf8')
  const result = patchSource(source)
  if (!result.changed) {
    return {
      patched: false,
      reason: 'unchanged'
    }
  }

  fs.writeFileSync(filePath, result.source, 'utf8')
  return {
    patched: true,
    reason: 'patched'
  }
}

export function patchMpWeixinRuntimeFiles(filePatches = [
  { filePath: DEFAULT_VENDOR_PATH, patchSource: patchGeneratedRuntimeSource },
  { filePath: DEFAULT_PROJECT_CONFIG_PATH, patchSource: patchGeneratedProjectConfigSource },
  { filePath: DEFAULT_PROJECT_PRIVATE_CONFIG_PATH, patchSource: patchGeneratedProjectConfigSource },
  { filePath: DEFAULT_U_ICON_STYLE_PATH, patchSource: (source) => patchGeneratedIconStyleSource(source, createInlineIconFontDataUrl()) },
  { filePath: DEFAULT_U_ICON_UTIL_PATH, patchSource: patchGeneratedIconUtilSource },
  { filePath: DEFAULT_CONTENT_API_PATH, patchSource: patchGeneratedContentSource },
  { filePath: DEFAULT_ORDER_CONFIRM_PATH, patchSource: patchGeneratedOrderConfirmSource },
  { filePath: DEFAULT_ORDER_PAY_PATH, patchSource: patchGeneratedOrderPaySource }
]) {
  return filePatches.map(({ filePath, patchSource }) => ({
    filePath,
    ...patchMpWeixinRuntimeFile(filePath, patchSource)
  }))
}

function runCli() {
  const results = patchMpWeixinRuntimeFiles()

  for (const result of results) {
    if (result.reason === 'missing') {
      console.log(`[miniprogram] mp-weixin runtime patch skipped: ${result.filePath} not found`)
      continue
    }

    if (result.patched) {
      console.log(`[miniprogram] mp-weixin runtime patch applied: ${result.filePath}`)
    } else {
      console.log(`[miniprogram] mp-weixin runtime patch already clean: ${result.filePath}`)
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli()
}
