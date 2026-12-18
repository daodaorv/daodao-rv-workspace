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
const normalize = sql => sql.trim().replace(/\s+/g, ' ').replace(/\s*([(),])\s*/g, '$1').toLowerCase()

async function readNativeDdl(client, table) {
  // Only called with the fixed table names above. SHOW CREATE TABLE returns
  // full index columns (including prefixes) and FK targets and actions.
  const [row] = await client.$queryRawUnsafe(`SHOW CREATE TABLE ${quote(table)}`)
  const definition = row?.['Create Table'] ?? row?.f1
  if (typeof definition !== 'string') throw new Error(`missing native DDL for ${table}`)
  return new Set(definition.split('\n').map(line => normalize(line.trim().replace(/,$/, ''))))
}

export async function assertNoUnexpectedMysqlDrift({ status, sql, readDdl }) {
  if (status === 0) return
  if (status !== 2) throw new Error(`Prisma schema diff failed with exit code ${status}`)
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
    const native = await readDdl(table)
    if (!native.has(normalize(`${options}KEY ${quote(name)} (${columns})`))) continue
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
    const native = await readDdl(table)
    if (!native.has(normalize(`CONSTRAINT ${quote(nativeName)} ${reference}`))) continue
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
  const native = new Map()
  const readDdl = async table => {
    if (!native.has(table)) native.set(table, await readNativeDdl(client, table))
    return native.get(table)
  }
  await assertNoUnexpectedMysqlDrift({
    status: diff.status,
    sql: diff.stdout,
    readDdl
  })

  // Prisma can omit both directions for these indexes on Windows. In that
  // case, compare the live definitions to DDL rendered from the target alone.
  const unreflectedIndexes = reflectedIndexes.filter(([, name]) => !diff.stdout.includes(quote(name)))
  if (unreflectedIndexes.length > 0) {
    const target = renderDiff(['--from-empty'], [])
    if (target.status !== 0) throw new Error(`Prisma target DDL failed with exit code ${target.status}`)
    for (const [table, name, fields, unique] of unreflectedIndexes) {
      const columns = quotedList(fields)
      const options = unique ? 'UNIQUE ' : ''
      const nativeIndex = normalize(`${options}KEY ${quote(name)} (${columns})`)
      if (!(await readDdl(table)).has(nativeIndex)) continue
      const targetTable = target.stdout.split(';').find(statement =>
        normalize(statement.replace(/^\s*--[^\n]*$/gm, '')).startsWith(normalize(`CREATE TABLE ${quote(table)}(`))
      )
      const targetIndex = normalize(`${options}INDEX ${quote(name)} (${columns})`)
      if (!targetTable?.split('\n').some(line => normalize(line.trim().replace(/,$/, '')) === targetIndex)) {
        throw new Error(`unexpected MySQL schema drift: target does not retain index ${name} on ${table}`)
      }
    }
  }
  console.log('[w0-migrations] schema drift gate passed (native MySQL reflection and listed legacy tables accounted for)')
}
