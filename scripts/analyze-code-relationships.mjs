import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import ts from '../backend/node_modules/typescript/lib/typescript.js'

// 只读分析指定 Git 提交；不读取 .env、未跟踪文件或外部模型。
const revision = process.argv[2] || 'HEAD'
const output = process.argv[3] || 'output/code-relationships.json'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const commit = git('rev-parse', '--verify', `${revision}^{commit}`).trim()
const all = git('ls-tree', '-r', '--name-only', commit).trim().split('\n')
const files = all.filter(f => /^(backend\/src|admin-console\/src|miniprogram\/(api|utils|types|pages|components|stores|config|constants|composables)|mobile-admin\/(pages|components|utils))\//.test(f) && /\.(?:ts|tsx|js|mjs|vue)$/.test(f) && !f.endsWith('.d.ts'))
const content = new Map()
// 批量读取 Git 对象，固定快照不受其它任务继续编辑影响。
const batch = execFileSync('git', ['cat-file', '--batch'], {
  input: files.map(f => `${commit}:${f}`).join('\n') + '\n', maxBuffer: 64 * 1024 * 1024
})
let offset = 0
for (const file of files) {
  const end = batch.indexOf(10, offset)
  const size = Number(batch.subarray(offset, end).toString().split(' ')[2])
  content.set(file, batch.subarray(end + 1, end + 1 + size).toString('utf8'))
  offset = end + size + 2
}
const set = new Set(files), edges = [], unresolved = [], external = new Map(), metrics = {}
const resolve = (file, spec) => {
  let base
  if (spec.startsWith('.')) base = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))
  else if (spec.startsWith('@/')) base = `${file.split('/')[0]}/${file.startsWith('admin-console/') ? 'src/' : ''}${spec.slice(2)}`
  else return null
  const candidates = [base, ...['.ts', '.tsx', '.js', '.mjs', '.vue'].map(ext => base + ext), ...['.ts', '.js', '.mjs'].map(ext => base + '/index' + ext)]
  if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts')
  return candidates.find(f => set.has(f)) || false
}
for (const [file, source] of content) {
  const code = file.endsWith('.vue') ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n') : source
  const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const refs = []
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      refs.push({ spec: node.moduleSpecifier.text, typeOnly: Boolean(node.isTypeOnly || node.importClause?.isTypeOnly) })
    }
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteral(node.arguments[0]) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(ast) === 'require')) refs.push({ spec: node.arguments[0].text, typeOnly: false })
    ts.forEachChild(node, visit)
  }
  visit(ast)
  const group = file.split('/')[0]
  metrics[group] ||= { files: 0, lines: 0 }
  metrics[group].files++; metrics[group].lines += source.split('\n').length
  for (const ref of refs) {
    const target = resolve(file, ref.spec)
    if (target) edges.push({ from: file, to: target, typeOnly: ref.typeOnly })
    else if (target === false) unresolved.push({ from: file, specifier: ref.spec })
    else external.set(ref.spec, (external.get(ref.spec) || 0) + 1)
  }
}
const unique = [...new Map(edges.map(e => [e.from + ':' + e.to + ':' + e.typeOnly, e])).values()]
const indegree = new Map(), adjacency = new Map(files.map(f => [f, []]))
for (const e of unique) { indegree.set(e.to, (indegree.get(e.to) || 0) + 1); if (!e.typeOnly) adjacency.get(e.from).push(e.to) }
let index = 0
const stack = [], onStack = new Set(), indices = new Map(), low = new Map(), cycles = []
function connect(v) {
  indices.set(v, index); low.set(v, index++); stack.push(v); onStack.add(v)
  for (const w of adjacency.get(v)) {
    if (!indices.has(w)) { connect(w); low.set(v, Math.min(low.get(v), low.get(w))) }
    else if (onStack.has(w)) low.set(v, Math.min(low.get(v), indices.get(w)))
  }
  if (low.get(v) === indices.get(v)) {
    const component = []; let w
    do { w = stack.pop(); onStack.delete(w); component.push(w) } while (w !== v)
    if (component.length > 1) cycles.push(component)
  }
}
for (const f of files) if (!indices.has(f)) connect(f)
const schema = git('show', `${commit}:backend/prisma/schema.prisma`)
const result = { commit, generatedAt: new Date().toISOString(), method: 'TypeScript AST imports/exports; Vue script blocks; explicit type-only edges excluded from cycle search. No runtime call graph or HTTP inference.', metrics, fileCount: files.length, edgeCount: unique.length,
  prismaModels: [...schema.matchAll(/^model\s+(\w+)/gm)].map(m => m[1]),
  hotspots: [...indegree].sort((a,b) => b[1]-a[1]).slice(0,20), cycles,
  largestFiles: [...content].map(([file,s]) => ({file,lines:s.split('\n').length})).sort((a,b)=>b.lines-a.lines).slice(0,15), unresolved, edges: unique, external: [...external].sort((a,b)=>b[1]-a[1]) }
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify({ ...result, edges: undefined, external: undefined, unresolved: result.unresolved.length, prismaModels: result.prismaModels.length }, null, 2))
