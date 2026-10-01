export function aggregateCoverage(files) {
  return Object.fromEntries(['lines', 'statements', 'functions', 'branches'].map(metric => {
    const total = files.reduce((sum, file) => sum + file[metric].total, 0)
    const covered = files.reduce((sum, file) => sum + file[metric].covered, 0)
    return [metric, { total, covered, pct: total ? Math.round(covered / total * 10000) / 100 : null }]
  }))
}

export function coverageScopes(summary) {
  const entries = Object.entries(summary).filter(([path]) => path !== 'total').map(([path, coverage]) => [path.replaceAll('\\', '/'), coverage])
  const definitions = {
    finance: path => /\/src\/modules\/finance\/.*\.ts$|\/src\/api\/(finance|cooperation-finance)\.ts$/.test(path),
    aftersale: path => /\/src\/modules\/aftersale\/.*\.ts$|\/src\/api\/aftersale\.ts$/.test(path),
    orders: path => /\/src\/modules\/orders\/.*\.ts$|\/src\/api\/(orders|sales-orders)\.ts$/.test(path),
    vehicles: path => /\/src\/modules\/vehicles\/.*\.ts$|\/src\/api\/vehicles\.ts$/.test(path),
    session: path => /\/src\/(api\/(http|auth)|stores\/(auth|session)|router\/permission)\.ts$/.test(path),
    contractsAndSystem: path => /\/src\/modules\/system\/.*\.ts$|\/src\/api\/system\.ts$/.test(path)
  }
  return Object.fromEntries(Object.entries(definitions).map(([name, matches]) => {
    const selected = entries.filter(([path]) => matches(path) && !path.endsWith('.d.ts'))
    return [name, { files: selected.map(([path]) => path), metrics: aggregateCoverage(selected.map(([, data]) => data)) }]
  }))
}

export function checkCoverage(scopes, minimumLines = 60, minimumBranches = 40) {
  return Object.entries(scopes).flatMap(([name, scope]) => {
    const failures = []
    if (!scope.files.length || scope.metrics.lines.pct === null) failures.push(`${name}: 缺少可执行源码覆盖证据`)
    if (scope.metrics.lines.pct !== null && scope.metrics.lines.pct < minimumLines) failures.push(`${name}: 行覆盖率 ${scope.metrics.lines.pct}% < ${minimumLines}%`)
    if (scope.metrics.branches.pct !== null && scope.metrics.branches.pct < minimumBranches) failures.push(`${name}: 分支覆盖率 ${scope.metrics.branches.pct}% < ${minimumBranches}%`)
    return failures
  })
}
