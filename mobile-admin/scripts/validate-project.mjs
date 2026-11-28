import { existsSync, readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'

const readJson = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const manifest = readJson('../manifest.json')
const config = readJson('../pages.json')
assert.equal(manifest.vueVersion, '3')
assert.ok(manifest['mp-weixin'], '缺少微信小程序配置')
assert.equal(config.pages[0].path, 'pages/login/index')
assert.deepEqual(config.tabBar.list.map(tab => tab.text), ['工作台', '订单', '我的'])

const paths = new Set(config.pages.map(page => page.path))
assert.equal(paths.size, config.pages.length, '存在重复路由')
for (const route of paths) {
  assert.ok(existsSync(new URL('../' + route + '.vue', import.meta.url)), '页面未实现：' + route)
}
for (const tab of config.tabBar.list) {
  assert.ok(paths.has(tab.pagePath), '底部入口未注册：' + tab.pagePath)
}
console.log('移动管理端结构检查通过，共 ' + paths.size + ' 个页面')

const root = new URL('../', import.meta.url)
function listVueFiles(directory) {
  return readdirSync(new URL(directory, root), { withFileTypes: true }).flatMap(entry => {
    const file = directory + entry.name
    if (entry.isDirectory()) return listVueFiles(file + '/')
    return entry.isFile() && file.endsWith('.vue') ? [file] : []
  })
}
const vueFiles = ['App.vue', ...listVueFiles('pages/'), ...listVueFiles('components/')]
for (const file of vueFiles) {
  const url = new URL(file, root)
  const filename = fileURLToPath(url)
  const source = readFileSync(url, 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [], file + ' 解析失败')
  const script = descriptor.script || descriptor.scriptSetup ? compileScript(descriptor, { id: file }) : null
  if (script) {
    for (const match of script.content.matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
      assert.ok(existsSync(new URL(match[1], url)), file + ' 引用的本地文件不存在：' + match[1])
    }
  }
  if (descriptor.template) {
    const result = compileTemplate({
      source: descriptor.template.content,
      filename,
      id: file,
      compilerOptions: { bindingMetadata: script?.bindings },
    })
    assert.deepEqual(result.errors, [], file + ' 模板编译失败')
  }
}
console.log('Vue 脚本和模板检查通过，共 ' + vueFiles.length + ' 个文件')
