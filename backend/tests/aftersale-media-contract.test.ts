import { sealSystemConfig } from '../src/services/system-settings-service.js'
import { describe, expect, it, vi } from 'vitest'
import { bindAftersalePrivateAssets } from '../src/routes/aftersale/shared.js'
import { buildAftersaleExpenseMediaDescriptor, validateAftersaleExpensePdf } from '../src/routes/aftersale/expenses.js'

describe('售后媒体资产契约', () => {
  it('只绑定 private/aftersale OSS 资产并创建引用', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 })
    const tx = {
      fileAsset: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'asset-a', objectKey: 'private/aftersale/incident-1/evidence/a.jpg' },
          { id: 'asset-b', objectKey: 'private/aftersale/incident-1/evidence/b.jpg' }
        ])
      },
      fileAssetReference: { createMany }
    } as any

    await expect(bindAftersalePrivateAssets(tx, ['asset-a', 'asset-b', 'asset-a'], 'order_incident_report', 'incident-1', 'imageAssetIds', 'evidence')).resolves.toEqual(['asset-a', 'asset-b'])
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: [
        expect.objectContaining({ assetId: 'asset-a', ownerId: 'incident-1', visibility: 'private' }),
        expect.objectContaining({ assetId: 'asset-b', ownerId: 'incident-1', visibility: 'private' })
      ]
    }))
  })

  it('拒绝不存在或非 OSS 资产', async () => {
    const tx = {
      fileAsset: { findMany: vi.fn().mockResolvedValue([]) },
      fileAssetReference: { createMany: vi.fn() }
    } as any

    await expect(bindAftersalePrivateAssets(tx, ['https://example.invalid/proof.jpg'], 'order_incident_expense', 'expense-1', 'assetIds', 'invoice')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('拒绝将另一个售后实体目录的资产绑定到当前记录', async () => {
    const tx = {
      systemConfig: { findUnique: vi.fn().mockResolvedValue(null) },
      fileAsset: {
        findMany: vi.fn().mockResolvedValue([{ id: 'asset-a', objectKey: 'private/aftersale/incident-2/evidence/a.jpg' }])
      },
      fileAssetReference: { createMany: vi.fn() }
    } as any
    await expect(bindAftersalePrivateAssets(tx, ['asset-a'], 'order_incident_report', 'incident-1', 'imageAssetIds', 'evidence')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('按 OSS 配置前缀绑定售后资产，而不是把带前缀的合法 key 当成无效', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 })
    const findMany = vi.fn().mockResolvedValue([{ id: 'asset-a', objectKey: 'tenant-a/private/aftersale/incident-1/evidence/a.jpg' }])
    const tx = {
      systemConfig: { findUnique: vi.fn().mockResolvedValue({ value: sealSystemConfig('oss', {
        enabled: true,
        endpoint: 'https://oss.example.invalid',
        region: 'cn-shenzhen',
        bucket: 'bucket',
        accessKeyId: 'key',
        accessKeySecret: 'secret',
        pathPrefix: 'tenant-a'
      }) }) },
      fileAsset: { findMany },
      fileAssetReference: { createMany }
    } as any

    await expect(bindAftersalePrivateAssets(tx, ['asset-a'], 'order_incident_report', 'incident-1', 'imageAssetIds', 'evidence')).resolves.toEqual(['asset-a'])
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ objectKey: { startsWith: 'tenant-a/private/aftersale/' } })
    }))
    expect(createMany).toHaveBeenCalledOnce()
  })

  it('费用凭证只接受真实 PDF 魔数并返回业务稳定目录描述', () => {
    expect(() => validateAftersaleExpensePdf('image/png', Buffer.from('%PDF-1.7'))).toThrow('费用凭证只支持 PDF')
    expect(() => validateAftersaleExpensePdf('application/pdf', Buffer.from('not-a-pdf'))).toThrow('费用凭证内容不是有效 PDF')
    expect(validateAftersaleExpensePdf('application/pdf', Buffer.from('%PDF-1.7\n%%EOF'))).toEqual({
      mimeType: 'application/pdf'
    })
    expect(buildAftersaleExpenseMediaDescriptor('expense_abc', 'invoice')).toEqual({
      domain: 'aftersale',
      entityId: 'expense_abc',
      purpose: 'invoice',
      visibility: 'private'
    })
    expect(() => buildAftersaleExpenseMediaDescriptor('expense/abc', 'evidence')).toThrow('费用凭证业务 ID 无效')
  })

  it.each(['invoice', 'settlement', 'transfer-proof'] as const)('允许售后财务用途 %s 绑定精确私有 OSS 资产', async (purpose) => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 })
    const tx = {
      fileAsset: {
        findMany: vi.fn().mockResolvedValue([{ id: 'asset-finance', objectKey: `private/aftersale/record-1/${purpose}/proof.pdf` }])
      },
      fileAssetReference: { createMany }
    } as any

    await expect(bindAftersalePrivateAssets(tx, ['asset-finance'], 'order_incident_expense', 'record-1', 'assetIds', purpose)).resolves.toEqual(['asset-finance'])
    expect(createMany).toHaveBeenCalledWith(expect.objectContaining({ data: [expect.objectContaining({ purpose })] }))
  })
})
