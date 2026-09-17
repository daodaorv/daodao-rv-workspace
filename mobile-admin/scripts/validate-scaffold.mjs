import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import {
  findForbiddenPageCredentialExposures,
  findUnregisteredVuePages,
  listVueFiles,
  normalizeVuePageRoute
} from './scaffold-page-registration.mjs'

const cwd = process.cwd()
const workspaceRoot = path.resolve(cwd, '..')
const mode = process.argv[2] ?? 'check'
const requiredPages = [
  'pages/login/index',
  'pages/workbench/index',
  'pages/tasks/index',
  'pages/hosting/index',
  'pages/mine/index'
]
const requiredPaths = [
  'package.json',
  '.env.example',
  'App.vue',
  'main.js',
  'manifest.json',
  'pages.json',
  'uni.scss',
  ...requiredPages.map((pagePath) => `${pagePath}.vue`.replaceAll('/', path.sep))
]

const missing = requiredPaths.filter((relativePath) => !fs.existsSync(path.join(cwd, relativePath)))

if (missing.length > 0) {
  console.error(`[mobile-admin] scaffold check failed during ${mode}`)
  for (const relativePath of missing) {
    console.error(`- missing ${relativePath}`)
  }
  process.exit(1)
}

const appVueSource = fs.readFileSync(path.join(cwd, 'App.vue'), 'utf8')
const uniScssSource = fs.readFileSync(path.join(cwd, 'uni.scss'), 'utf8')
const importsUViewGlobalStyles = /@import\s+['"]uview-plus\/index\.scss['"]/.test(appVueSource)
const importsUViewThemeVariables = /@import\s+['"]uview-plus\/theme\.scss['"]/.test(uniScssSource)

if (importsUViewGlobalStyles && !importsUViewThemeVariables) {
  console.error('[mobile-admin] uni.scss must import uview-plus/theme.scss before App.vue imports uview-plus/index.scss')
  console.error('- uview-plus/index.scss uses $u-* theme variables such as $u-border-color during Sass compilation')
  console.error('- add @import \'uview-plus/theme.scss\'; to uni.scss so HBuilderX injects those variables globally')
  process.exit(1)
}

const pagesJson = JSON.parse(fs.readFileSync(path.join(cwd, 'pages.json'), 'utf8'))
const manifestJson = JSON.parse(fs.readFileSync(path.join(cwd, 'manifest.json'), 'utf8'))
const pagePaths = new Set((pagesJson.pages ?? []).map((page) => page.path))
const tabPaths = new Set((pagesJson.tabBar?.list ?? []).map((item) => item.pagePath))
const routeGaps = requiredPages.filter((pagePath) => !pagePaths.has(pagePath))
const requiredTabs = requiredPages.filter((pagePath) => pagePath !== 'pages/login/index')
const tabGaps = requiredTabs.filter((pagePath) => !tabPaths.has(pagePath))
const tabIconGaps = (pagesJson.tabBar?.list ?? []).flatMap((item) => {
  const gaps = []
  for (const key of ['iconPath', 'selectedIconPath']) {
    const iconPath = typeof item[key] === 'string' ? item[key].trim() : ''
    if (!iconPath) {
      gaps.push(`${item.pagePath ?? '(unknown tab)'}.${key}`)
      continue
    }

    const relativeIconPath = iconPath.replace(/^\/+/, '').replaceAll('/', path.sep)
    if (!fs.existsSync(path.join(cwd, relativeIconPath))) {
      gaps.push(`${item.pagePath}.${key}: ${iconPath}`)
    }
  }
  return gaps
})
const vueFiles = listVueFiles(cwd)
const unregisteredVuePages = findUnregisteredVuePages({
  vueFiles,
  registeredPagePaths: [...pagePaths]
})
const forbiddenPageCredentialExposures = findForbiddenPageCredentialExposures({
  pageSources: vueFiles
    .filter((relativePath) => normalizeVuePageRoute(relativePath))
    .map((relativePath) => ({
      relativePath,
      source: fs.readFileSync(path.join(cwd, relativePath), 'utf8')
    }))
})

if (routeGaps.length > 0) {
  console.error(`[mobile-admin] pages.json missing page registrations during ${mode}`)
  routeGaps.forEach((routePath) => console.error(`- missing page ${routePath}`))
  process.exit(1)
}

if (tabGaps.length > 0) {
  console.error(`[mobile-admin] pages.json missing tabBar registrations during ${mode}`)
  tabGaps.forEach((routePath) => console.error(`- missing tab ${routePath}`))
  process.exit(1)
}

if (tabIconGaps.length > 0) {
  console.error(`[mobile-admin] pages.json has invalid tabBar icons during ${mode}`)
  tabIconGaps.forEach((iconGap) => console.error(`- missing tab icon ${iconGap}`))
  process.exit(1)
}

if (unregisteredVuePages.length > 0) {
  console.error(`[mobile-admin] pages.json has unregistered page files during ${mode}`)
  unregisteredVuePages.forEach((routePath) => console.error(`- unregistered page ${routePath}`))
  process.exit(1)
}

if (forbiddenPageCredentialExposures.length > 0) {
  console.error(`[mobile-admin] page source exposes development credentials during ${mode}`)
  forbiddenPageCredentialExposures.forEach((item) => console.error(`- ${item.relativePath}: ${item.reason}`))
  process.exit(1)
}

if (!manifestJson['mp-weixin']) {
  console.error('[mobile-admin] manifest.json missing mp-weixin configuration')
  process.exit(1)
}

if (!('appid' in manifestJson['mp-weixin'])) {
  console.error('[mobile-admin] manifest.json mp-weixin.appid missing')
  process.exit(1)
}

const mpWeixinAppId = String(manifestJson['mp-weixin'].appid ?? '').trim()
if (!mpWeixinAppId && ['dev', 'build'].includes(mode)) {
  console.warn('[mobile-admin] manifest.json mp-weixin.appid is blank')
  console.warn('- HBuilderX will generate WeChat DevTools project.config.json with touristappid')
  console.warn('- touristappid can trigger WeChat DevTools internal webapi_getwxaasyncsecinfo timeout/fail logs')
  console.warn('- fill the real WeChat Mini Program AppID in manifest.json -> mp-weixin.appid before device preview, upload, or release')
}

const mpWeixinLibVersion = String(manifestJson['mp-weixin'].libVersion ?? '').trim()
if (!mpWeixinLibVersion && ['dev', 'build'].includes(mode)) {
  console.warn('[mobile-admin] manifest.json mp-weixin.libVersion is blank')
  console.warn('- WeChat DevTools will use the latest base library by default')
  console.warn('- keep libVersion pinned when diagnosing WAServiceMainContext.js internal SDK errors')
}

const require = createRequire(import.meta.url)
const compilerSfcPath = path.join(
  workspaceRoot,
  'admin-console',
  'node_modules',
  '@vue',
  'compiler-sfc',
  'dist',
  'compiler-sfc.cjs.js'
)

if (!fs.existsSync(compilerSfcPath)) {
  console.error(`[mobile-admin] vue compiler missing at ${compilerSfcPath}`)
  process.exit(1)
}

const { compileScript, compileTemplate, parse } = require(compilerSfcPath)
const registeredVuePages = (pagesJson.pages ?? []).map((page) => `${page.path}.vue`.replaceAll('/', path.sep))

for (const relativePath of registeredVuePages) {
  const absolutePath = path.join(cwd, relativePath)
  const source = fs.readFileSync(absolutePath, 'utf8')
  const { descriptor, errors } = parse(source, {
    filename: relativePath
  })

  if (errors.length > 0) {
    console.error(`[mobile-admin] failed to parse ${relativePath} during ${mode}`)
    errors.forEach((error) => console.error(`- ${error.message || error}`))
    process.exit(1)
  }

  try {
    if (descriptor.script || descriptor.scriptSetup) {
      compileScript(descriptor, {
        id: relativePath
      })
    }

    if (descriptor.template) {
      const templateResult = compileTemplate({
        id: relativePath,
        filename: relativePath,
        source: descriptor.template.content
      })

      if (templateResult.errors.length > 0) {
        console.error(`[mobile-admin] failed to compile template ${relativePath} during ${mode}`)
        templateResult.errors.forEach((error) => console.error(`- ${error.message || error}`))
        process.exit(1)
      }
    }
  } catch (error) {
    console.error(`[mobile-admin] failed to compile ${relativePath} during ${mode}`)
    console.error(`- ${error instanceof Error ? error.message : error}`)
    process.exit(1)
  }
}

console.log(`[mobile-admin] scaffold check passed for ${mode}`)
