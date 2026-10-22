export function assertMySqlDatabaseUrl(value: string): string {
  try {
    const url = new URL(value)
    const database = decodeURIComponent(url.pathname.slice(1))
    if (url.protocol !== 'mysql:' || !url.hostname || !database || database.includes('/')) throw new Error()
    return database
  } catch {
    throw new Error('请配置有效的 MySQL DATABASE_URL（必须指定数据库）')
  }
}

type DatabaseProbe = { $queryRaw: (query: TemplateStringsArray) => Promise<unknown> }

export async function verifyMySqlDatabase(client: DatabaseProbe, url: string) {
  const expected = assertMySqlDatabaseUrl(url)
  const rows = await client.$queryRaw`SELECT DATABASE() AS databaseName, VERSION() AS version` as Array<{ databaseName: string; version: string }>
  const identity = rows[0]
  if (identity?.databaseName !== expected) throw new Error('数据库身份不匹配，后端拒绝启动')
  const version = /^(\d+)\.(\d+)/.exec(identity.version)
  if (!version || /mariadb/i.test(identity.version) || Number(version[1]) < 8 || (Number(version[1]) === 8 && Number(version[2]) < 4)) {
    throw new Error('需要 MySQL 8.4 或更高版本，后端拒绝启动')
  }
  return identity
}
