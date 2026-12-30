import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const projects = [['miniprogram', false], ['mobile-admin', true]]
const excludedDirectories = new Set(['node_modules', 'unpackage', 'dist', '.hbuilderx'])
const mediaExtension = /\.(?:png|jpe?g|gif|webp|svg|bmp|ico|avif|mp3|wav|aac|m4a|ogg|flac|amr|silk|opus|wma)$/i
const mediaBudget = 204800

function* projectFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.isDirectory() && !excludedDirectories.has(entry.name.toLowerCase())) {
      yield* projectFiles(file)
    } else if (entry.isFile()) {
      yield file
    }
  }
}

for (const [project, urlCheck] of projects) {
  test(`${project} 明确配置微信生产构建选项`, () => {
    const source = readFileSync(new URL(`../../${project}/manifest.json`, import.meta.url), 'utf8')
    const manifest = JSON.parse(source)
    const wechat = manifest['mp-weixin']
    assert.equal(wechat.lazyCodeLoading, 'requiredComponents', '按需加载组件')
    assert.equal(wechat.optimization?.subPackages, true, '分包优化')
    assert.equal(wechat.setting?.minified, true, '微信开发者工具压缩')
    assert.equal(wechat.setting?.urlCheck, urlCheck, '保持原有域名校验设置')
    assert.equal(source.includes('\r'), false, '清单使用 LF 换行')
  })
}

test('废弃布草报价图及源码引用已清理', () => {
  const filename = '布草报价1.png'
  const encoded = encodeURIComponent(filename).toLowerCase()
  const findings = []
  if (existsSync(join(root, 'miniprogram', 'static', filename))) {
    findings.push(`miniprogram/static/${filename} 仍存在`)
  }
  for (const [project] of projects) {
    for (const file of projectFiles(join(root, project))) {
      const source = readFileSync(file, 'utf8').toLowerCase()
      if (source.includes(filename) || source.includes(encoded)) {
        findings.push(`仍引用废弃图片：${relative(root, file)}`)
      }
    }
  }
  assert.deepEqual(findings, [])
})

test('两端每份媒体源文件均在 204800 B 预算内', () => {
  const oversized = []
  for (const [project] of projects) {
    for (const file of projectFiles(join(root, project))) {
      if (!mediaExtension.test(file)) continue
      const { size } = statSync(file)
      if (size > mediaBudget) oversized.push(`${relative(root, file)}：${size} B`)
    }
  }
  assert.deepEqual(oversized, [])
})
