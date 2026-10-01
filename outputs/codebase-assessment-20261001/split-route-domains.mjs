import fs from 'node:fs'
import path from 'node:path'
import ts from '../../backend/node_modules/typescript/lib/typescript.js'

const specs = [
  { file: 'admin-finance', directory: 'finance', register: 'registerAdminFinanceRoutes', classify(url) {
    if (url.includes('operating-report')) return 'operating-report'
    if (url.includes('invite-reward')) return 'invite-rewards'
    if (url.includes('channel-callback')) return 'channel-callbacks'
    for (const name of ['payments', 'refunds', 'guarantees', 'wallet-transactions', 'reconciliation']) if (url.includes(`/${name}`)) return name
    throw new Error(`未分类财务路由：${url}`)
  } },
  { file: 'admin-order-aftersale', directory: 'aftersale', register: 'registerAdminOrderAftersaleRoutes', classify(url) {
    if (url.includes('renewals')) return 'renewals'
    if (url.includes('vendor-settlement')) return 'vendor-settlements'
    if (url.includes('/resolution')) return 'resolutions'
    if (url.includes('/expenses')) return 'expenses'
    if (url.includes('/reconciliation')) return 'reconciliation'
    return 'incidents'
  } }
]
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed })
const plans = []
for (const spec of specs) {
  const file = path.resolve(`backend/src/routes/${spec.file}.ts`)
  const program = ts.createProgram([file], { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, noResolve: true, skipLibCheck: true })
  const source = program.getSourceFile(file)
  const checker = program.getTypeChecker()
  const text = source.text
  const main = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === spec.register)
  if (!main?.body) throw new Error(`注册函数缺失：${file}`)
  const imports = source.statements.filter(ts.isImportDeclaration)
  const helpers = source.statements.filter(node => !ts.isImportDeclaration(node) && node !== main)
  const helperSet = new Set(helpers)
  function referencedUnits(node) {
    const found = new Set()
    function visit(child) {
      if (ts.isIdentifier(child)) {
        const symbol = checker.getSymbolAtLocation(child)
        for (const declaration of symbol?.declarations ?? []) {
          let top = declaration
          while (top.parent && top.parent !== source) top = top.parent
          if (helperSet.has(top) || imports.includes(top)) found.add(top)
        }
      }
      ts.forEachChild(child, visit)
    }
    visit(node)
    return found
  }
  const dependencies = new Map(helpers.map(node => [node, referencedUnits(node)]))
  const routes = main.body.statements.map((node, index) => {
    if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression) || !ts.isPropertyAccessExpression(node.expression.expression)) throw new Error('存在非路由注册语句，停止机械拆分')
    const call = node.expression
    if (call.expression.expression.getText(source) !== 'app' || !ts.isStringLiteral(call.arguments[0])) throw new Error('存在动态路由，停止拆分')
    const url = call.arguments[0].text
    const domain = spec.classify(url)
    const words = `${spec.directory}-${call.expression.name.text}-${url.replace(/:([\w]+)/g, 'by-$1')}`.split(/[^A-Za-z0-9]+/).filter(Boolean)
    const name = 'register' + words.map(word => word[0].toUpperCase() + word.slice(1)).join('') + 'Route'
    return { node, index, url, domain, name, method: call.expression.name.text, dependencies: referencedUnits(node) }
  })
  if (new Set(routes.map(item => item.name)).size !== routes.length) throw new Error('注册函数重名')
  const owners = new Map(helpers.map(node => [node, new Set()]))
  function own(node, domain, visited = new Set()) {
    if (!helperSet.has(node) || visited.has(node)) return
    visited.add(node)
    owners.get(node).add(domain)
    for (const dependency of dependencies.get(node)) own(dependency, domain, visited)
  }
  for (const route of routes) for (const node of route.dependencies) own(node, route.domain)
  const locations = new Map()
  for (const helper of helpers) {
    const domains = owners.get(helper)
    if (!domains.size) throw new Error(`发现未引用声明，需人工审查：${helper.getText(source).slice(0, 100)}`)
    locations.set(helper, domains.size === 1 ? [...domains][0] : 'shared')
  }
  function namesOf(node) {
    if (ts.isVariableStatement(node)) return node.declarationList.declarations.map(item => item.name.getText(source))
    if (node.name) return [node.name.text]
    throw new Error('未支持的顶层声明')
  }
  function importedBindings(nodes) {
    const used = new Set()
    function visit(node) {
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node)
        for (const declaration of symbol?.declarations ?? []) {
          if (ts.isImportSpecifier(declaration) || ts.isNamespaceImport(declaration) || ts.isImportClause(declaration)) used.add(declaration)
        }
      }
      ts.forEachChild(node, visit)
    }
    for (const node of nodes) visit(node)
    return imports.flatMap(node => {
      const clause = node.importClause
      if (!clause) throw new Error('存在副作用导入，需人工审查')
      const defaultName = clause.name && used.has(clause) ? clause.name : undefined
      let bindings
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        const elements = clause.namedBindings.elements.filter(item => used.has(item))
        if (elements.length) bindings = ts.factory.updateNamedImports(clause.namedBindings, elements)
      } else if (clause.namedBindings && used.has(clause.namedBindings)) bindings = clause.namedBindings
      if (!defaultName && !bindings) return []
      const module = node.moduleSpecifier.text
      const relocated = module.startsWith('.') ? `../${module}` : module
      const updated = ts.factory.updateImportDeclaration(node, node.modifiers, ts.factory.updateImportClause(clause, clause.isTypeOnly, defaultName, bindings), ts.factory.createStringLiteral(relocated), node.attributes)
      return [printer.printNode(ts.EmitHint.Unspecified, updated, source)]
    })
  }
  const outputs = new Map()
  const domains = new Set([...locations.values(), ...routes.map(item => item.domain)])
  for (const domain of domains) {
    const localHelpers = helpers.filter(node => locations.get(node) === domain)
    const localRoutes = routes.filter(route => route.domain === domain)
    const nodes = [...localHelpers, ...localRoutes.map(route => route.node)]
    const externalHelpers = new Map()
    for (const node of nodes) for (const dependency of referencedUnits(node)) {
      if (helperSet.has(dependency) && locations.get(dependency) !== domain) {
        const location = locations.get(dependency)
        if (!externalHelpers.has(location)) externalHelpers.set(location, new Map())
        for (const name of namesOf(dependency)) externalHelpers.get(location).set(name, ts.isTypeAliasDeclaration(dependency))
      }
    }
    const importLines = importedBindings(nodes)
    // Route wrapper signatures use FastifyInstance even if the original callback body did not.
    if (localRoutes.length && !importLines.some(line => line.includes('FastifyInstance'))) importLines.unshift("import type { FastifyInstance } from 'fastify'")
    for (const [location, names] of externalHelpers) importLines.push(`import { ${[...names].map(([name, isType]) => `${isType ? 'type ' : ''}${name}`).join(', ')} } from './${location}.js'`)
    const helperText = localHelpers.map(node => {
      const raw = node.getFullText(source)
      const content = raw.trim()
      if (domain !== 'shared') return content
      const offset = node.getStart(source) - node.getFullStart() - (raw.length - raw.trimStart().length)
      return content.slice(0, offset) + 'export ' + content.slice(offset)
    }).join('\n\n')
    const routeText = localRoutes.map(route => `export function ${route.name}(app: FastifyInstance) {\n${route.node.getFullText(source)}\n}`).join('\n\n')
    outputs.set(domain, [...importLines, '', helperText, '', routeText, ''].join('\n'))
  }
  const mainImports = [...Map.groupBy(routes, route => route.domain)].map(([domain, list]) => `import { ${list.map(route => route.name).join(', ')} } from './${spec.directory}/${domain}.js'`)
  const wrapper = `import type { FastifyInstance } from 'fastify'\n${mainImports.join('\n')}\n\nexport async function ${spec.register}(app: FastifyInstance) {\n${routes.map(route => `  ${route.name}(app)`).join('\n')}\n}\n`
  plans.push({ spec, file, text, outputs, wrapper, routes })
}
console.log(JSON.stringify(plans.map(plan => ({ file: plan.spec.file, routes: plan.routes.length, modules: [...plan.outputs].map(([name, content]) => ({ name, lines: content.split('\n').length })) })), null, 2))
if (process.argv.includes('--apply')) {
  for (const plan of plans) {
    if (fs.readFileSync(plan.file, 'utf8') !== plan.text || fs.existsSync(path.join(path.dirname(plan.file), plan.spec.directory))) throw new Error('当前文件或目录状态已变化，停止覆盖')
  }
  for (const plan of plans) {
    const directory = path.join(path.dirname(plan.file), plan.spec.directory)
    fs.mkdirSync(directory)
    for (const [name, content] of plan.outputs) fs.writeFileSync(path.join(directory, `${name}.ts`), content)
    fs.writeFileSync(plan.file, plan.wrapper)
  }
  fs.writeFileSync('outputs/codebase-assessment-20261001/route-domain-baseline.json', JSON.stringify(plans.map(plan => ({ file: plan.spec.file, routes: plan.routes.map(route => ({ domain: route.domain, name: route.name, method: route.method, url: route.url, body: route.node.getText(plan.routes[0].node.getSourceFile()) })) })), null, 2))
}
