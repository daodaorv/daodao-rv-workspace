import path from 'node:path'

import {
  DEFAULT_HBUILDERX_CANDIDATES,
  DEFAULT_WECHAT_CLI_CANDIDATES,
  parseWechatCliHelpOutput,
  resolveWindowsToolPath
} from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'
import { patchGeneratedContentSource, patchGeneratedRuntimeSource } from '../miniprogram/scripts/patch-mp-weixin-runtime.mjs'
import { patchRuntimeSocketSource } from '../mobile-admin/scripts/patch-runtime-socket.mjs'

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function createItem({ id, title, status, missing = [], evidence = [], next = '' }) {
  return {
    id,
    title,
    status,
    missing,
    evidence,
    next
  }
}

function resolveStatus(missing, fallback = 'ready') {
  return missing.length > 0 ? 'blocked' : fallback
}

function normalizeApiBaseUrl(value) {
  const rawValue = normalizeString(value).replace(/\/+$/, '')
  if (!rawValue) {
    return {
      value: '',
      valid: false,
      reason: 'missing'
    }
  }

  let parsed
  try {
    parsed = new URL(rawValue)
  } catch {
    return {
      value: rawValue,
      valid: false,
      reason: 'invalid url'
    }
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return {
      value: rawValue,
      valid: false,
      reason: 'http/https'
    }
  }

  if (!parsed.pathname.endsWith('/api')) {
    return {
      value: rawValue,
      valid: false,
      reason: 'must end with /api'
    }
  }

  return {
    value: rawValue,
    valid: true,
    parsed,
    reason: ''
  }
}

function resolveReadyUrl(apiBaseUrl) {
  const normalized = normalizeApiBaseUrl(apiBaseUrl)
  if (!normalized.valid) {
    return ''
  }

  return `${normalized.parsed.origin}/ready`
}

function isLocalDeviceHost(apiBaseUrl) {
  const normalized = normalizeApiBaseUrl(apiBaseUrl)
  if (!normalized.valid) {
    return false
  }

  return ['127.0.0.1', 'localhost', '::1'].includes(normalized.parsed.hostname)
}

function resolveApiBases({ rootEnv, miniprogramEnv, mobileAdminEnv }) {
  return {
    miniprogram: normalizeString(
      miniprogramEnv.VITE_API_BASE_URL ||
      rootEnv.MINIPROGRAM_API_BASE_URL ||
      rootEnv.VITE_API_BASE_URL
    ),
    mobileAdmin: normalizeString(
      mobileAdminEnv.VITE_API_BASE_URL ||
      rootEnv.MOBILE_ADMIN_API_BASE_URL ||
      rootEnv.VITE_API_BASE_URL
    )
  }
}

function checkHbuilderx({ rootEnv, mobileAdminEnv, processEnv, existsSync, platform }) {
  if (platform !== 'win32') {
    return createItem({
      id: 'hbuilderx_desktop',
      title: 'HBuilderX 桌面工具',
      status: 'manual',
      missing: ['Windows HBuilderX 真机工具链环境'],
      evidence: [`当前平台 ${platform}`],
      next: '请在 Windows 环境配置 HBUILDERX_PATH 后执行 npm run toolchain:readiness'
    })
  }

  const configuredPath = normalizeString(
    processEnv.HBUILDERX_PATH ||
    mobileAdminEnv.HBUILDERX_PATH ||
    rootEnv.HBUILDERX_PATH
  )
  const resolved = resolveWindowsToolPath({
    configuredPath,
    candidates: DEFAULT_HBUILDERX_CANDIDATES,
    existsSync
  })
  const missing = resolved.path ? [] : ['HBUILDERX_PATH']

  return createItem({
    id: 'hbuilderx_desktop',
    title: 'HBuilderX 桌面工具',
    status: resolveStatus(missing),
    missing,
    evidence: [
      resolved.path ? `解析路径：${resolved.path}` : '未找到 HBuilderX.exe',
      `来源：${resolved.source}`
    ],
    next: '真机前需用 HBuilderX 重新运行小程序端和移动管理端，并在生成后执行产物补丁检查'
  })
}

