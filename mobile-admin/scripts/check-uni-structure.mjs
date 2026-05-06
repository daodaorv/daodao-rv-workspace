import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const requiredFiles = [
  'App.vue',
  'main.js',
  'pages.json',
  'manifest.json',
  'uni.scss',
  'pages/login/index.vue',
  'pages/workbench/index.vue',
  'pages/mine/index.vue'
]

const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(root, file)))

if (missing.length > 0) {
  console.error('Missing required uni-app files:')
  for (const file of missing) {
    console.error(`- ${file}`)
  }
  process.exit(1)
}

console.log('mobile-admin structure ok')
