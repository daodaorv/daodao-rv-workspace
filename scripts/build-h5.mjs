import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const root = fileURLToPath(new URL('..', import.meta.url))
const project = process.argv[2]
if (!['miniprogram', 'mobile-admin'].includes(project)) throw new Error('请选择用户端或移动管理端')
const input = path.join(root, project)
const output = path.join(input, 'dist/h5')
const domain = project === 'miniprogram' ? 'h5.daodaorv.com' : 'ydadmin.daodaorv.com'
const result = spawnSync(process.execPath, [path.join(input, 'node_modules/@dcloudio/vite-plugin-uni/bin/uni.js'), 'build', '-p', 'h5'], {
  cwd: input,
  env: { ...process.env, NODE_ENV: 'production', UNI_INPUT_DIR: input, UNI_OUTPUT_DIR: output, VITE_API_BASE_URL: `https://${domain}/api` },
  stdio: 'inherit', windowsHide: true
})
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status || 1)
if (!existsSync(path.join(output, 'index.html'))) throw new Error('H5 首页构建失败')
