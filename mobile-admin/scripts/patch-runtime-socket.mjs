import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const DEFAULT_VENDOR_PATH = path.join(projectRoot, 'unpackage', 'dist', 'dev', 'mp-weixin', 'common', 'vendor.js')
const DEFAULT_APP_PATH = path.join(projectRoot, 'unpackage', 'dist', 'dev', 'mp-weixin', 'app.js')

const invalidCloseCodePattern = /socket\.close\(\{\s*code:\s*1006,\s*reason:\s*(["'])connect timeout\1\s*\}\);/m
const propsOptionsDestructurePattern = /const (\[[^\]]+\]) = instance\.propsOptions;/g
const propsOptionsForInPattern = /for \(const key in instance\.propsOptions\[0\]\) \{/g
const propsOptionsIndexPattern = /const ([A-Za-z_$][\w$]*) = instance\.propsOptions\[0\];/g
const normalizePropsOptionsReturnDestructurePattern = /const (\[[^\]]+\]) = (normalizePropsOptions\([^;]+\));/g
const consoleForwardingArgsPattern = /const \[type, filename, \.\.\.rest\] = args;/g
const consoleForwardingMessagePattern = /formatMessage\(type, \[\.\.\.rest, filename\]\)/g
const consoleFormatArgsPattern = /return args\.map\(\(arg\) => formatArg\(arg\)\);/g
const appLifecycleLogPattern = /\s+common_vendor\.index\.__f__\("log", "at App\.vue:(?:4|7)", "Daodao RV mobile-admin (?:launched|visible)"\);/g
const runtimeSocketStartupPattern = /\binitRuntimeSocketService\(\);/g
const exportSfcPropsPattern = /for \(const \[key, val\] of props\) \{/g

export function patchRuntimeSocketSource(source) {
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
      consoleForwardingArgsPattern,
      'const [type, filename, ...rest] = (Array.isArray(args) ? args : EMPTY_ARR);'
    )
    .replace(
      consoleForwardingMessagePattern,
      'formatMessage(type || "log", [...rest, filename])'
    )
    .replace(
      consoleFormatArgsPattern,
      'return (Array.isArray(args) ? args : EMPTY_ARR).map((arg) => formatArg(arg));'
    )
    .replace(appLifecycleLogPattern, '')
    .replace(runtimeSocketStartupPattern, '// mobile-admin: HBuilderX runtime log socket disabled')
    .replace(
      exportSfcPropsPattern,
      'for (const [key, val] of (Array.isArray(props) ? props.filter(Array.isArray) : EMPTY_ARR)) {'
    )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchRuntimeSocketFile(filePath = DEFAULT_VENDOR_PATH) {
  if (!fs.existsSync(filePath)) {
    return {
      patched: false,
      reason: 'missing'
    }
  }

  const source = fs.readFileSync(filePath, 'utf8')
  const result = patchRuntimeSocketSource(source)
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

export function patchRuntimeSocketFiles(filePaths = [DEFAULT_VENDOR_PATH, DEFAULT_APP_PATH]) {
  return filePaths.map((filePath) => ({
    filePath,
    ...patchRuntimeSocketFile(filePath)
  }))
}

function runCli() {
  const results = process.argv[2]
    ? [patchRuntimeSocketFile(path.resolve(process.cwd(), process.argv[2]))].map((result, index) => ({
      filePath: path.resolve(process.cwd(), process.argv[2 + index]),
      ...result
    }))
    : patchRuntimeSocketFiles()

  for (const result of results) {
    if (result.reason === 'missing') {
      console.log(`[mobile-admin] mp runtime patch skipped: ${result.filePath} not found`)
      continue
    }

    if (result.patched) {
      console.log(`[mobile-admin] mp runtime patch applied: ${result.filePath}`)
    } else {
      console.log(`[mobile-admin] mp runtime patch already clean: ${result.filePath}`)
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli()
}
