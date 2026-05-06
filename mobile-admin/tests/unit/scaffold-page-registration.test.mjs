import test from 'node:test'
import assert from 'node:assert/strict'

import {
  findForbiddenPageCredentialExposures,
  findUnregisteredVuePages,
  normalizeVuePageRoute
} from '../../scripts/scaffold-page-registration.mjs'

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
