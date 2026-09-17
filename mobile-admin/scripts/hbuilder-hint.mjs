import fs from 'node:fs'

const mode = process.argv[2] ?? 'dev'
const hbuilderCandidates = [
  process.env.HBUILDERX,
  '/Applications/HBuilderX.app/Contents/MacOS/cli',
  '/Applications/HBuilderX.app/Contents/MacOS/HBuilderX',
  'D:\\Program Files (x86)\\HBuilderX\\HBuilderX.exe',
  'D:\\Program Files\\HBuilderX\\HBuilderX.exe',
  'C:\\Program Files (x86)\\HBuilderX\\HBuilderX.exe',
  'C:\\Program Files\\HBuilderX\\HBuilderX.exe'
].filter(Boolean)
const wechatCandidates = [
  process.env.WECHAT_DEVTOOLS_CLI,
  '/Applications/wechatwebdevtools.app/Contents/MacOS/cli',
  '/Applications/wechatwebdevtools.app/Contents/MacOS/cli.js',
  'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
  'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe',
  'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
  'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe'
].filter(Boolean)

const hbuilderPath = hbuilderCandidates.find((candidate) => fs.existsSync(candidate))
const wechatPath = wechatCandidates.find((candidate) => fs.existsSync(candidate))

console.log(`Use HBuilderX to execute mobile-admin ${mode}.`)
console.log(`HBuilderX: ${hbuilderPath ?? 'NOT FOUND'}`)
console.log(`WeChat DevTools: ${wechatPath ?? 'NOT FOUND'}`)
console.log('Workflow: HBuilderX 打开 mobile-admin -> 发行/运行到微信小程序 -> 微信开发者工具导入编译产物 -> 预览/调试/真机验证')
