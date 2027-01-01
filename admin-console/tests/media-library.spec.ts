import { setAccessToken } from '@/api/session'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const page = readFileSync(resolve(process.cwd(), 'src/modules/media/MediaLibraryPage.vue'), 'utf8')
const promotionPanel = readFileSync(resolve(process.cwd(), 'src/modules/media/MediaPromotionPanel.vue'), 'utf8')
const api = readFileSync(resolve(process.cwd(), 'src/api/media-library.ts'), 'utf8')
const fetchMock = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', fetchMock)

function success<T>(data: T) {
  return { ok: true, status: 200, json: async () => ({ code: 0, message: 'success', data }) } as Response
}

beforeEach(() => {
  fetchMock.mockReset()
  localStorage.clear()
  setAccessToken('media-token')
})

describe('媒体资源中心页面契约', () => {
  it('提供本地上传、OSS 目录、同步和删除保护入口', () => {
    expect(page).toContain('上传文件夹')
    expect(page).toContain('webkitdirectory')
    expect(page).toContain('webkitRelativePath')
    expect(page).toContain('目录索引已保留')
    expect(page).toContain('素材目录')
    expect(page).toContain('chooseFolder')
    expect(page).toContain('删除目录')
    expect(page).toContain('查看 OSS 目录')
    expect(page).toContain('同步 OSS')
    expect(page).toContain('checkMediaDeletion')
  })

  it('提供业务筛选、引用详情和已引用删除保护提示', () => {
    for (const label of ['业务域', '实体 ID', '用途', '可见性', '业务引用', '请先移除或替换下列引用']) {
      expect(page).toContain(label)
    }
    expect(page).toContain('listMediaAssetReferences')
    expect(page).toContain('deleteResult.blocked')
  })

  it('将媒体中心筛选参数传给现有列表和引用接口', () => {
    for (const parameter of ['domain', 'entityId', 'purpose', 'visibility', 'ownerType', 'ownerId']) {
      expect(api).toContain(`${parameter}?:`)
    }
    expect(api).toContain('/references')
  })

  it('请求业务筛选列表和单资产引用详情', async () => {
    fetchMock.mockResolvedValueOnce(success({ items: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
    fetchMock.mockResolvedValueOnce(success([]))
    const { listMediaAssets, listMediaAssetReferences } = await import('@/api/media-library')
    await listMediaAssets({ domain: 'community', entityId: 'post-1', purpose: 'gallery', visibility: 'public', ownerType: 'community_post', ownerId: 'post-1', page: 1, pageSize: 20 })
    await listMediaAssetReferences('asset/1')
    const listUrl = String(fetchMock.mock.calls[0]?.[0])
    expect(listUrl).toContain('domain=community')
    expect(listUrl).toContain('entityId=post-1')
    expect(listUrl).toContain('purpose=gallery')
    expect(listUrl).toContain('visibility=public')
    expect(listUrl).toContain('ownerType=community_post')
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/assets/asset%2F1/references')
  })

  it('媒体处理任务支持状态筛选、失败重试和中文操作提示', () => {
    for (const text of ['任务状态', '处理失败', '重新处理', '请确认存储问题已修复', '操作将写入审计日志']) {
      expect(promotionPanel).toContain(text)
    }
    expect(page).toContain('媒体处理任务')
  })
})

it('连接测试无参提交并解包追踪结果', async () => {
  const data = { ok: true, code: 'OSS_CONNECTED', traceId: 'trace' }
  fetchMock.mockResolvedValueOnce(success(data))
  const { testOssConnection } = await import('@/api/media-library')
  expect(await testOssConnection()).toEqual(data)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(String(url)).toMatch(/\/admin\/v1\/media-library\/oss\/test-connection$/)
  expect(init?.method).toBe('POST')
  expect(init?.body).toBeUndefined()
})
