import { describe, expect, it } from 'vitest'
import { assertMySqlDatabaseUrl, verifyMySqlDatabase } from '../src/lib/mysql-database-readiness.js'

describe('本地 MySQL 启动门禁', () => {
  it('拒绝缺失、非 MySQL 和缺失库名的连接，不回显凭据', () => {
    for (const value of ['', 'postgresql://user:private@localhost/db', 'mysql://user:private@localhost/']) {
      expect(() => assertMySqlDatabaseUrl(value)).toThrow('请配置有效的 MySQL DATABASE_URL（必须指定数据库）')
    }
    expect(assertMySqlDatabaseUrl('mysql://user:private@127.0.0.1:3307/daodao_dev')).toBe('daodao_dev')
  })

  it('连接身份或版本不符时阻止启动', async () => {
    const url = 'mysql://user:private@127.0.0.1:3307/daodao_dev'
    const client = (databaseName: string, version: string) => ({ $queryRaw: async () => [{ databaseName, version }] })
    await expect(verifyMySqlDatabase(client('other', '8.4.9'), url)).rejects.toThrow('数据库身份不匹配')
    await expect(verifyMySqlDatabase(client('daodao_dev', '5.7.44'), url)).rejects.toThrow('需要 MySQL 8.4 或更高版本')
    await expect(verifyMySqlDatabase(client('daodao_dev', '10.11.0-MariaDB'), url)).rejects.toThrow('需要 MySQL 8.4 或更高版本')
    await expect(verifyMySqlDatabase(client('daodao_dev', '8.4.9'), url)).resolves.toMatchObject({ version: '8.4.9' })
  })
})
