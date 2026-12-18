import { spawnSync } from 'node:child_process'

const reflectedIndexes = [
  ['BusinessOnlinePayment', 'BusinessOnlinePayment_paymentNo_key', ['paymentNo'], true],
  ['BusinessOnlinePayment', 'BusinessOnlinePayment_businessType_businessId_createdAt_idx', ['businessType', 'businessId', 'createdAt']]
]

// Unnamed inline constraints use MySQL's <table>_ibfk_1 name. Prisma expects
// its own name and on Windows can also report a drop/add due to table casing.
const reflectedForeignKeys = [
  ['HandoffDiscountRequest', ['lineId'], 'HandoffServiceLine', ['id'], 'RESTRICT'],
  ['HandoffPayerDiscount', ['partnerId'], 'CooperationPartner', ['id'], 'RESTRICT'],
  ['StaffHeadquartersRoleGrant', ['accountId'], 'Account', ['id'], 'CASCADE'],
  ['StaffStoreRoleGrant', ['accountId', 'storeId'], 'StaffStoreBinding', ['accountId', 'storeId'], 'CASCADE'],
  ['StaticParkingVehicle', ['applicationId'], 'StaticParkingApplication', ['id'], 'RESTRICT', true]
]

// Legacy tables are absent from the datamodel. Their removal is a separate
// migration. Only these named table drops and their known outbound FKs qualify.
const retiredCrowdfunding = {
  CrowdfundingIncomeRecord: ['accountId', 'listingId', 'projectId'],
  CrowdfundingIncomeWithdrawal: ['accountId'],
  CrowdfundingModel: [],
  CrowdfundingProject: ['initiatorId', 'modelId', 'reviewedById'],
  CrowdfundingShareListing: ['buyerId', 'projectId', 'sellerId', 'subscriptionId'],
  CrowdfundingSubscription: ['accountId', 'projectId']
}

