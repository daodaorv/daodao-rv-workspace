import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  patchGeneratedContentSource,
  patchGeneratedRuntimeSource,
  patchMpWeixinRuntimeFile
} from '../../scripts/patch-mp-weixin-runtime.mjs'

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
const ERROR_CHAR = "error";
`

  const result = patchGeneratedRuntimeSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /code:\s*1000/)
  assert.doesNotMatch(result.source, /code:\s*1006/)
  assert.doesNotMatch(result.source, /\binitRuntimeSocketService\(\);/)
  assert.doesNotMatch(result.source, /const port = "8090"/)
  assert.doesNotMatch(result.source, /initRuntimeSocket\(hosts, port, id\)/)
  assert.match(result.source, /function initRuntimeSocketService\(\) \{\s*return Promise\.resolve\(false\);\s*\}/)
  assert.match(result.source, /HBuilderX runtime log socket disabled/)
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
