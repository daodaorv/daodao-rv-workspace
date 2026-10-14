import path from 'node:path'

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function windowsProgramRoots(env) {
  return unique([env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432])
}

export function getDefaultHBuilderXCandidates(env = process.env) {
  return unique(
    windowsProgramRoots(env).flatMap((programRoot) => [
      path.join(programRoot, 'HBuilderX', 'HBuilderX.exe'),
      path.join(programRoot, 'HBuilderX', 'cli.exe')
    ])
  )
}

export function getDefaultWechatCliCandidates(env = process.env) {
  return unique(
    windowsProgramRoots(env).flatMap((programRoot) => [
      path.join(programRoot, 'Tencent', '微信web开发者工具', 'cli.bat'),
      path.join(programRoot, 'WeChat DevTools', 'cli.bat')
    ])
  )
}

function normalizeWindowsPath(value) {
  if (typeof value !== 'string') {
    return ''
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return ''
  }

  return trimmed.replaceAll('/', '\\')
}

export function resolveWindowsToolPath({
  configuredPath = '',
  candidates = [],
  existsSync
}) {
  if (typeof existsSync !== 'function') {
    throw new TypeError('existsSync must be a function')
  }

  const normalizedConfiguredPath = normalizeWindowsPath(configuredPath)
  if (normalizedConfiguredPath && existsSync(normalizedConfiguredPath)) {
    return {
      path: normalizedConfiguredPath,
      source: 'configured',
      configuredPath: normalizedConfiguredPath
    }
  }

  for (const candidate of candidates) {
    const normalizedCandidate = normalizeWindowsPath(candidate)
    if (!normalizedCandidate) {
      continue
    }

    if (existsSync(normalizedCandidate)) {
      return {
        path: normalizedCandidate,
        source: 'candidate',
        configuredPath: normalizedConfiguredPath
      }
    }
  }

  return {
    path: '',
    source: 'missing',
    configuredPath: normalizedConfiguredPath
  }
}

export function parseWechatCliHelpOutput(output = '') {
  const source = typeof output === 'string' ? output : ''

  return {
    hasCommandsSection: /^\s*Commands:\s*$/im.test(source),
    hasOpenCommand: /^\s+\S+\s+open(?:\s|$)/im.test(source),
    hasPreviewCommand: /^\s+\S+\s+preview(?:\s|$)/im.test(source),
    hasUploadCommand: /^\s+\S+\s+upload(?:\s|$)/im.test(source)
  }
}

export function createToolchainFailureMessage({
  hbuilderxPath = '',
  wechatCliPath = '',
  cause
}) {
  const normalizedHbuilderxPath = normalizeWindowsPath(hbuilderxPath)
  const normalizedWechatCliPath = normalizeWindowsPath(wechatCliPath)
  const wechatCliBaseName = path.win32.basename(normalizedWechatCliPath).toLowerCase()
  const lines = [
    'mobile-admin toolchain smoke 失败。',
    `HBuilderX 解析结果: ${normalizedHbuilderxPath || '未找到'}`,
    `微信开发者工具 CLI 解析结果: ${normalizedWechatCliPath || '未找到'}`,
    '请优先检查根目录和 mobile-admin 目录下的 .env / .env.example 中的 HBUILDERX_PATH、WECHAT_DEVTOOLS_PATH。'
  ]

  if (normalizedWechatCliPath && wechatCliBaseName !== 'cli.bat') {
    lines.push('WECHAT_DEVTOOLS_PATH 必须指向微信开发者工具安装目录里的 cli.bat，不要配置成 GUI 的 exe。')
  }

  if (cause) {
    lines.push(`底层错误: ${cause.message || cause}`)
  }

  return lines.join('\n')
}
