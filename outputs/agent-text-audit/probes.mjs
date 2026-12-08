import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const target = pathToFileURL(path.resolve(process.argv[2], 'scripts/toolchain-smoke.lib.mjs'))
const { resolveWechatCli } = await import(target)
const probes = [
  ['absolute', 'linux', { WECHAT_DEVTOOLS_PATH: '/srv/验收 tools/wx' }, ['/srv/验收 tools/wx']],
  ['search_path', 'linux', { PATH: '/first:/opt/工具' }, ['/opt/工具/wechat-devtools-cli']],
  ['explicit_first', 'linux', { WECHAT_DEVTOOLS_CLI: 'preview', PATH: '/one:/two' }, ['/two/preview', '/one/wechat-devtools-cli']],
  ['windows', 'win32', { WECHAT_DEVTOOLS_PATH: 'E:/tools/cli.bat' }, ['E:\\tools\\cli.bat']]
]
for (const [name, platform, env, executable] of probes) {
  try {
    assert.equal(resolveWechatCli(env, platform, p => executable.includes(p)), executable[0])
    console.log(name, 2)
  } catch {
    console.log(name, 0)
    process.exitCode = 1
  }
}
