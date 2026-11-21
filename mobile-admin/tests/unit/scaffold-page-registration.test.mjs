import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { stripTypeScriptTypes } from 'node:module'

import {
  findForbiddenPageCredentialExposures,
  findUnregisteredVuePages,
  normalizeVuePageRoute
} from '../../scripts/scaffold-page-registration.mjs'

test('mobile operations keep an explicit WeChat simulator base library', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../../manifest.json', import.meta.url), 'utf8'))
  assert.equal(manifest['mp-weixin'].libVersion, '3.17.2')
})

test('mobile operations cold start opens login rather than a business page', () => {
  const pages = JSON.parse(fs.readFileSync(new URL('../../pages.json', import.meta.url), 'utf8'))
  assert.equal(pages.pages[0].path, 'pages/login/index')
})

test('normalizeVuePageRoute converts page vue files to pages.json route paths', () => {
  assert.equal(normalizeVuePageRoute('pages/workbench/index.vue'), 'pages/workbench/index')
  assert.equal(normalizeVuePageRoute('pages\\tasks\\index.vue'), 'pages/tasks/index')
})

test('normalizeVuePageRoute ignores non-page vue files and non-vue files', () => {
  assert.equal(normalizeVuePageRoute('components/task-card.vue'), '')
  assert.equal(normalizeVuePageRoute('pages/workbench/index.ts'), '')
})

test('findUnregisteredVuePages returns page vue files missing from pages.json', () => {
  assert.deepEqual(
    findUnregisteredVuePages({
      vueFiles: [
        'pages/login/index.vue',
        'pages/workbench/index.vue',
        'pages/index/index.vue',
        'components/task-card.vue'
      ],
      registeredPagePaths: ['pages/login/index', 'pages/workbench/index']
    }),
    ['pages/index/index']
  )
})

test('findUnregisteredVuePages returns an empty list when all page vue files are registered', () => {
  assert.deepEqual(
    findUnregisteredVuePages({
      vueFiles: ['pages/login/index.vue', 'pages/workbench/index.vue'],
      registeredPagePaths: ['pages/login/index', 'pages/workbench/index']
    }),
    []
  )
})

test('findForbiddenPageCredentialExposures reports hardcoded page credentials', () => {
  assert.deepEqual(
    findForbiddenPageCredentialExposures({
      pageSources: [
        {
          relativePath: 'pages/login/index.vue',
          source: '<text>联调账号：13700000000 / Passw0rd!</text>'
        },
        {
          relativePath: 'pages/workbench/index.vue',
          source: '<text>工作台</text>'
        }
      ]
    }),
    [
      {
        relativePath: 'pages/login/index.vue',
        reason: 'hardcoded seed password'
      },
      {
        relativePath: 'pages/login/index.vue',
        reason: 'inline credential hint'
      }
    ]
  )
})

test('findForbiddenPageCredentialExposures allows env-driven login hints without literal credentials', () => {
  assert.deepEqual(
    findForbiddenPageCredentialExposures({
      pageSources: [
        {
          relativePath: 'pages/login/index.vue',
          source: '<view v-if="credentialHint" class="notice"><text>{{ credentialHint }}</text></view>'
        }
      ]
    }),
    []
  )
})

test('service work orders keep private evidence as asset ids and preview through an authenticated download', () => {
  const pagePath = path.resolve(import.meta.dirname, '../../pages/service-work-orders/index.vue')
  const source = fs.readFileSync(pagePath, 'utf8')

  assert.match(source, /assetIds/)
  assert.match(source, /v1\/media-assets\//)
  assert.match(source, /uni\.downloadFile/)
  assert.match(source, /Authorization/)
  assert.match(source, /payload\?\.data\?\.assetId \?\? payload\?\.data\?\.id/)
  assert.match(source, /complete[\s\S]*\{ assetIds \}/)

  assert.doesNotMatch(source, /payload\.data\?\.url/)
  assert.doesNotMatch(source, /:src="url"/)
  assert.doesNotMatch(source, /\{ evidence \}/)
})

function createServiceWorkOrderPageRuntime(overrides = {}) {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '../../pages/service-work-orders/index.vue'), 'utf8')
  const script = source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)?.[1].replace(/^import .*$/gmu, '')
  const javascript = stripTypeScriptTypes(script)
  const dependencies = {
    ref: value => ({ value }),
    onShow: () => {},
    get: async () => ({ items: [] }),
    post: async () => {},
    API_BASE_URL: 'https://api.example/api',
    getAccessToken: () => 'executor-token',
    getSession: () => ({ profile: { id: 'executor-1' } }),
    uni: {},
    ...overrides
  }
  return new Function(...Object.keys(dependencies), `${javascript}; return { load, capture, complete, evidenceAssetIds, photos, error };`)(...Object.values(dependencies))
}