const quote = name => `\`${name}\``
const quotedList = names => names.map(quote).join(', ')
function normalizer(lowerCaseTableNames) {
  return sql => sql.trim().replace(/\s+/g, ' ').replace(/\s*([(),])\s*/g, '$1')
    .split(/(`[^`]*`)/).map((part, index, parts) => {
      // These positions identify tables in the Prisma and SHOW CREATE forms
      // matched below. Index, constraint and column names are case-insensitive.
      const isTable = index % 2 === 1 && /\b(?:(?:alter|create|drop) table|on|references) $/i.test(parts[index - 1])
      return isTable && lowerCaseTableNames === 0 ? part : part.toLowerCase()
    }).join('')
}

async function readNativeDdl(client, table, lowerCaseTableNames) {
  const tables = await client.$queryRaw`
    SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME = ${table}
  `
  const actual = tables.find(({ name }) =>
    lowerCaseTableNames === 0 ? name === table : name.toLowerCase() === table.toLowerCase()
  )
  if (!actual) return []
  // Only called with the fixed table names above. SHOW CREATE TABLE returns
  // full index columns (including prefixes) and FK targets and actions.
  const [row] = await client.$queryRawUnsafe(`SHOW CREATE TABLE ${quote(table)}`)
  const definition = row?.['Create Table'] ?? row?.f1
  if (typeof definition !== 'string') throw new Error(`missing native DDL for ${table}`)
  return definition.split('\n')
}

const ddlLines = (lines, normalize) => lines.map(line => normalize(line.trim().replace(/,$/, '')))

export async function assertNoUnexpectedMysqlDrift({ status, sql, readDdl, lowerCaseTableNames = 1 }) {
  if (status === 0) return
  if (status !== 2) throw new Error(`Prisma schema diff failed with exit code ${status}`)
  const normalize = normalizer(lowerCaseTableNames)
  const pending = new Map(sql.replace(/^\s*--[^\n]*$/gm, '').split(';').map(statement => [normalize(statement), statement.trim()]))
  pending.delete('')
  if (pending.size === 0) throw new Error('Prisma reported drift without SQL statements')

  for (const [table, name, fields, unique] of reflectedIndexes) {
    const columns = quotedList(fields)
    const options = unique ? 'UNIQUE ' : ''
    const drop = normalize(`DROP INDEX ${quote(name)} ON ${quote(table)}`)
    const create = normalize(`CREATE ${options}INDEX ${quote(name)} ON ${quote(table)}(${columns})`)
    // Prisma emits CREATE from the target model. Native DDL alone cannot
    // distinguish reflection from an index intentionally removed in the target.
    if (!pending.has(create)) continue
    const native = ddlLines([...await readDdl(table)], normalize)
    if (!native.includes(normalize(`${options}KEY ${quote(name)} (${columns})`))) continue
    pending.delete(drop)
    pending.delete(create)
  }

  for (const [table, fields, target, targetFields, onDelete, named] of reflectedForeignKeys) {
    const expectedName = `${table}_${fields.join('_')}_fkey`
    const nativeName = named ? expectedName : `${table}_ibfk_1`
    const reference = `FOREIGN KEY (${quotedList(fields)}) REFERENCES ${quote(target)} (${quotedList(targetFields)}) ON DELETE ${onDelete} ON UPDATE CASCADE`
    const drop = normalize(`ALTER TABLE ${quote(table)} DROP FOREIGN KEY ${quote(nativeName)}`)
    const add = normalize(`ALTER TABLE ${quote(table)} ADD CONSTRAINT ${quote(expectedName)} ${reference}`)
    if (!pending.has(add)) continue
    const native = ddlLines([...await readDdl(table)], normalize)
    if (!native.includes(normalize(`CONSTRAINT ${quote(nativeName)} ${reference}`))) continue
    pending.delete(drop)
    pending.delete(add)
  }

  for (const [table, fields] of Object.entries(retiredCrowdfunding)) {
    if (!pending.delete(normalize(`DROP TABLE ${quote(table)}`))) continue
    for (const field of fields) {
      pending.delete(normalize(`ALTER TABLE ${quote(table)} DROP FOREIGN KEY ${quote(`${table}_${field}_fkey`)}`))
    }
  }
  if (pending.size > 0) throw new Error(`unexpected MySQL schema drift:\n${[...pending.values()].join(';\n')}\n`)
}

export async function assertMatchingMysqlIndexes({ target, readDdl, lowerCaseTableNames = 1 }) {
  const normalize = normalizer(lowerCaseTableNames)
  const statements = target.replace(/^\s*--[^\n]*$/gm, '').split(';')
  for (const [table, name] of reflectedIndexes) {
    const tablePrefix = normalize(`CREATE TABLE ${quote(table)}(`)
    const targetTable = statements.find(statement => normalize(statement).startsWith(tablePrefix))
    const indexName = normalize(quote(name))
    const readIndex = lines => ddlLines(lines, normalize)
      .map(line => line.replace(/^(unique |fulltext |spatial )?key /, '$1index '))
      .find(line => /^(unique |fulltext |spatial )?index /.test(line) &&
        line.slice(line.indexOf('index ') + 6).startsWith(indexName + '('))
    const liveIndex = readIndex(await readDdl(table))
    const targetIndex = readIndex(targetTable?.split('\n') ?? [])
    if (liveIndex !== targetIndex) {
      throw new Error(`unexpected MySQL schema drift: index ${name} on ${table} differs between MySQL and the target`)
    }
  }
}

export async function verifyMysqlMigrationDrift(deploy, client) {
  const [prisma] = deploy.args
  const schema = 'prisma/schema.prisma'
  const renderDiff = (from, options) => {
    const result = spawnSync(deploy.command, [
      prisma, 'migrate', 'diff', ...from, '--to-schema-datamodel', schema, '--script', ...options
    ], { cwd: deploy.cwd, env: deploy.env, encoding: 'utf8', windowsHide: true })
    if (result.error) throw result.error
    if (result.stderr) process.stderr.write(result.stderr)
    return result
  }
  const diff = renderDiff(['--from-schema-datasource', schema], ['--exit-code'])
  const [server] = await client.$queryRaw`SELECT @@lower_case_table_names AS tableNameMode`
  const lowerCaseTableNames = Number(server?.tableNameMode)
  if (![0, 1, 2].includes(lowerCaseTableNames)) throw new Error('could not read MySQL table name case mode')
  const native = new Map()
  const readDdl = async table => {
    if (!native.has(table)) native.set(table, await readNativeDdl(client, table, lowerCaseTableNames))
    return native.get(table)
  }
  await assertNoUnexpectedMysqlDrift({
    status: diff.status,
    sql: diff.stdout,
    readDdl,
    lowerCaseTableNames
  })

  // Prisma can omit both directions for these indexes on Windows.
  const target = renderDiff(['--from-empty'], [])
  if (target.status !== 0) throw new Error(`Prisma target DDL failed with exit code ${target.status}`)
  await assertMatchingMysqlIndexes({ target: target.stdout, readDdl, lowerCaseTableNames })
  console.log('[w0-migrations] schema drift gate passed (native MySQL reflection and listed legacy tables accounted for)')
}
