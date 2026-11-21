import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from '../backend/node_modules/typescript/lib/typescript.js'

const repoRoot = new URL('../', import.meta.url)

function generatedContent(source, target) {
  const header = '// 自动同步自 miniprogram/types/rental-contract.ts，请勿手工修改。\n'
  if (target.endsWith('.mjs')) {
    return header + ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
    }).outputText
  }
  return header + source
}

export async function synchronizeRentalContract({ root = repoRoot, check = false } = {}) {
  const source = await readFile(new URL('miniprogram/types/rental-contract.ts', root), 'utf8')
  for (const path of [
    'backend/src/lib/rental-contract.ts',
    'admin-console/src/shared/rental-contract.ts',
    'mobile-admin/utils/rental-contract.mjs'
  ]) {
    const target = new URL(path, root)
    const expected = generatedContent(source, path)
    const current = await readFile(target, 'utf8').catch(() => null)
    if (check) {
      if (current !== expected) throw new Error(`租赁契约未同步：${path}`)
      continue
    }
    await mkdir(dirname(fileURLToPath(target)), { recursive: true })
    await writeFile(target, expected)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await synchronizeRentalContract({ check: process.argv.includes('--check') })
  console.log(process.argv.includes('--check') ? '四端租赁契约一致' : '已同步四端租赁契约')
}
