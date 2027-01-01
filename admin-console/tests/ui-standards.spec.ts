import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const rootDir = path.resolve(import.meta.dirname, '../..')
const mainSource = fs.readFileSync(path.join(rootDir, 'admin-console/src/main.ts'), 'utf8')
const stylesSource = fs.readFileSync(path.join(rootDir, 'admin-console/src/styles/main.css'), 'utf8')
const themeSource = fs.readFileSync(path.join(rootDir, 'shared/ui/direction-b.css'), 'utf8')
const standardSource = fs.readFileSync(path.join(rootDir, 'docs/ui-design-standards.md'), 'utf8')

describe('ui design standards', () => {
  it('loads the admin console design tokens from the application entry', () => {
    expect(mainSource).toContain("import './styles/main.css'")
  })

  it('keeps admin surfaces on the documented 8px radius system', () => {
    expect(mainSource).toContain("import '../../shared/ui/direction-b.css'")
    expect(themeSource).toContain('--dd-radius: 8px;')
    expect(stylesSource).toContain('border-radius: var(--dd-radius)')
    expect(stylesSource).not.toContain('border-radius: 24px')
    expect(stylesSource).not.toContain('border-radius: 999px')
  })

  it('makes dense page toolbars respond to the usable content width', () => {
    expect(stylesSource).toContain('container-name: admin-content;')
    expect(stylesSource).toContain('@container admin-content (max-width: 980px)')
    expect(stylesSource).toContain('repeat(auto-fit, minmax(min(160px, 100%), 1fr))')
    expect(stylesSource).toContain('word-break: keep-all;')
    expect(stylesSource).toContain('width: 100cqi;')
    expect(stylesSource).toContain('.toolbar > .toolbar__actions > .el-button + .el-button')
    expect(stylesSource).toContain(".page [class$='panel__header']")
    expect(stylesSource).toContain(".page [class$='panel__header'] > [class$='__filters']")
    expect(stylesSource).toContain('.page .table-toolbar')
  })

  it('documents the cross-end UI contract for future development', () => {
    expect(standardSource).toContain('PC 管理端：高密度运营后台')
    expect(standardSource).toContain('卡片和面板圆角统一不超过 8px')
    expect(standardSource).toContain('实际内容容器宽度响应')
    expect(standardSource).toContain('移动管理端')
  })

  it('mounts 1C favicons and sidebar dark-background brand lockup with expanded and collapsed sidebar assets', () => {
    const indexHtml = fs.readFileSync(path.join(rootDir, 'admin-console/index.html'), 'utf8')
    const appShellSource = fs.readFileSync(path.join(rootDir, 'admin-console/src/layouts/AppShell.vue'), 'utf8')

    expect(indexHtml).toContain('<link rel="icon" type="image/svg+xml" href="/ddrv-1c-favicon.svg" />')
    expect(indexHtml).toContain('<link rel="icon" type="image/png" sizes="32x32" href="/ddrv-1c-favicon-32.png" />')
    expect(indexHtml).toContain('<title>叨叨房车 PC 管理端</title>')
    expect(fs.existsSync(path.join(rootDir, 'admin-console/public/ddrv-1c-favicon.svg'))).toBe(true)
    expect(fs.existsSync(path.join(rootDir, 'admin-console/public/ddrv-1c-favicon-32.png'))).toBe(true)

    expect(appShellSource).toContain("@/assets/ddrv-1c-horizontal-darkbg.svg")
    expect(appShellSource).toContain("@/assets/wordmark-official-transparent.png")
    expect(appShellSource).toContain('filter: brightness(0) invert(1)')
    expect(fs.existsSync(path.join(rootDir, 'admin-console/src/assets/ddrv-1c-horizontal-darkbg.svg'))).toBe(true)
    expect(fs.existsSync(path.join(rootDir, 'admin-console/src/assets/wordmark-official-transparent.png'))).toBe(true)
    expect(fs.existsSync(path.join(rootDir, 'admin-console/src/assets/ddrv-1c-square-darkbg.svg'))).toBe(true)
    expect(stylesSource).toContain('--dd-sidebar-width: var(--dd-pc-sidebar-width)')
  })
})
