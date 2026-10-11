import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)

function success(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ code: 0, message: 'success', data }) } as Response
}

describe('售后费用 PDF 媒体控件', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'admin-token' }))
  })

  it('专用上传控件校验 PDF MIME 与魔数，并使用延后上传队列', () => {
    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, '../src/modules/aftersale/components/AftersaleAssetUploader.vue'),
      'utf8'
    )
    const page = fs.readFileSync(
      path.resolve(import.meta.dirname, '../src/modules/aftersale/pages/AdminAftersalePage.vue'),
      'utf8'
    )
    expect(source).toContain('pdfOnly')
    expect(source).toContain("application/pdf")
    expect(source).toContain("%PDF-")
    expect(page).toContain('defer-upload')
    expect(page).toContain('uploadAdminIncidentExpenseAsset')
    expect(page).toContain("'invoice'")
  })

  it('费用上传 API 固定使用 stable expense ID 与 invoice purpose', async () => {
    fetchMock.mockResolvedValueOnce(success({ id: 'asset-expense-1', mimeType: 'application/pdf' }))
    const { uploadAdminIncidentExpenseAsset } = await import('@/api/aftersale')
    await uploadAdminIncidentExpenseAsset('expense/1', new File([Buffer.from('%PDF-1.7\n%%EOF')], 'invoice.pdf', { type: 'application/pdf' }))
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/orders/incidents/expenses/expense%2F1/assets/upload?purpose=invoice'
    )
  })
})
