import fs from 'node:fs'
import { getDefaultHBuilderXCandidates, getDefaultWechatCliCandidates, resolveWindowsToolPath } from './toolchain-smoke.lib.mjs'

const mode = process.argv[2] ?? 'dev'
const hbuilderPath = resolveWindowsToolPath({
  configuredPath: process.env.HBUILDERX_PATH || process.env.HBUILDERX,
  candidates: getDefaultHBuilderXCandidates(process.env),
  existsSync: fs.existsSync
}).path
const wechatPath = resolveWindowsToolPath({
  configuredPath: process.env.WECHAT_DEVTOOLS_PATH || process.env.WECHAT_DEVTOOLS_CLI,
  candidates: getDefaultWechatCliCandidates(process.env),
  existsSync: fs.existsSync
}).path

console.log(`Use HBuilderX to execute mobile-admin ${mode}.`)
console.log(`HBuilderX: ${hbuilderPath ?? 'NOT FOUND'}`)
console.log(`WeChat DevTools: ${wechatPath ?? 'NOT FOUND'}`)
console.log('Workflow: HBuilderX 打开 mobile-admin -> 发行/运行到微信小程序 -> 微信开发者工具导入编译产物 -> 预览/调试/真机验证')
