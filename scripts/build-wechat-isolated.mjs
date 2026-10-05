import { existsSync, readFileSync, mkdtempSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_HBUILDERX_CANDIDATES, resolveWindowsToolPath } from '../mobile-admin/scripts/toolchain-smoke.lib.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const localEnvPath = path.join(root, '.env')
const localEnv = existsSync(localEnvPath) ? parseSimpleEnvSource(readFileSync(localEnvPath, 'utf8')) : {}
const hbuilder = resolveWindowsToolPath({ configuredPath: process.env.HBUILDERX_PATH || localEnv.HBUILDERX_PATH || '', candidates: DEFAULT_HBUILDERX_CANDIDATES, existsSync }).path
if (!hbuilder) throw new Error('未找到HBuilderX，请配置HBUILDERX_PATH')
const pluginDir = path.join(path.dirname(hbuilder), 'plugins', 'uniapp-cli-vite')
const runtime = path.join(pluginDir, '..', 'node', 'node.exe')
const cli = path.join(pluginDir, 'node_modules', '@dcloudio', 'vite-plugin-uni', 'bin', 'uni.js')
if (!existsSync(runtime) || !existsSync(cli)) throw new Error('HBuilderX配套Node或uni-app编译插件缺失')
const target = process.argv[2] || 'all'
if (!['all', 'miniprogram', 'mobile-admin'].includes(target)) throw new Error('目标仅支持all、miniprogram、mobile-admin')
for (const project of target === 'all' ? ['miniprogram', 'mobile-admin'] : [target]) {
  const output = mkdtempSync(path.join(tmpdir(), `rv-${project}-verification-`))
  console.log(`[${project}] 隔离微信构建输出：${output}`)
  const result = spawnSync(runtime, [cli, 'build', '-p', 'mp-weixin'], {
    cwd: pluginDir,
    env: { ...process.env, UNI_INPUT_DIR: path.join(root, project), UNI_OUTPUT_DIR: output, VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true', VITE_COOPERATION_MANAGEMENT_ENABLED: 'true' },
    stdio: 'inherit', windowsHide: true
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
  if (project === 'miniprogram') {
    const app = JSON.parse(readFileSync(path.join(output, 'app.json'), 'utf8'))
    const projectConfig = JSON.parse(readFileSync(path.join(output, 'project.config.json'), 'utf8'))
    if (projectConfig.libVersion !== '3.15.2') throw new Error(`微信基础库版本未固定为 3.15.2，实际为 ${projectConfig.libVersion || '空值'}`)
    const vendor = readFileSync(path.join(output, 'common', 'vendor.js'), 'utf8')
    if (/initRuntimeSocketService\(\);/.test(vendor)) throw new Error('生成产物仍启用 HBuilderX 运行时 socket，禁止进入微信开发者工具')
    const registeredPages = [...app.pages, ...(app.subPackages ?? []).flatMap(pkg => pkg.pages.map(page => `${pkg.root}/${page}`))]
    if (app.pages[0] !== 'pages/index/index' || !registeredPages.includes('pages/order/acceptance') || !registeredPages.includes('pages/order/cooperation')) throw new Error('首页、合作交接或验收页面注册不符合预期')
    if (app.tabBar?.list?.[2]?.pagePath !== 'pages/mall/index' || !['index', 'detail', 'sell', 'progress'].every(page => registeredPages.includes(`pages/mall-sub/${page}`))) throw new Error('商城tab或普通分包页面注册不符合预期')
  }
  if (project === 'mobile-admin' && !JSON.parse(readFileSync(path.join(output, 'app.json'), 'utf8')).pages.includes('pages/cooperation/index')) throw new Error('移动合作停车入口未进入构建产物')
  if (!existsSync(path.join(output, project === 'miniprogram' ? 'components/business/AcceptanceSignaturePad.js' : 'components/AcceptanceSignaturePad.js'))) throw new Error('手写签署组件未进入构建产物')
  console.log(`[${project}] 构建和验收入口检查通过；尚不代表开发者工具交互或真机验证。`)
}
