vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { saveFinanceProof } from '../src/services/cooperation-finance-media.js'
import { syncContract } from '../src/services/electronic-contract-service.js'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64')

function financeRequest() {
  return {
    user: { sub: 'actor-1' },
    file: vi.fn(async () => ({
      filename: 'proof.png',
      mimetype: 'image/png',
      file: { truncated: false },
      toBuffer: async () => png
    }))
  } as any
}

describe('合作财务与合同归档 OSS 媒体', () => {
  afterEach(() => memoryOss.clear())

  it('财务凭证只写私有 OSS 并创建账单资产引用', async () => {
    const created: any[] = []
    const references: any[] = []
    const app = {
      prisma: {
        $transaction: async (callback: any) => callback({
          $queryRaw: async () => [],
          cooperationBill: { findUnique: async () => ({ id: 'bill-1' }) },
          fileAsset: {
            count: async () => 0,
            create: async ({ data }: any) => {
              const row = { ...data, id: 'asset-1' }
              created.push(row)
              return row
            }
          },
          fileAssetReference: { create: async ({ data }: any) => { references.push(data); return data } }
        })
      }
    } as any

    const result = await saveFinanceProof(app, financeRequest(), 'bill-1')

    expect(result).toMatchObject({ id: 'asset-1', mimeType: 'image/png', size: png.length })
    expect(created[0]).toMatchObject({ storageProvider: 'oss', objectKey: expect.stringMatching(/^private\/finance\/bill-1\/evidence\//), path: expect.stringMatching(/^private\/finance\/bill-1\/evidence\//), url: '' })
    expect(references).toEqual([expect.objectContaining({ assetId: 'asset-1', ownerType: 'cooperation-bill', ownerId: 'bill-1', field: 'proofs', purpose: 'evidence', visibility: 'private' })])
    expect(memoryOss.keys()).toEqual([created[0].objectKey])
  })

  it('合同签署完成后归档 PDF 和证据到私有 OSS 并保存资产 ID', async () => {
    const contractId = 'contract-1'
    const pdf = Buffer.from('%PDF-1.7 signed')
    const evidence = Buffer.from('PK\x03\x04 evidence')
    const record: any = {
      id: contractId, applyNo: 'JZQ-1', status: 'pending', archiveStatus: 'pending', archiveAssetId: null, evidenceAssetId: null,
      businessType: 'rental', businessId: 'order-1', accountId: 'account-1', storeId: 'store-1', templateId: 'tpl', version: 1,
      title: '测试合同', contentHash: 'hash', signers: [{ email: 'signer@example.test' }], createdBy: 'admin-1', createdAt: new Date(), updatedAt: new Date()
    }
    const assets: any[] = []
    const refs: any[] = []
    const updates: any[] = []
    const db: any = {
      electronicContract: {
        findUniqueOrThrow: async () => record,
        updateMany: async () => ({ count: 1 }),
        update: async ({ data }: any) => { updates.push(data); Object.assign(record, data); return record }
      },
      electronicContractEvent: { updateMany: async () => ({ count: 1 }) },
      $transaction: async (callback: any) => callback({
        electronicContract: { update: async ({ data }: any) => { updates.push(data); Object.assign(record, data); return record } },
        fileAsset: { create: async ({ data }: any) => { const row = { ...data, id: `asset-${assets.length + 1}` }; assets.push(row); return row } },
        fileAssetReference: { create: async ({ data }: any) => { refs.push(data); return data } }
      })
    }
    const client: any = {
      status: async () => 'preserved',
      fileLink: async () => 'https://s.junziqian.com/contract.pdf',
      evidenceLink: async () => 'https://s.junziqian.com/evidence.zip'
    }
    const originalFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (url: URL | string) => new Response(String(url).endsWith('.pdf') ? pdf : evidence, { status: 200 })))

    try {
      const result = await syncContract(db, contractId, client)
      expect(result.archiveStatus).toBe('archived')
      expect(record.archiveAssetId).toBe(assets[0]?.id)
      expect(record.evidenceAssetId).toBe(assets[1]?.id)
      expect(assets.map(asset => asset.objectKey)).toEqual([
        expect.stringMatching(new RegExp(`^private/contracts/${contractId}/signed/`)),
        expect.stringMatching(new RegExp(`^private/contracts/${contractId}/evidence/`))
      ])
      expect(refs).toEqual(expect.arrayContaining([
        expect.objectContaining({ ownerType: 'electronic-contract', ownerId: contractId, field: 'archive', purpose: 'signed', visibility: 'private' }),
        expect.objectContaining({ ownerType: 'electronic-contract', ownerId: contractId, field: 'evidence', purpose: 'evidence', visibility: 'private' })
      ]))
      expect(memoryOss.keys()).toHaveLength(2)
    } finally {
      vi.stubGlobal('fetch', originalFetch)
    }
  })

  it('合同写库失败时补偿删除已上传的两个 OSS 对象', async () => {
    const record: any = {
      id: 'contract-db-failure', applyNo: 'JZQ-DB-FAIL', status: 'pending', archiveStatus: 'pending',
      businessType: 'rental', businessId: 'order-1', accountId: 'account-1', storeId: 'store-1', templateId: 'tpl', version: 1,
      title: '测试合同', contentHash: 'hash', signers: [{ email: 'signer@example.test' }], createdBy: 'admin-1', createdAt: new Date(), updatedAt: new Date()
    }
    const db: any = {
      electronicContract: {
        findUniqueOrThrow: async () => record,
        updateMany: async () => ({ count: 1 }),
        update: async ({ data }: any) => Object.assign(record, data)
      },
      electronicContractEvent: { updateMany: async () => ({ count: 1 }) },
      $transaction: async () => { throw new Error('database unavailable') }
    }
    const pdf = Buffer.from('%PDF-1.7 signed')
    const evidence = Buffer.from('PK\x03\x04 evidence')
    const client: any = { status: async () => 'preserved', fileLink: async () => 'https://s.junziqian.com/contract.pdf', evidenceLink: async () => 'https://s.junziqian.com/evidence.zip' }
    const originalFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (url: URL | string) => new Response(String(url).endsWith('.pdf') ? pdf : evidence, { status: 200 })))
    try {
      const result = await syncContract(db, record.id, client)
      expect(result.archiveStatus).toBe('failed')
      expect(memoryOss.keys()).toEqual([])
    } finally {
      vi.stubGlobal('fetch', originalFetch)
    }
  })
})
