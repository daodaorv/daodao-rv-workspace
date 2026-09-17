import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from '../backend/node_modules/typescript/lib/typescript.js'

const root = new URL('../', import.meta.url)
const source = await readFile(new URL('miniprogram/types/vehicle-types.ts', root), 'utf8')
const header = '// 自动同步自 miniprogram/types/vehicle-types.ts，请勿手工修改。\n'
const outputs = {
  'backend/src/lib/vehicle-types.ts': header + source,
  'admin-console/src/shared/vehicle-types.ts': header + source,
  'mobile-admin/utils/vehicle-types.mjs': header + ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText
}
for (const [path, content] of Object.entries(outputs)) {
  const target = new URL(path, root)
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8').catch(() => '') !== content) {
      throw new Error(`房车类型未同步：${path}；请运行 npm run sync:vehicle-types`)
    }
  } else {
    await mkdir(dirname(fileURLToPath(target)), { recursive: true })
    await writeFile(target, content)
  }
}
console.log('四端房车类型字典一致')
