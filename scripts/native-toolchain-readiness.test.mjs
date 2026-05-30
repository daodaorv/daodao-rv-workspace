import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildNativeToolchainReadinessReport,
  summarizeNativeToolchainReadiness
} from './native-toolchain-readiness.lib.mjs'

const hbuilderxPath = 'D:\\Program Files (x86)\\HBuilderX\\HBuilderX.exe'
const wechatCliPath = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const cleanMiniprogramVendorSource = `function initRuntimeSocketService() {
  return Promise.resolve(false);
}
// miniprogram: HBuilderX runtime log socket disabled
`
const cleanMiniprogramContentSource = `const PAGE_DECORATION_IMAGE_FALLBACKS = {};
async function getOptionalContentPage() {}
`
const cleanMobileVendorSource = `const EMPTY_ARR = [];
// mobile-admin: HBuilderX runtime log socket disabled
`
const cleanMobileAppSource = 'App({});\n'
const validWechatCliHelp = `
Commands:
  index.js open
  index.js preview
  index.js upload
`

function normalizePath(value) {
  return value.replaceAll('/', '\\')
}

function createBaseOptions(overrides = {}) {
  return {
    workspaceRoot: 'E:\\daodaorv',
    rootEnv: {
      HBUILDERX_PATH: hbuilderxPath,
      WECHAT_DEVTOOLS_PATH: wechatCliPath
    },
    miniprogramEnv: {
      VITE_API_BASE_URL: 'https://api.daodao.example/api'
    },
    mobileAdminEnv: {
      VITE_API_BASE_URL: 'https://api.daodao.example/api'
    },
    processEnv: {},
    platform: 'win32',
    existsSync: (target) => {
      const normalized = normalizePath(target)
      return normalized === hbuilderxPath ||
        normalized === wechatCliPath ||
        normalized.includes('\\miniprogram\\unpackage\\dist\\dev\\mp-weixin\\common\\vendor.js') ||
        normalized.includes('\\miniprogram\\unpackage\\dist\\dev\\mp-weixin\\api\\content.js') ||
        normalized.includes('\\mobile-admin\\unpackage\\dist\\dev\\mp-weixin\\common\\vendor.js') ||
        normalized.includes('\\mobile-admin\\unpackage\\dist\\dev\\mp-weixin\\app.js')
    },
    readFileSync: (target) => {
      const normalized = normalizePath(target)
      if (normalized.includes('\\miniprogram\\') && normalized.endsWith('\\common\\vendor.js')) {
        return cleanMiniprogramVendorSource
      }
      if (normalized.includes('\\miniprogram\\') && normalized.endsWith('\\api\\content.js')) {
        return cleanMiniprogramContentSource
      }
      if (normalized.includes('\\mobile-admin\\') && normalized.endsWith('\\common\\vendor.js')) {
        return cleanMobileVendorSource
      }
      if (normalized.includes('\\mobile-admin\\') && normalized.endsWith('\\app.js')) {
        return cleanMobileAppSource
      }
      throw new Error(`unexpected read ${target}`)
    },
    readWechatCliHelp: () => validWechatCliHelp,
    fetchReady: async () => ({ ok: true, detail: 'HTTP 200' }),
    ...overrides
  }
}

test('native toolchain readiness accepts complete local prerequisites', async () => {
  const report = await buildNativeToolchainReadinessReport(createBaseOptions())

  assert.deepEqual(report.summary, {
    ready: 6,
    manual: 0,
    blocked: 0,
    total: 6
  })
  assert.match(summarizeNativeToolchainReadiness(report), /ready 6\/6/)
})

test('native toolchain readiness blocks dirty generated runtime artifacts', async () => {
  const report = await buildNativeToolchainReadinessReport(createBaseOptions({
    readFileSync: (target) => {
      const normalized = normalizePath(target)
      if (normalized.includes('\\miniprogram\\') && normalized.endsWith('\\common\\vendor.js')) {
        return `function initRuntimeSocketService() {
  socket.close({ code: 1006, reason: "connect timeout" });
}
initRuntimeSocketService();
const ERROR_CHAR = "";`
      }
      if (normalized.includes('\\miniprogram\\') && normalized.endsWith('\\api\\content.js')) {
        return `const utils_request = require("../utils/request.js");
function toBannerItem(block) {
  const image = trimString(block.config.image);
}
const page = await getContentPage("hosting");`
      }
      if (normalized.includes('\\mobile-admin\\') && normalized.endsWith('\\common\\vendor.js')) {
        return `socket.close({ code: 1006, reason: "connect timeout" });
initRuntimeSocketService();
const [props] = instance.propsOptions;`
      }
      if (normalized.includes('\\mobile-admin\\') && normalized.endsWith('\\app.js')) {
        return `
  common_vendor.index.__f__("log", "at App.vue:4", "Daodao RV mobile-admin launched");`
      }
      throw new Error(`unexpected read ${target}`)
    }
  }))

  assert.equal(report.summary.blocked, 2)
  assert.equal(report.items.find((item) => item.id === 'miniprogram_mp_weixin_artifact').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'mobile_admin_mp_weixin_artifact').status, 'blocked')
})

test('native toolchain readiness separates local API manual work from backend readiness blocking', async () => {
  const report = await buildNativeToolchainReadinessReport(createBaseOptions({
    miniprogramEnv: {
      VITE_API_BASE_URL: 'http://127.0.0.1:3001/api'
    },
    mobileAdminEnv: {
      VITE_API_BASE_URL: 'http://localhost:3001/api'
    },
    fetchReady: async () => ({ ok: false, detail: 'ECONNREFUSED' })
  }))

  assert.equal(report.items.find((item) => item.id === 'device_api_base').status, 'manual')
  assert.equal(report.items.find((item) => item.id === 'backend_ready_for_device').status, 'blocked')
  assert.match(
    report.items.find((item) => item.id === 'device_api_base').evidence.join(' '),
    /本机地址/
  )
})

test('native toolchain readiness rejects a GUI exe configured as WeChat CLI', async () => {
  const guiPath = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe'
  const report = await buildNativeToolchainReadinessReport(createBaseOptions({
    rootEnv: {
      HBUILDERX_PATH: hbuilderxPath,
      WECHAT_DEVTOOLS_PATH: guiPath
    },
    existsSync: (target) => {
      const normalized = normalizePath(target)
      return normalized === hbuilderxPath ||
        normalized === guiPath ||
        normalized.includes('\\miniprogram\\unpackage\\dist\\dev\\mp-weixin\\common\\vendor.js') ||
        normalized.includes('\\miniprogram\\unpackage\\dist\\dev\\mp-weixin\\api\\content.js') ||
        normalized.includes('\\mobile-admin\\unpackage\\dist\\dev\\mp-weixin\\common\\vendor.js') ||
        normalized.includes('\\mobile-admin\\unpackage\\dist\\dev\\mp-weixin\\app.js')
    }
  }))

  const wechatItem = report.items.find((item) => item.id === 'wechat_devtools_cli')

  assert.equal(wechatItem.status, 'blocked')
  assert.match(wechatItem.missing.join(','), /cli\.bat/)
})
