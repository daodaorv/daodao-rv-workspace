import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../shared/ui/direction-b.css', import.meta.url)
const target = new URL('../shared/ui/_direction-b-values.scss', import.meta.url)
const contents = readFileSync(source, 'utf8')
const literals = Array.from(contents.matchAll(/^\s*--(dd-[\w-]+):\s*([^;]+);/gm))
  .filter(([, , value]) => !value.includes('var('))
  .map(([, name, value]) => `$${name}: ${value};`)
const generated = ['// 由 scripts/sync-ui-direction-b.mjs 从 direction-b.css 生成。', ...literals, ''].join('\n')

if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== generated) {
    console.error('方向 B 的 Sass 变量与 CSS 来源不一致')
    process.exitCode = 1
  }
} else {
  writeFileSync(target, generated)
}
