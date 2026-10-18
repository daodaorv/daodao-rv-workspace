import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)

function success(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ code: 0, message: 'success', data }) } as Response
}

describe('众筹车型媒体控件', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'crowdfunding-admin' }))
  })

  it('使用稳定车型 ID 的文件上传控件，禁止手填 URL 或资产 ID', () => {
    const source = fs.readFileSync(
      path.resolve(import.meta.dirname, '../src/modules/crowdfunding/pages/CrowdfundingProjectReviewPage.vue'),
      'utf8'
    )
    expect(source).toContain('type="file"')
    expect(source).toContain('uploadCrowdfundingModelAsset')
    expect(source).not.toContain('placeholder="封面媒体资产 ID"')
    expect(source).not.toContain('相册媒体资产 ID，多个用逗号分隔')
  })

  it('媒体上传 API 将用途和稳定车型 ID 编码到业务路径', async () => {
    fetchMock.mockResolvedValueOnce(success({ assetId: 'asset-cover-1', purpose: 'cover' }))
    const { uploadCrowdfundingModelAsset } = await import('@/api/crowdfunding')
    await uploadCrowdfundingModelAsset('model/1', new File([Buffer.from('png')], 'cover.png', { type: 'image/png' }), 'cover')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/crowdfunding/models/model%2F1/assets/upload?purpose=cover'
    )
  })
})
