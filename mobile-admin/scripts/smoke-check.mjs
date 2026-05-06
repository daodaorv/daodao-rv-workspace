import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const pagesJsonPath = path.join(root, 'pages.json')
const manifestPath = path.join(root, 'manifest.json')

const pagesJson = JSON.parse(fs.readFileSync(pagesJsonPath, 'utf8'))
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const requiredPages = [
  'pages/login/index',
  'pages/workbench/index',
  'pages/tasks/index',
  'pages/hosting/index',
  'pages/mine/index'
]
const forbiddenPages = [
  'pages/index/index',
  'pages/login/login'
]
const requiredTabs = requiredPages.filter((pagePath) => pagePath !== 'pages/login/index')
const pagePaths = new Set((pagesJson.pages ?? []).map((page) => page.path))
const tabPaths = new Set((pagesJson.tabBar?.list ?? []).map((item) => item.pagePath))

if (!Array.isArray(pagesJson.pages) || pagesJson.pages.length < requiredPages.length) {
  throw new Error('pages.json must define the baseline mobile-admin pages')
}

if (!manifest['mp-weixin']) {
  throw new Error('manifest.json missing mp-weixin configuration')
}

for (const forbiddenPage of forbiddenPages) {
  if (pagePaths.has(forbiddenPage)) {
    throw new Error(`pages.json should not register legacy page ${forbiddenPage}`)
  }
}

for (const requiredPage of requiredPages) {
  if (!pagePaths.has(requiredPage)) {
    throw new Error(`pages.json missing route ${requiredPage}`)
  }
}

for (const requiredTab of requiredTabs) {
  if (!tabPaths.has(requiredTab)) {
    throw new Error(`pages.json missing tabBar ${requiredTab}`)
  }
}

console.log('mobile-admin smoke ok')
