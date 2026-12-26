// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const project = fileURLToPath(new URL('../', import.meta.url))
const dist = join(project, 'dist')
const forbidden = ['Passw0rd!', '13900000000']

it('keeps test login credentials out of every production asset', () => {
  // The unit suite can also run before a production build exists.
  const temporaryDist = existsSync(dist) ? undefined : mkdtempSync(join(tmpdir(), 'ddrv-admin-dist-'))
  const output = temporaryDist ?? dist

  try {
    if (temporaryDist) {
      execFileSync(process.execPath, [join(project, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', output], {
        cwd: project,
        stdio: 'pipe',
        timeout: 110_000,
      })
    }

    const files = readdirSync(output, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    expect(files.some(entry => entry.name === 'index.html'), '生产构建缺少 index.html').toBe(true)
    expect(files.some(entry => entry.name.endsWith('.js')), '生产构建缺少 JavaScript 资源').toBe(true)

    for (const entry of files) {
      const path = join(entry.parentPath, entry.name)
      const contents = readFileSync(path)
      for (const credential of forbidden) {
        expect(contents.includes(credential), `${relative(output, path)} 含测试登录凭据`).toBe(false)
      }
    }
  } finally {
    if (temporaryDist) rmSync(temporaryDist, { recursive: true, force: true })
  }
}, 120_000)
