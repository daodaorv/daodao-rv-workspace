import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  patchGeneratedContentSource,
  patchGeneratedIconStyleSource,
  patchGeneratedIconUtilSource,
  patchGeneratedOrderConfirmSource,
  patchGeneratedOrderPaySource,
  patchGeneratedProjectConfigSource,
  patchGeneratedRuntimeSource,
  patchMpWeixinRuntimeFile
} from '../../scripts/patch-mp-weixin-runtime.mjs'

test('patchGeneratedProjectConfigSource pins a stable non-grey WeChat base library', () => {
  const result = patchGeneratedProjectConfigSource('{"libVersion":"3.17.0"}')

  assert.equal(result.changed, true)
  assert.equal(JSON.parse(result.source).libVersion, '3.15.2')
  assert.equal(patchGeneratedProjectConfigSource(result.source).changed, false)
})

test('patchGeneratedIconStyleSource removes blocking WXSS font registration', () => {
  const source = '@font-face { src: url("https://at.alicdn.com/t/font_2225171_8kdcwk4po24.ttf"); }'
  const result = patchGeneratedIconStyleSource(source, 'data:font/ttf;base64,VEVTVA==')
  assert.equal(result.changed, true)
  assert.doesNotMatch(result.source, /@font-face/)
  assert.doesNotMatch(result.source, /at\.alicdn\.com/)
})

test('patchGeneratedIconUtilSource loads the packaged Data URL at runtime', () => {
  const source = 'if (!isInlineFontSource(uni_modules_uviewPlus_libs_config_config.config.iconUrl)) {'
  const result = patchGeneratedIconUtilSource(source)
  assert.equal(result.changed, true)
  assert.match(result.source, /if \(uni_modules_uviewPlus_libs_config_config\.config\.iconUrl\)/)
})

test('patchGeneratedRuntimeSource disables HBuilderX log socket startup and rewrites invalid close code', () => {
  const source = `
function tryConnectSocket() {
  const timer = setTimeout(() => {
    socket.close({
      code: 1006,
      reason: "connect timeout"
    });
  }, SOCKET_TIMEOUT);
}
function initRuntimeSocketService() {
  const hosts = "192.168.0.103,127.0.0.1";
  const port = "8090";
  const id = "mp-weixin_Gvb6hT";
  return initRuntimeSocket(hosts, port, id);
}
initRuntimeSocketService();
installPublicStat();
const ERROR_CHAR = "error";
`

  const result = patchGeneratedRuntimeSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /code:\s*1000/)
  assert.doesNotMatch(result.source, /code:\s*1006/)
  assert.doesNotMatch(result.source, /\binitRuntimeSocketService\(\);/)
  assert.doesNotMatch(result.source, /\binstallPublicStat\(\);/)
  assert.doesNotMatch(result.source, /const port = "8090"/)
  assert.doesNotMatch(result.source, /initRuntimeSocket\(hosts, port, id\)/)
  assert.match(result.source, /function initRuntimeSocketService\(\) \{\s*return Promise\.resolve\(false\);\s*\}/)
  assert.match(result.source, /HBuilderX runtime log socket disabled/)
  assert.match(result.source, /uni statistics disabled/)
})

test('patchGeneratedRuntimeSource guards generated null iterable access', () => {
  const source = `
const EMPTY_ARR = Object.freeze([]);
const EMPTY_OBJ = {};
function applyOptions(instance) {
  const [propsOptions] = instance.propsOptions;
  if (propsOptions) {}
}
function initProps(instance) {
  for (const key in instance.propsOptions[0]) {
    props[key] = void 0;
  }
}
function updateProps(instance) {
  const [options] = instance.propsOptions;
}
function normalizePropsOptions(comp, appContext) {
  const [props2, keys] = normalizePropsOptions(raw2, appContext, true);
}
const _export_sfc = (sfc, props2) => {
  for (const [key, val] of props2) {
    sfc[key] = val;
  }
};
`

  const result = patchGeneratedRuntimeSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /const \[propsOptions\] = instance\.propsOptions \|\| EMPTY_ARR;/)
  assert.match(result.source, /for \(const key in \(instance\.propsOptions && instance\.propsOptions\[0\] \|\| EMPTY_OBJ\)\) \{/)
  assert.match(result.source, /const \[options\] = instance\.propsOptions \|\| EMPTY_ARR;/)
  assert.match(result.source, /const \[props2, keys\] = normalizePropsOptions\(raw2, appContext, true\) \|\| EMPTY_ARR;/)
  assert.match(result.source, /Array\.isArray\(props2\) \? props2\.filter\(Array\.isArray\) : EMPTY_ARR/)
})

