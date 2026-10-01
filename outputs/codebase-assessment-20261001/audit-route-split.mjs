import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import ts from '../../backend/node_modules/typescript/lib/typescript.js'
const parse = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
const baseline = JSON.parse(fs.readFileSync('outputs/codebase-assessment-20261001/route-domain-baseline.json', 'utf8'))
const results = []
const normalize = text => text.replace(/^export\s+/, '').replaceAll('\r\n', '\n').replaceAll("import('../../lib/prisma.js')", "import('../lib/prisma.js')")
const nameOf = node => ts.isVariableStatement(node) ? node.declarationList.declarations.map(item => item.name.getText()).join(',') : node.name?.text
for (const item of baseline) {
  const domain = item.file === 'admin-finance' ? 'finance' : 'aftersale'
  const original = parse(item.file, execFileSync('git', ['show', `HEAD:backend/src/routes/${item.file}.ts`], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }))
  const beforeHelpers = new Map(original.statements.filter(node => !ts.isImportDeclaration(node) && !node.name?.text.startsWith('registerAdmin')).map(node => [nameOf(node), normalize(node.getText(original))]))
  const afterHelpers = new Map()
  const routes = new Map()
  for (const file of fs.readdirSync(`backend/src/routes/${domain}`)) {
    const source = parse(file, fs.readFileSync(path.join(`backend/src/routes/${domain}`, file), 'utf8'))
    for (const node of source.statements) {
      if (ts.isImportDeclaration(node)) continue
      if (ts.isFunctionDeclaration(node) && node.name?.text.startsWith('register')) {
        if (node.body.statements.length !== 1) throw new Error('注册函数包含额外逻辑')
        routes.set(node.name.text, node.body.statements[0].getText(source).replaceAll('\r\n', '\n'))
      } else {
        const name = nameOf(node)
        if (afterHelpers.has(name)) throw new Error(`重复声明：${name}`)
        afterHelpers.set(name, normalize(node.getText(source)))
      }
    }
  }
  const wrapper = parse(item.file, fs.readFileSync(`backend/src/routes/${item.file}.ts`, 'utf8'))
  const main = wrapper.statements.find(ts.isFunctionDeclaration)
  const order = main.body.statements.map(node => node.expression.expression.getText(wrapper))
  const routeChanges = item.routes.filter(route => routes.get(route.name) !== route.body.replaceAll('\r\n', '\n')).map(route => route.url)
  const helperChanges = [...beforeHelpers].filter(([name, text]) => afterHelpers.get(name) !== text).map(([name]) => name)
  const orderUnchanged = order.join(',') === item.routes.map(route => route.name).join(',')
  const result = { file: item.file, routesBefore: item.routes.length, routesAfter: routes.size, registrationOrderUnchanged: orderUnchanged, routeChanges, helpersBefore: beforeHelpers.size, helpersAfter: afterHelpers.size, helperChanges, normalizedRelocations: ['inline type import ../lib/prisma.js -> ../../lib/prisma.js', 'shared declaration export modifier'] }
  results.push(result)
  if (routeChanges.length || helperChanges.length || !orderUnchanged || routes.size !== item.routes.length || beforeHelpers.size !== afterHelpers.size) process.exitCode = 1
}
fs.writeFileSync('outputs/codebase-assessment-20261001/route-split-audit.json', JSON.stringify(results, null, 2) + '\n')
console.log(JSON.stringify(results, null, 2))
