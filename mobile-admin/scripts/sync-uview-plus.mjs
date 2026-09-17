import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const root = path.resolve(__dirname, '..')
const source = path.join(root, 'node_modules', 'uview-plus')
const targetRoot = path.join(root, 'uni_modules')
const target = path.join(targetRoot, 'uview-plus')

if (!fs.existsSync(source)) {
  console.warn('[sync-uview-plus] dependency uview-plus was not found in node_modules, skip syncing.')
  process.exit(0)
}

const ensureDir = dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

const copyRecursive = (src, dest) => {
  const stats = fs.statSync(src)
  if (stats.isDirectory()) {
    ensureDir(dest)
    for (const entry of fs.readdirSync(src)) {
      if (entry === 'node_modules' || entry === '.git' || entry === 'demo') continue
      copyRecursive(path.join(src, entry), path.join(dest, entry))
    }
    return
  }

  fs.copyFileSync(src, dest)
}

const patchHarmonyCompatibility = () => {
  const stickyPath = path.join(target, 'components', 'u-sticky', 'u-sticky.vue')
  const bridgePath = path.join(target, 'libs', 'util', 'gcanvas', 'bridge', 'bridge-weex.js')

  let stickySource = fs.readFileSync(stickyPath, 'utf8')
  if (!stickySource.includes("platformName === 'harmonyos'")) {
    const androidStickyBlock = "\t\t\t\tif (os() === 'android' && Number(getDeviceInfo().system) > 8) {\n\t\t\t\t\tthis.cssSticky = true\n\t\t\t\t}"
    const harmonyStickyBlock = `${androidStickyBlock}\n\n\t\t\t\t// 鸿蒙系统现代 WebView 支持 css sticky；显式识别平台以避免错误降级\n\t\t\t\tconst platformName = os()\n\t\t\t\tif (\n\t\t\t\t\tplatformName === 'harmony' ||\n\t\t\t\t\tplatformName === 'harmonyos' ||\n\t\t\t\t\tplatformName === 'ohos'\n\t\t\t\t) {\n\t\t\t\t\tthis.cssSticky = true\n\t\t\t\t}`
    if (!stickySource.includes(androidStickyBlock)) {
      throw new Error('u-sticky HarmonyOS patch anchor was not found')
    }
    stickySource = stickySource.replace(androidStickyBlock, harmonyStickyBlock)
    fs.writeFileSync(stickyPath, stickySource)
  }

  let bridgeSource = fs.readFileSync(bridgePath, 'utf8')
  if (!bridgeSource.includes('const isWeexHarmony =')) {
    const legacyPlatformDetection = "const isWeex = typeof WXEnvironment !== 'undefined';\nconst isWeexIOS = isWeex && /ios/i.test(WXEnvironment.platform);\nconst isWeexAndroid = isWeex && !isWeexIOS;"
    const harmonyPlatformDetection = "const isWeex = typeof WXEnvironment !== 'undefined';\nconst weexPlatform = isWeex ? String(WXEnvironment.platform || '').toLowerCase() : '';\nconst isWeexIOS = isWeex && weexPlatform.indexOf('ios') !== -1;\n// 显式识别鸿蒙，避免仅按非 iOS 错误归入 Android\nconst isWeexHarmony = isWeex && (weexPlatform.indexOf('harmony') !== -1 || weexPlatform.indexOf('ohos') !== -1);\nconst isWeexAndroid = isWeex && !isWeexIOS && !isWeexHarmony;\n// 鸿蒙 weex 与 Android 共用非 iOS native bridge 路径\nconst isWeexAndroidLike = isWeexAndroid || isWeexHarmony;"
    if (!bridgeSource.includes(legacyPlatformDetection)) {
      throw new Error('gcanvas bridge HarmonyOS patch anchor was not found')
    }
    bridgeSource = bridgeSource.replace(legacyPlatformDetection, harmonyPlatformDetection)
    bridgeSource = bridgeSource.replaceAll('} else if (isWeexAndroid) {', '} else if (isWeexAndroidLike) {')
    fs.writeFileSync(bridgePath, bridgeSource)
  }
}

try {
  ensureDir(targetRoot)
  fs.rmSync(target, { recursive: true, force: true })
  copyRecursive(source, target)
  patchHarmonyCompatibility()
  console.log('[sync-uview-plus] copied uview-plus into uni_modules for HBuilderX resolution.')
} catch (error) {
  console.error('[sync-uview-plus] failed to sync uview-plus:', error)
  process.exit(1)
}
