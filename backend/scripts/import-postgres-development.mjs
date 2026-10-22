// 一次性转换开发数据；Docker 仅用于读取旧 PostgreSQL 和生成恢复点。
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import dotenv from 'dotenv'

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: resolve(backend, '.env'), quiet: true })
const target = new URL(process.env.DATABASE_URL || '')
const repairingTimestamps = process.argv.includes('--repair-timestamps')
const verifying = process.argv.includes('--verify') || repairingTimestamps
if (target.protocol !== 'mysql:' || !['127.0.0.1', 'localhost'].includes(target.hostname) || target.pathname !== '/daodao_dev') {
  throw new Error('只允许向本地 MySQL daodao_dev 迁移开发数据')
}
const mysqlBin = process.env.MYSQL_BIN || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe'
const q = s => `'${String(s).replaceAll('\\', '\\\\').replaceAll("'", "''").replaceAll('\0', '\\0')}'`
const id = s => '`' + s.replaceAll('`', '``') + '`'
const pgid = s => '"' + s.replaceAll('"', '""') + '"'
function mysql(sql) {
  const result = spawnSync(mysqlBin, ['--host=' + target.hostname, '--port=' + (target.port || '3306'), '--user=' + decodeURIComponent(target.username), '--database=daodao_dev', '--default-character-set=utf8mb4', '--batch', '--raw', '--skip-column-names'], {
    env: { ...process.env, MYSQL_PWD: decodeURIComponent(target.password) }, input: sql, maxBuffer: 256 * 1024 * 1024, windowsHide: true, encoding: 'utf8'
  })
  if (result.status !== 0) throw new Error('MySQL 转换失败：' + String(result.stderr).replace(/at row \d+[\s\S]*/, '（详情省略，避免输出业务数据）'))
  return result.stdout.replaceAll('\r\n', '\n').trim()
}
function pg(sql) {
  const result = spawnSync('docker', ['exec', '-i', 'daodao-postgres', 'psql', '-U', 'daodao', '-d', 'daodao_dev', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error('PostgreSQL 只读导出失败')
  return result.stdout.trim()
}
const tables = pg("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations' ORDER BY tablename;").split('\n').filter(Boolean)
const pgJsonColumns = pg("SELECT table_name || ':' || column_name FROM information_schema.columns WHERE table_schema='public' AND data_type='jsonb';").split('\n').filter(Boolean)
const nullCheck = pgJsonColumns.map(entry => {
  const [table, column] = entry.split(':')
  return `SELECT COUNT(*) AS n FROM ${pgid(table)} WHERE ${pgid(column)} = 'null'::jsonb`
}).join(' UNION ALL ')
if (nullCheck && Number(pg(`SELECT SUM(n) FROM (${nullCheck}) checks;`))) {
  throw new Error('源库包含 JSON literal null，当前转换器拒绝混淆 SQL NULL；请先扩展无损转换逻辑')
}
const source = {}
for (const table of tables) source[table] = JSON.parse(pg(`SELECT COALESCE(json_agg(t),'[]'::json) FROM ${pgid(table)} t;`))
const outDir = resolve(backend, 'storage/db-backups', 'mysql-conversion-' + new Date().toISOString().replaceAll(/[:.]/g, '-'))
mkdirSync(outDir, { recursive: true })
const backup = spawnSync('docker', ['exec', 'daodao-postgres', 'pg_dump', '-U', 'daodao', '-d', 'daodao_dev', '-Fc'], { maxBuffer: 256 * 1024 * 1024, windowsHide: true })
if (backup.status !== 0 || !backup.stdout.length) throw new Error('PostgreSQL 备份失败，停止迁移')
writeFileSync(resolve(outDir, 'daodao_dev.dump'), backup.stdout)
writeFileSync(resolve(outDir, 'source.json'), JSON.stringify(source))
const backupCheck = spawnSync('docker', ['exec', '-i', 'daodao-postgres', 'pg_restore', '--list'], { input: backup.stdout, windowsHide: true })
if (backupCheck.status !== 0) throw new Error('PostgreSQL 备份目录校验失败')
console.log('备份已创建且 pg_restore --list 通过；源表数：' + tables.length)
const schema = readFileSync(resolve(backend, 'prisma/schema.prisma'), 'utf8')
const jsonFields = new Set()
let model = ''
for (const line of schema.split('\n')) {
  const match = line.match(/^model (\w+) \{/)
  if (match) model = match[1]
  const field = line.match(/^\s+(\w+)\s+Json\??\s/)
  if (field) jsonFields.add(model + '.' + field[1])
}
const columns = {}
for (const table of tables) {
  columns[table] = mysql(`SELECT CONCAT(COLUMN_NAME, ':', DATA_TYPE) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=${q(table)} ORDER BY ORDINAL_POSITION;`).split('\n').filter(Boolean).map(line => line.split(':'))
  if (!columns[table].length) throw new Error('目标缺少表：' + table)
  if (!verifying && Number(mysql(`SELECT COUNT(*) FROM ${id(table)};`)) !== 0) throw new Error('目标表非空，禁止覆盖：' + table)
}
if (!process.argv.includes('--apply') && !verifying) {
  console.log('只读预检通过，添加 --apply 才会导入；恢复点：' + outDir)
  process.exit(0)
}
function sqlValue(table, column, type, value) {
  if (value === null || value === undefined) return 'NULL'
  if (jsonFields.has(table + '.' + column)) return q(JSON.stringify(value))
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value === 'number') return String(value)
  if (['datetime', 'timestamp'].includes(type)) {
    const date = String(value).replace(' ', 'T')
    return q(new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(date) ? date : date + 'Z').toISOString().slice(0, 23).replace('T', ' '))
  }
  return q(value)
}
const statements = ["SET time_zone='+00:00'; SET sql_mode='STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'; SET FOREIGN_KEY_CHECKS=0; START TRANSACTION;"]
for (const table of tables) {
  const rows = source[table]
  const cols = columns[table].filter(([name]) => name in (rows[0] || {}))
  for (let offset = 0; offset < rows.length; offset += 100) {
    statements.push(`INSERT INTO ${id(table)} (${cols.map(([name]) => id(name)).join(',')}) VALUES ` + rows.slice(offset, offset + 100).map(row => '(' + cols.map(([name, type]) => sqlValue(table, name, type, row[name])).join(',') + ')').join(',') + ';')
  }
}
statements.push('COMMIT; SET FOREIGN_KEY_CHECKS=1;')
if (!verifying) mysql(statements.join('\n'))
if (repairingTimestamps) {
  const updates = ["SET time_zone='+00:00'; START TRANSACTION;"]
  const primaryKeys = new Map()
  for (const line of mysql("SELECT CONCAT(TABLE_NAME, ':', COLUMN_NAME) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND CONSTRAINT_NAME='PRIMARY' ORDER BY TABLE_NAME, ORDINAL_POSITION;").split('\n').filter(Boolean)) {
    const [table, column] = line.split(':')
    primaryKeys.set(table.toLowerCase(), [...(primaryKeys.get(table.toLowerCase()) || []), column])
  }
  for (const table of tables) {
    const dates = columns[table].filter(([, type]) => ['datetime', 'timestamp'].includes(type))
    for (const row of source[table]) {
      if (!dates.length) continue
      const primary = primaryKeys.get(table.toLowerCase())
      if (!primary?.length) throw new Error('时间字段校正要求主键：' + table)
      updates.push(`UPDATE ${id(table)} SET ` + dates.map(([name, type]) => `${id(name)}=${sqlValue(table, name, type, row[name])}`).join(',') + ' WHERE ' + primary.map(name => `${id(name)}=${q(row[name])}`).join(' AND ') + ';')
    }
  }
  updates.push('COMMIT;')
  mysql(updates.join('\n'))
}
const checks = []
function normalized(table, row) {
  const result = {}
  for (const [name, type] of columns[table]) {
    let value = row[name]
    if (value != null && ['datetime', 'timestamp'].includes(type)) {
      const date = String(value).replace(' ', 'T')
      value = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(date) ? date : date + 'Z').toISOString()
    }
    if (value != null && type === 'tinyint') value = Boolean(value)
    result[name] = value
  }
  return result
}
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value)
}
for (const table of tables) {
  const count = Number(mysql(`SELECT COUNT(*) FROM ${id(table)};`))
  if (count !== source[table].length) throw new Error('迁移行数不符：' + table)
  const expression = columns[table].flatMap(([name]) => [q(name), id(name)]).join(',')
  const migrated = mysql(`SET time_zone='+00:00'; SELECT JSON_OBJECT(${expression}) FROM ${id(table)};`).split('\n').filter(Boolean).map(line => JSON.parse(line))
  const hashes = rows => rows.map(row => createHash('sha256').update(canonical(normalized(table, row))).digest('hex')).sort()
  const sourceHash = hashes(source[table])
  const migratedHash = hashes(migrated)
  if (JSON.stringify(sourceHash) !== JSON.stringify(migratedHash)) {
    const mismatches = new Set()
    for (const row of source[table]) {
      const a = normalized(table, row)
      const b = normalized(table, migrated.find(r => r.id === row.id) || {})
      for (const key of Object.keys(a)) if (canonical(a[key]) !== canonical(b[key])) mismatches.add(key)
    }
    throw new Error('迁移字段校验不符：' + table + ' 字段：' + [...mismatches].join(','))
  }
  checks.push({ table, rows: count, rowHashesVerified: true })
}
const fkChecks = mysql("SELECT CONCAT(TABLE_NAME, ':', COLUMN_NAME, ':', REFERENCED_TABLE_NAME, ':', REFERENCED_COLUMN_NAME) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL;").split('\n').filter(Boolean)
for (const fk of fkChecks) {
  const [table, col, referenced, refcol] = fk.split(':')
  const count = Number(mysql(`SELECT COUNT(*) FROM ${id(table)} c LEFT JOIN ${id(referenced)} p ON c.${id(col)}=p.${id(refcol)} WHERE c.${id(col)} IS NOT NULL AND p.${id(refcol)} IS NULL;`))
  if (count) throw new Error('迁移后外键孤儿：' + table + '.' + col)
}
writeFileSync(resolve(outDir, 'verification.json'), JSON.stringify({ source: 'postgresql.daodao_dev', target: 'mysql.daodao_dev', sha256: createHash('sha256').update(backup.stdout).digest('hex'), checks, foreignKeysChecked: fkChecks.length }, null, 2))
console.log('开发数据迁移通过：' + checks.length + ' 表，' + checks.reduce((n, c) => n + c.rows, 0) + ' 行；外键校验：' + fkChecks.length + '。恢复点：' + outDir)