async function checkWechatDevtools({
  rootEnv,
  mobileAdminEnv,
  processEnv,
  existsSync,
  readWechatCliHelp,
  platform
}) {
  if (platform !== 'win32') {
    return createItem({
      id: 'wechat_devtools_cli',
      title: '微信开发者工具 CLI',
      status: 'manual',
      missing: ['Windows 微信开发者工具 CLI 环境'],
      evidence: [`当前平台 ${platform}`],
      next: '请在 Windows 环境配置 WECHAT_DEVTOOLS_PATH 指向 cli.bat 后执行 npm run toolchain:readiness'
    })
  }

  const configuredPath = normalizeString(
    processEnv.WECHAT_DEVTOOLS_PATH ||
    mobileAdminEnv.WECHAT_DEVTOOLS_PATH ||
    rootEnv.WECHAT_DEVTOOLS_PATH
  )
  const resolved = resolveWindowsToolPath({
    configuredPath,
    candidates: DEFAULT_WECHAT_CLI_CANDIDATES,
    existsSync
  })
  const missing = []
  const evidence = [
    resolved.path ? `解析路径：${resolved.path}` : '未找到微信开发者工具 cli.bat',
    `来源：${resolved.source}`
  ]

  if (!resolved.path) {
    missing.push('WECHAT_DEVTOOLS_PATH')
  } else if (path.win32.basename(resolved.path).toLowerCase() !== 'cli.bat') {
    missing.push('WECHAT_DEVTOOLS_PATH(cli.bat)')
  } else if (typeof readWechatCliHelp === 'function') {
    try {
      const parsedHelp = parseWechatCliHelpOutput(await readWechatCliHelp(resolved.path))
      if (!parsedHelp.hasCommandsSection) {
        missing.push('cli.bat -h Commands')
      }
      if (!parsedHelp.hasOpenCommand) {
        missing.push('cli.bat open')
      }
      if (!parsedHelp.hasPreviewCommand) {
        missing.push('cli.bat preview')
      }
      if (!parsedHelp.hasUploadCommand) {
        missing.push('cli.bat upload')
      }
      evidence.push('已读取 cli.bat -h 并识别 open / preview / upload')
    } catch (error) {
      missing.push('cli.bat -h')
      evidence.push(`cli.bat -h 失败：${error.message || error}`)
    }
  } else if (resolved.path) {
    evidence.push('已找到 cli.bat；当前调用未执行 -h 深度探测')
  }

  return createItem({
    id: 'wechat_devtools_cli',
    title: '微信开发者工具 CLI',
    status: resolveStatus(missing),
    missing,
    evidence,
    next: '真机和预览前需确认微信开发者工具 CLI 可执行 open / preview / upload'
  })
}

function readSourceFile(filePath, readFileSync) {
  return readFileSync(filePath, 'utf8')
}

function checkPatchClean({ label, filePath, patchSource, existsSync, readFileSync }) {
  if (!existsSync(filePath)) {
    return {
      ok: false,
      missing: `${label}(missing)`,
      evidence: `${label}：未生成`
    }
  }

  const result = patchSource(readSourceFile(filePath, readFileSync))
  if (result.changed) {
    return {
      ok: false,
      missing: `${label}(需要重新执行补丁)`,
      evidence: `${label}：补丁未完全生效`
    }
  }

  return {
    ok: true,
    missing: '',
    evidence: `${label}：已清洁`
  }
}

function checkMiniprogramMpWeixin({ workspaceRoot, existsSync, readFileSync }) {
  const artifactRoot = path.join(workspaceRoot, 'miniprogram', 'unpackage', 'dist', 'dev', 'mp-weixin')
  const checks = [
    checkPatchClean({
      label: '小程序 common/vendor.js',
      filePath: path.join(artifactRoot, 'common', 'vendor.js'),
      patchSource: patchGeneratedRuntimeSource,
      existsSync,
      readFileSync
    }),
    checkPatchClean({
      label: '小程序 api/content.js',
      filePath: path.join(artifactRoot, 'api', 'content.js'),
      patchSource: patchGeneratedContentSource,
      existsSync,
      readFileSync
    })
  ]
  const missing = checks.map((check) => check.missing).filter(Boolean)

  return createItem({
    id: 'miniprogram_mp_weixin_artifact',
    title: '小程序 mp-weixin 生成产物补丁',
    status: resolveStatus(missing),
    missing,
    evidence: checks.map((check) => check.evidence),
    next: 'HBuilderX 重新生成小程序产物后执行 npm --prefix miniprogram run patch:mp-weixin，再运行 npm run toolchain:readiness'
  })
}

function checkMobileAdminMpWeixin({ workspaceRoot, existsSync, readFileSync }) {
  const artifactRoot = path.join(workspaceRoot, 'mobile-admin', 'unpackage', 'dist', 'dev', 'mp-weixin')
  const checks = [
    checkPatchClean({
      label: '移动管理端 common/vendor.js',
      filePath: path.join(artifactRoot, 'common', 'vendor.js'),
      patchSource: patchRuntimeSocketSource,
      existsSync,
      readFileSync
    }),
    checkPatchClean({
      label: '移动管理端 app.js',
      filePath: path.join(artifactRoot, 'app.js'),
      patchSource: patchRuntimeSocketSource,
      existsSync,
      readFileSync
    })
  ]
  const missing = checks.map((check) => check.missing).filter(Boolean)

  return createItem({
    id: 'mobile_admin_mp_weixin_artifact',
    title: '移动管理端 mp-weixin 生成产物补丁',
    status: resolveStatus(missing),
    missing,
    evidence: checks.map((check) => check.evidence),
    next: 'HBuilderX 重新生成移动管理端产物后执行 node mobile-admin/scripts/patch-runtime-socket.mjs，再运行 npm run toolchain:readiness'
  })
}