test('service work order refresh restores ids and downloads private previews without retaining old URL evidence', async () => {
  const downloads = []
  const page = createServiceWorkOrderPageRuntime({
    get: async () => ({ items: [{ id: 'work-order-1', evidence: [' asset-a ', 'asset-a', 'https://oss.example/old.jpg', 'wxfile://tmp/old.jpg', '/tmp/old.jpg', 'C:\\tmp\\old.jpg', 'asset-b'] }] }),
    uni: {
      downloadFile: options => {
        downloads.push({ url: options.url, header: options.header })
        options.success({ statusCode: 200, tempFilePath: `wxfile://download/preview-${downloads.length}.jpg` })
      }
    }
  })

  await page.load()

  assert.deepEqual(page.evidenceAssetIds.value, { 'work-order-1': ['asset-a', 'asset-b'] })
  assert.deepEqual(page.photos.value, { 'work-order-1': ['wxfile://download/preview-1.jpg', 'wxfile://download/preview-2.jpg'] })
  assert.deepEqual(downloads, [
    { url: 'https://api.example/api/v1/media-assets/asset-a/content', header: { Authorization: 'Bearer executor-token' } },
    { url: 'https://api.example/api/v1/media-assets/asset-b/content', header: { Authorization: 'Bearer executor-token' } }
  ])
})

test('service work order uploads accept the backend id and completion sends only asset ids', async () => {
  const submissions = []
  const page = createServiceWorkOrderPageRuntime({
    post: async (url, payload) => {
      submissions.push({ url, payload })
      return { id: 'work-order-1', evidence: payload.assetIds }
    },
    uni: {
      chooseImage: options => options.success({ tempFilePaths: ['wxfile://camera/photo.jpg'] }),
      uploadFile: options => options.success({ statusCode: 200, data: JSON.stringify({ code: 0, data: { id: 'asset-uploaded', url: 'https://oss.example/should-not-be-used.jpg' } }) }),
      downloadFile: options => options.success({ statusCode: 200, tempFilePath: 'wxfile://download/private.jpg' })
    }
  })

  await page.capture({ id: 'work-order-1' })
  page.evidenceAssetIds.value['work-order-1'].push('https://oss.example/old.jpg', 'wxfile://download/private.jpg')
  await page.complete({ id: 'work-order-1' })

  assert.deepEqual(submissions, [{ url: '/ops/v1/service-work-orders/work-order-1/complete', payload: { assetIds: ['asset-uploaded'] } }])
  assert.deepEqual(page.evidenceAssetIds.value, { 'work-order-1': ['asset-uploaded'] })
  assert.deepEqual(page.photos.value, { 'work-order-1': ['wxfile://download/private.jpg'] })
})

test('service work order preview denial keeps asset ids and displays a Chinese error without a URL fallback', async () => {
  const page = createServiceWorkOrderPageRuntime({
    get: async () => ({ items: [{ id: 'work-order-1', evidence: ['asset-private'] }] }),
    uni: {
      downloadFile: options => options.success({ statusCode: 403, tempFilePath: 'wxfile://error-response.jpg' })
    }
  })

  await page.load()

  assert.deepEqual(page.evidenceAssetIds.value, { 'work-order-1': ['asset-private'] })
  assert.deepEqual(page.photos.value, { 'work-order-1': [] })
  assert.equal(page.error.value, '部分证据预览读取失败，请刷新后重试')
})
