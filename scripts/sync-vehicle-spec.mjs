import { readFile, writeFile } from 'node:fs/promises'
import ts from '../backend/node_modules/typescript/lib/typescript.js'
const root = new URL('../', import.meta.url)
const source = await readFile(new URL('miniprogram/types/vehicle-spec.ts', root), 'utf8')
const header='// 自动同步自 miniprogram/types/vehicle-spec.ts，请勿手工修改。\n'
const outputs={ 'backend/src/lib/vehicle-spec-format.ts': header+source, 'admin-console/src/shared/vehicle-spec.ts': header+source, 'mobile-admin/utils/vehicle-spec.mjs': header+ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText }
for(const [path,content] of Object.entries(outputs)){const target=new URL(path,root); if(process.argv.includes('--check')){if((await readFile(target,'utf8').catch(()=> '')).replace(/\r\n/g,'\n')!==content.replace(/\r\n/g,'\n')) throw new Error(`车辆规格未同步：${path}`)} else await writeFile(target,content)}
console.log('四端车辆规格字典一致')