function checkApiBaseForDevice({ rootEnv, miniprogramEnv, mobileAdminEnv }) {
  const apiBases = resolveApiBases({ rootEnv, miniprogramEnv, mobileAdminEnv })
  const normalizedMiniprogram = normalizeApiBaseUrl(apiBases.miniprogram)
  const normalizedMobileAdmin = normalizeApiBaseUrl(apiBases.mobileAdmin)
  const missing = []
  const evidence = []
  const localTargets = []

  for (const [label, normalized] of [
    ['MINIPROGRAM_API_BASE_URL / miniprogram VITE_API_BASE_URL', normalizedMiniprogram],
    ['MOBILE_ADMIN_API_BASE_URL / mobile-admin VITE_API_BASE_URL', normalizedMobileAdmin]
  ]) {
    if (!normalized.valid) {
      missing.push(`${label}(${normalized.reason})`)
    } else {
      evidence.push(`${label}：${normalized.value}`)
      if (isLocalDeviceHost(normalized.value)) {
        localTargets.push(label)
      }
    }
  }

  return createItem({
    id: 'device_api_base',
    title: '端侧 API 基址与真机网络',
    status: resolveStatus(missing, localTargets.length > 0 ? 'manual' : 'ready'),
    missing,
    evidence: [
      ...evidence,
      ...(localTargets.length > 0 ? [`本机地址仅适合本地开发者工具：${localTargets.join('、')}`] : [])
    ],
    next: localTargets.length > 0
      ? '真机冒烟前需切换为同网段可访问地址或 HTTPS 预发域名，并保持路径以 /api 结尾'
      : '真机网络仍需在设备上确认可访问，不以脚本结果替代人工设备冒烟'
  })
}

async function checkBackendReady({ rootEnv, miniprogramEnv, mobileAdminEnv, fetchReady }) {
  const apiBases = resolveApiBases({ rootEnv, miniprogramEnv, mobileAdminEnv })
  const readyUrl = resolveReadyUrl(apiBases.miniprogram || apiBases.mobileAdmin)
  const missing = []
  const evidence = []

  if (!readyUrl) {
    missing.push('backend /ready URL')
  } else if (typeof fetchReady === 'function') {
    const result = await fetchReady(readyUrl)
    if (result?.ok) {
      evidence.push(`${readyUrl}：ready`)
    } else {
      missing.push('backend /ready')
      evidence.push(`${readyUrl}：${result?.detail || 'not ready'}`)
    }
  } else {
    return createItem({
      id: 'backend_ready_for_device',
      title: '后端 ready 状态',
      status: 'manual',
      missing: [],
      evidence: [readyUrl, '当前调用未探测 /ready'],
      next: '执行 npm run docker:up 后用 Invoke-RestMethod 或 npm run toolchain:readiness 确认后端 ready'
    })
  }

  return createItem({
    id: 'backend_ready_for_device',
    title: '后端 ready 状态',
    status: resolveStatus(missing),
    missing,
    evidence,
    next: '若未 ready，请先执行 npm run docker:up、docker compose ps，并检查 http://127.0.0.1:3001/ready'
  })
}

export async function buildNativeToolchainReadinessReport({
  workspaceRoot = process.cwd(),
  rootEnv = {},
  miniprogramEnv = {},
  mobileAdminEnv = {},
  processEnv = {},
  existsSync,
  readFileSync,
  readWechatCliHelp,
  fetchReady,
  platform = process.platform
} = {}) {
  if (typeof existsSync !== 'function') {
    throw new TypeError('existsSync must be a function')
  }
  if (typeof readFileSync !== 'function') {
    throw new TypeError('readFileSync must be a function')
  }

  const items = [
    checkHbuilderx({ rootEnv, mobileAdminEnv, processEnv, existsSync, platform }),
    await checkWechatDevtools({ rootEnv, mobileAdminEnv, processEnv, existsSync, readWechatCliHelp, platform }),
    checkMiniprogramMpWeixin({ workspaceRoot, existsSync, readFileSync }),
    checkMobileAdminMpWeixin({ workspaceRoot, existsSync, readFileSync }),
    checkApiBaseForDevice({ rootEnv, miniprogramEnv, mobileAdminEnv }),
    await checkBackendReady({ rootEnv, miniprogramEnv, mobileAdminEnv, fetchReady })
  ]

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      ready: items.filter((item) => item.status === 'ready').length,
      manual: items.filter((item) => item.status === 'manual').length,
      blocked: items.filter((item) => item.status === 'blocked').length,
      total: items.length
    },
    items
  }
}

export function summarizeNativeToolchainReadiness(report) {
  return `真机工具链 readiness：ready ${report.summary.ready}/${report.summary.total}，manual ${report.summary.manual}，blocked ${report.summary.blocked}`
}
