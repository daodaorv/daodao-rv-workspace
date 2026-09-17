import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  patchRuntimeSocketFile,
  patchRuntimeSocketSource
} from '../../scripts/patch-runtime-socket.mjs'

test('patchRuntimeSocketSource replaces the invalid WeChat close code 1006', () => {
  const source = `
function tryConnectSocket(host, port, id) {
  const timer = setTimeout(() => {
    socket.close({
      code: 1006,
      reason: "connect timeout"
    });
  }, SOCKET_TIMEOUT);
}
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /code:\s*1000/)
  assert.doesNotMatch(result.source, /code:\s*1006/)
})

test('patchRuntimeSocketSource guards generated Vue propsOptions destructuring against null', () => {
  const source = `
function updateProps(instance) {
  const [propsOptions] = instance.propsOptions;
  for (const key in instance.propsOptions[0]) {
    console.log(key);
  }
}
function setFullProps(instance) {
  const [options] = instance.propsOptions;
  const [options2, needCastKeys] = instance.propsOptions;
  const options3 = instance.propsOptions[0];
}
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /const \[propsOptions\] = instance\.propsOptions \|\| EMPTY_ARR;/)
  assert.match(result.source, /for \(const key in \(instance\.propsOptions && instance\.propsOptions\[0\] \|\| EMPTY_OBJ\)\)/)
  assert.match(result.source, /const \[options\] = instance\.propsOptions \|\| EMPTY_ARR;/)
  assert.match(result.source, /const \[options2, needCastKeys\] = instance\.propsOptions \|\| EMPTY_ARR;/)
  assert.match(result.source, /const options3 = instance\.propsOptions && instance\.propsOptions\[0\];/)
})

test('patchRuntimeSocketSource guards generated recursive props option destructuring against null returns', () => {
  const source = `
function normalizePropsOptions(comp, appContext, asMixin = false) {
  const extendProps = (raw2) => {
    const [props, keys] = normalizePropsOptions(raw2, appContext, true);
    extend(normalized, props);
    if (keys)
      needCastKeys.push(...keys);
  };
}
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.match(
    result.source,
    /const \[props, keys\] = normalizePropsOptions\(raw2, appContext, true\) \|\| EMPTY_ARR;/
  )
})

test('patchRuntimeSocketSource guards generated console forwarding during socket startup', () => {
  const source = `
function rewriteConsole() {
  index.__f__ = function(...args) {
    const [type, filename, ...rest] = args;
    oldLog(type, "", ...rest);
    sendConsoleMessages([formatMessage(type, [...rest, filename])]);
  };
}
function formatArgs(args) {
  return args.map((arg) => formatArg(arg));
}
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /const \[type, filename, \.\.\.rest\] = \(Array\.isArray\(args\) \? args : EMPTY_ARR\);/)
  assert.match(result.source, /formatMessage\(type \|\| "log", \[\.\.\.rest, filename\]\)/)
  assert.match(result.source, /return \(Array\.isArray\(args\) \? args : EMPTY_ARR\)\.map\(\(arg\) => formatArg\(arg\)\);/)
})

test('patchRuntimeSocketSource removes stale generated App lifecycle log forwarding', () => {
  const source = `
const _sfc_main = {
  onLaunch() {
    common_vendor.index.__f__("log", "at App.vue:4", "Daodao RV mobile-admin launched");
  },
  onShow() {
    common_vendor.index.__f__("log", "at App.vue:7", "Daodao RV mobile-admin visible");
  }
};
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.doesNotMatch(result.source, /Daodao RV mobile-admin launched/)
  assert.doesNotMatch(result.source, /Daodao RV mobile-admin visible/)
  assert.match(result.source, /onLaunch\(\) \{\s*\}/)
  assert.match(result.source, /onShow\(\) \{\s*\}/)
})

test('patchRuntimeSocketSource disables optional HBuilderX runtime log socket startup', () => {
  const source = `
function initRuntimeSocketService() {
  return Promise.resolve().then(() => initRuntimeSocket(hosts, port, id));
}
initRuntimeSocketService();
const _export_sfc = (sfc, props) => {
  const target = sfc.__vccOpts || sfc;
  return target;
};
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.doesNotMatch(result.source, /initRuntimeSocketService\(\);/)
  assert.match(result.source, /\/\/ mobile-admin: HBuilderX runtime log socket disabled/)
})

test('patchRuntimeSocketSource guards generated _export_sfc props against null entries', () => {
  const source = `
const _export_sfc = (sfc, props) => {
  const target = sfc.__vccOpts || sfc;
  for (const [key, val] of props) {
    target[key] = val;
  }
  return target;
};
`

  const result = patchRuntimeSocketSource(source)

  assert.equal(result.changed, true)
  assert.match(result.source, /for \(const \[key, val\] of \(Array\.isArray\(props\) \? props\.filter\(Array\.isArray\) : EMPTY_ARR\)\)/)
})

test('patchRuntimeSocketFile patches generated vendor.js in place', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-admin-runtime-socket-'))
  const vendorPath = path.join(tempDir, 'vendor.js')
  fs.writeFileSync(
    vendorPath,
    'setTimeout(() => { socket.close({ code: 1006, reason: "connect timeout" }); }, SOCKET_TIMEOUT);',
    'utf8'
  )

  const result = patchRuntimeSocketFile(vendorPath)
  const patched = fs.readFileSync(vendorPath, 'utf8')

  assert.deepEqual(result, {
    patched: true,
    reason: 'patched'
  })
  assert.match(patched, /code:\s*1000/)
  assert.doesNotMatch(patched, /code:\s*1006/)
})

test('mobile admin keeps the HBuilderX runtime watcher wired into package scripts', () => {
  const projectRoot = path.resolve(import.meta.dirname, '../..')
  const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'))
  const watcherSource = fs.readFileSync(path.join(projectRoot, 'scripts', 'watch-mp-weixin-runtime.mjs'), 'utf8')

  assert.equal(packageJson.scripts['patch:mp-weixin'], 'node scripts/patch-runtime-socket.mjs')
  assert.equal(packageJson.scripts['watch:mp-weixin-patch'], 'node scripts/watch-mp-weixin-runtime.mjs')
  assert.match(watcherSource, /fs\.watch\(outputRoot, \{ recursive: true \}, schedulePatch\)/)
  assert.match(watcherSource, /patchRuntimeSocketFiles/)
})

test('uview sync preserves explicit HarmonyOS platform handling', () => {
  const projectRoot = path.resolve(import.meta.dirname, '../..')
  const syncSource = fs.readFileSync(path.join(projectRoot, 'scripts', 'sync-uview-plus.mjs'), 'utf8')

  assert.match(syncSource, /platformName === 'harmony'/)
  assert.match(syncSource, /platformName === 'harmonyos'/)
  assert.match(syncSource, /platformName === 'ohos'/)
  assert.match(syncSource, /const isWeexHarmony =/)
  assert.match(syncSource, /isWeexAndroidLike/)
})