test('patchGeneratedContentSource restores page decoration image fallback normalization', () => {
  const source = `
const utils_request = require("../utils/request.js");
function trimString(value) {
  return typeof value === "string" ? value.trim() : "";
}
function normalizeContentPage(pageKey, payload) {
  return { pageKey, blocks: [] };
}
function requirePageKey(pageKey) {
  const normalized = trimString(pageKey);
  if (!normalized) {
    throw new TypeError("pageKey is required");
  }
  return normalized;
}
function getContentPage(pageKey) {
  return utils_request.request({ url: pageKey });
}
function toFeatureCardItem(block, index) {
  const image = trimString(block.config.image);
  const title = trimString(block.config.title) || block.title;
  const key = trimString(block.config.key) || \`feature-\${index + 1}\`;
  return { image, title, key };
}
async function getHostingDecoration() {
  const page = await getContentPage("hosting");
  return { page };
}
`

  const result = patchGeneratedContentSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /PAGE_DECORATION_IMAGE_FALLBACKS/)
  assert.match(result.source, /"feature_card:campsite": "\/static\/images\/campsite-1\.jpg"/)
  assert.match(result.source, /"feature_card:tour": "\/static\/场景推荐2\.jpg"/)
  assert.match(result.source, /const image = resolveDecorationImage\(block, PAGE_DECORATION_IMAGE_FALLBACKS\.feature_card\);/)
  assert.match(result.source, /const page = await getOptionalContentPage\("hosting"\);/)
})

test('patchGeneratedOrderConfirmSource removes stale image placeholders and forwards backend payable amount', () => {
  const source = `
const utils_specialOffer = require("../../utils/special-offer.js");
function setup() {
  const syncLicensePreview = () => {
      licensePreview.value = {
        front: renterForm.value.driverLicenseFront || "",
        back: renterForm.value.driverLicenseBack || ""
      };
    };
  orderData.value.vehicleImage = detail.vehicle.image || detail.vehicle.images[0] || "/static/logo.png";
  orderData.value.vehicleImage = vehicle.image || "/static/场景推荐2.jpg";
  const orderNo = orderResult.orderNo;
        utils_logger.logger.debug("订单信息", { orderId, orderNo });
        common_vendor.index.navigateTo({
          url: \`/pages/order/pay?orderId=\${orderId}&orderNo=\${orderNo}&amount=\${totalPrice.value}\`
        });
}
`

  const result = patchGeneratedOrderConfirmSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /resolveGeneratedVehicleImageUrl/)
  assert.match(result.source, /resolveGeneratedLicensePreviewUrl/)
  assert.match(result.source, /const payableAmount = Number\(orderResult\.actualAmount \?\? orderResult\.actualPrice \?\? orderResult\.totalAmount \?\? orderResult\.totalPrice \?\? totalPrice\.value\);/)
  assert.match(result.source, /amount=\$\{payableAmount\}/)
  assert.doesNotMatch(result.source, /amount=\$\{totalPrice\.value\}/)
})

test('patchGeneratedOrderPaySource trusts backend order detail amount over route amount', () => {
  const source = `
const loadOrderSummary = async (currentOrderNo) => {
  const order = await api_order.getOrderDetail(currentOrderNo);
  orderId.value = order.id || "";
        if (!(cachedRouteParams == null ? void 0 : cachedRouteParams.amount)) {
          orderAmount.value = Number(order.actualAmount ?? order.totalAmount ?? 0);
        }
};
`

  const result = patchGeneratedOrderPaySource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /orderAmount\.value = Number\(order\.actualAmount \?\? order\.actualPrice \?\? order\.totalAmount \?\? order\.totalPrice \?\? 0\);/)
  assert.doesNotMatch(result.source, /cachedRouteParams/)
})

test('patchMpWeixinRuntimeFile patches generated files in place', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'miniprogram-mp-runtime-'))
  const vendorPath = path.join(tempDir, 'vendor.js')
  fs.writeFileSync(
    vendorPath,
    'setTimeout(() => { socket.close({ code: 1006, reason: "connect timeout" }); }, SOCKET_TIMEOUT); initRuntimeSocketService();',
    'utf8'
  )

  const result = patchMpWeixinRuntimeFile(vendorPath, patchGeneratedRuntimeSource)
  const patched = fs.readFileSync(vendorPath, 'utf8')

  assert.deepEqual(result, {
    patched: true,
    reason: 'patched'
  })
  assert.match(patched, /code:\s*1000/)
  assert.doesNotMatch(patched, /code:\s*1006/)
  assert.doesNotMatch(patched, /\binitRuntimeSocketService\(\);/)
})
