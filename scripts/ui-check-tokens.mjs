import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const core = `orange-700 orange-600 orange-100 orange-50 teal-800 teal-700 teal-600 teal-100 teal-50
  bg surface ink text-secondary text-muted line line-soft success success-soft warning warning-soft danger danger-soft
  radius-sm radius radius-lg shadow-card nav link action-primary font-sans leading-title leading-body leading-support
  pc-title pc-section pc-body pc-support pc-kpi mini-title mini-body mini-support mini-price mini-button
  mobile-title mobile-body mobile-support mobile-kpi mobile-button tab-inactive focus-ring
  weight-regular weight-medium weight-semibold weight-bold
  space-1 space-2 space-3 space-4 space-5 space-6 space-8 space-12
  space-rpx-1 space-rpx-2 space-rpx-3 space-rpx-4 space-rpx-5 space-rpx-6 space-rpx-8 space-rpx-12
  radius-xl radius-pill shadow-dropdown shadow-modal z-sticky z-drawer z-modal z-toast
  pc-sidebar-width pc-sidebar-collapsed pc-topbar-height`.split(/\s+/).map(name => `--dd-${name}`).concat([
  '--el-color-primary', '--el-color-primary-light-3', '--el-color-primary-light-9',
  '--el-color-success', '--el-color-warning', '--el-color-danger'
])
const extensions = new Set(['.vue', '.css', '.scss', '.ts', '.js', '.json'])
const excluded = new Set(['node_modules', 'dist', 'unpackage', 'static', '.git'])
const retired = new Set(['#0B5E6B', '#1D2129', '#FFD700'])
const colors = /#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})(?![\w-])/gi

async function* textFiles(path) {
  if (!(await stat(path)).isDirectory()) {
    if (extensions.has(extname(path).toLowerCase())) yield path
    return
  }
  const entries = await readdir(path, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const child = resolve(path, entry.name)
    if (entry.isDirectory() && !excluded.has(entry.name)) yield* textFiles(child)
    if (entry.isFile() && extensions.has(extname(entry.name).toLowerCase())) yield child
  }
}

const { values } = parseArgs({ options: {
  strict: { type: 'boolean' }, out: { type: 'string' },
  paths: { type: 'string', default: 'admin-console/src,miniprogram,mobile-admin' },
  css: { type: 'string', default: 'shared/ui/direction-b.css' }
} })
const css = (await readFile(values.css, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
const declarations = new Set([...css.matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:\s*[^;{}\s][^;{}]*(?=;|})/gm)].map(match => match[1]))
const report = { css: values.css, missingTokens: core.filter(name => !declarations.has(name)), scans: [] }

for (const path of values.paths.split(',').map(value => value.trim()).filter(Boolean)) {
  const scan = { path, files: 0, hardcodedColors: 0, retiredColors: [] }
  for await (const file of textFiles(resolve(path))) {
    scan.files++
    const lines = (await readFile(file, 'utf8')).split(/\r?\n/)
    for (const [index, line] of lines.entries()) {
      for (const [value] of line.matchAll(colors)) {
        scan.hardcodedColors++
        if (retired.has(value.toUpperCase())) {
          scan.retiredColors.push({ file: relative(process.cwd(), file).replaceAll('\\', '/'), line: index + 1, value })
        }
      }
    }
  }
  report.scans.push(scan)
  console.log(`${path}：${scan.files} 个文件，${scan.hardcodedColors} 个十六进制色值，${scan.retiredColors.length} 处废止色`)
  for (const hit of scan.retiredColors) console.log(`${hit.file}:${hit.line} ${hit.value}`)
}
console.log(`缺失核心 Token：${report.missingTokens.join('、') || '无'}`)
if (values.out) {
  await mkdir(dirname(resolve(values.out)), { recursive: true })
  await writeFile(values.out, JSON.stringify(report, null, 2) + '\n')
}
if (values.strict && (report.missingTokens.length || report.scans.some(scan => scan.retiredColors.length))) process.exitCode = 1
