import { existsSync, readFileSync, mkdtempSync, readdirSync, watch as watchFiles } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDefaultHBuilderXCandidates, resolveWindowsToolPath } from './toolchain-smoke.lib.mjs'
import { parseSimpleEnvSource } from './docker-backend.lib.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const localEnvPath = path.join(root, '.env')
const localEnv = existsSync(localEnvPath) ? parseSimpleEnvSource(readFileSync(localEnvPath, 'utf8')) : {}
const hbuilder = resolveWindowsToolPath({ configuredPath: process.env.HBUILDERX_PATH || localEnv.HBUILDERX_PATH || '', candidates: getDefaultHBuilderXCandidates(process.env), existsSync }).path
if (!hbuilder) throw new Error('未找到HBuilderX，请配置HBUILDERX_PATH')
const pluginDir = path.join(path.dirname(hbuilder), 'plugins', 'uniapp-cli-vite')
const runtime = path.join(pluginDir, '..', 'node', 'node.exe')
const cli = path.join(pluginDir, 'node_modules', '@dcloudio', 'vite-plugin-uni', 'bin', 'uni.js')
if (!existsSync(runtime) || !existsSync(cli)) throw new Error('HBuilderX配套Node或uni-app编译插件缺失')
const target = process.argv[2] || 'all'
if (!['all', 'miniprogram', 'mobile-admin'].includes(target)) throw new Error('目标仅支持all、miniprogram、mobile-admin')
const watch = process.argv[4] === '--watch'
if (watch && target === 'all') throw Error('监听模式每个终端指定一个项目')
const platform = process.argv[3] || 'mp-weixin'
if (!['mp-weixin', 'h5'].includes(platform)) throw new Error('平台仅支持mp-weixin、h5')
const pluginsRoot = path.dirname(pluginDir)
const pluginDirectories = readdirSync(pluginsRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
const pluginPaths = Object.fromEntries(pluginDirectories.map(name => [name, path.join(pluginsRoot, name)]))
// HBuilderX can install optional preprocessors in version-suffixed folders.
for (const [name, compiler] of Object.entries({ 'compile-dart-sass': 'sass', 'compile-typescript': 'typescript' })) {
  const versioned = pluginDirectories.filter(entry => entry.startsWith(`${name}_`) && /^\d+(?:\.\d+)+$/.test(entry.slice(name.length + 1)))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
  const installed = [name, ...versioned].find(entry => existsSync(path.join(pluginsRoot, entry, 'node_modules', compiler, 'package.json')))
  if (installed) pluginPaths[name] = path.join(pluginsRoot, installed)
  else delete pluginPaths[name]
}
if (!pluginPaths['compile-typescript'] && process.env.WECHAT_USE_WORKSPACE_TYPESCRIPT === '1') {
  const workspaceCompiler = path.join(root, 'admin-console')
  if (!existsSync(path.join(workspaceCompiler, 'node_modules', 'typescript', 'package.json'))) {
    throw new Error('工作区 TypeScript 未安装；请先安装 admin-console 的锁定依赖')
  }
  pluginPaths['compile-typescript'] = workspaceCompiler
  console.log('隔离编译使用工作区 TypeScript，不代表 HBuilderX 官方插件或人工编译验收通过。')
}
function buildProject(project) {
  const output = watch ? path.join(root, project, 'unpackage/dist/dev', platform) : mkdtempSync(path.join(tmpdir(), `rv-${project}-verification-`))
  console.log(`[${project}] 隔离微信构建输出：${output}`)
  const result = spawnSync(runtime, [cli, 'build', '-p', platform], {
    cwd: pluginDir,
    env: { ...process.env, HX_PLUGIN_PATHS: process.env.HX_PLUGIN_PATHS || JSON.stringify(pluginPaths), ...(watch ? {VITE_API_BASE_URL: `http://127.0.0.1:${localEnv.PORT || 39217}/api`} : {}), UNI_INPUT_DIR: path.join(root, project), UNI_OUTPUT_DIR: output, VITE_HANDOFF_SERVICES_ENABLED: 'true', VITE_UNIFIED_ACCEPTANCE_ENABLED: 'true', VITE_COOPERATION_MANAGEMENT_ENABLED: 'true' },
    stdio: 'inherit', windowsHide: true
  })
  if (result.error) throw result.error
  if (platform === 'h5') {
    if (result.status !== 0 || !existsSync(path.join(output, 'index.html'))) {
      throw new Error(`[${project}] H5 编译未成功生成 index.html（退出：${result.status ?? result.signal}）`)
    }
    console.log(`[${project}] H5 构建通过：${output}`)
    return
  }
  if (result.status !== 0) throw new Error(`微信编译器退出：${result.status ?? result.signal ?? '未知状态'}`)
  const appPath = path.join(output, 'app.json')
  if (!existsSync(appPath)) {
    const expected = project === 'miniprogram' ? ['compile-dart-sass', 'compile-typescript'] : ['compile-dart-sass']
    const missing = process.env.HX_PLUGIN_PATHS ? [] : expected.filter(name => !pluginPaths[name])
    const detail = missing.length ? ` 当前安装中未发现完整的编译插件：${missing.join('、')}。` : ''
    throw new Error(`HBuilderX 编译未生成 app.json，不能判定构建成功。${detail}请查看上方编译器诊断。`)
  }
  const app = JSON.parse(readFileSync(appPath, 'utf8'))
  if (!watch) {
    if (app.lazyCodeLoading !== 'requiredComponents') {
      throw new Error('生产 app.json 必须启用 requiredComponents 按需注入')
    }
    const excluded = readdirSync(output, { recursive: true, withFileTypes: true }).filter(entry =>
      entry.name.startsWith('.env') || (entry.isDirectory() && ['scripts', 'tests'].includes(entry.name))
    )
    if (excluded.length) {
      throw new Error(`生产微信包包含开发文件：${excluded.map(entry => path.relative(output, path.join(entry.parentPath, entry.name))).join('、')}`)
    }
    console.log(`[${project}] 生产 app.json 启用 requiredComponents，产物无 scripts/、tests/ 或 .env*。`)
  }
  const registeredPages = [...app.pages, ...(app.subPackages ?? app.subpackages ?? []).flatMap(pkg => pkg.pages.map(page => `${pkg.root}/${page}`))]
  for (const page of registeredPages) {
    for (const extension of ['js', 'wxml', 'json']) {
      if (!existsSync(path.join(output, `${page}.${extension}`))) throw new Error(`已注册页面缺少构建产物：${page}.${extension}`)
    }
  }
  const requiredRentalPages = project === 'miniprogram'
    ? ['pages/order/list', 'pages/order/detail', 'pages/order/confirm', 'pages/order/pay', 'pages/order/renewal', 'pages/order/acceptance', 'pages/order/report', 'pages/order/select-coupon', 'pages/order/transfer-pay', 'pages/order/cooperation', 'pages/profile-sub/password-pay']
    : ['pages/workbench/index', 'pages/orders/detail', 'pages/orders/handoff', 'pages/cooperation/onsite', 'pages/service-work-orders/index', 'pages/value-fees/index']
  for (const page of requiredRentalPages) {
    if (!registeredPages.includes(page)) {
      throw new Error(`租赁验收入口未完整进入构建产物：${page}`)
    }
  }
  const projectConfig = JSON.parse(readFileSync(path.join(output, 'project.config.json'), 'utf8'))
  if (projectConfig.libVersion !== '3.17.2') throw new Error(`微信基础库版本必须为 3.17.2，实际为 ${projectConfig.libVersion || '空值'}`)
  if (!watch && projectConfig.setting?.minified !== true) throw new Error('生产 project.config.json 必须开启 minified')
  if (project === 'miniprogram') {
    if (app.pages[0] !== 'pages/index/index') throw new Error('首页注册不符合预期')
    if (app.tabBar?.list?.[2]?.pagePath !== 'pages/mall/index' || !['index', 'detail', 'sell', 'progress'].every(page => registeredPages.includes(`pages/mall-sub/${page}`))) throw new Error('商城tab或普通分包页面注册不符合预期')
  }
  if (project === 'mobile-admin' && app.pages[0] !== 'pages/login/index') throw new Error('移动管理端启动页必须为登录页')
  if (!existsSync(path.join(output, project === 'miniprogram' ? 'components/business/AcceptanceSignaturePad.js' : 'components/AcceptanceSignaturePad.js'))) throw new Error('手写签署组件未进入构建产物')
  console.log(`[${project}] 构建和验收入口检查通过；尚不代表开发者工具交互或真机验证。`)
}

for (const project of target === 'all' ? ['miniprogram', 'mobile-admin'] : [target]) {
  try {
    buildProject(project)
  } catch (error) {
    console.error(`[${project}] ${error.message}`)
    process.exitCode = 1
  }
}

if (watch && !process.exitCode) {
  let timer
  watchFiles(path.join(root,target), {recursive:true}, (_,filename)=>{
    if (!filename || /^(unpackage|dist|node_modules|\.git)([\\/]|$)/.test(filename)) return
    clearTimeout(timer)
    timer=setTimeout(()=>{ try { buildProject(target) } catch(error){ console.error(error.message) } },350)
  })
  console.log('已监听本地源码，保存后重新编译。')
}
