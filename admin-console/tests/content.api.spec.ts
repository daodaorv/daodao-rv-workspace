import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('content api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-1'
      })
    )
  })

  it('normalizes rental rule product type before request', async () => {
    const { fetchRentalRules } = await import('@/api/content')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        productType: 'vehicle',
        version: '2026.04.contract',
        sections: []
      })
    )

    await fetchRentalRules(' vehicle ' as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/v1/rules/rental?productType=vehicle'
    )

    fetchMock.mockClear()
    expect(() => fetchRentalRules('   ' as any)).toThrow('productType is required')
    expect(() => fetchRentalRules({} as any)).toThrow('productType is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('normalizes rental rule document before saving', async () => {
    const { saveRentalRules } = await import('@/api/content')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        productType: 'vehicle',
        version: 'v1',
        sections: []
      })
    )

    await saveRentalRules({
      productType: ' vehicle ' as any,
      version: ' v1 ',
      sections: []
    })

    const init = fetchMock.mock.calls[0]?.[1]
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/v1/rules/rental')
    expect(JSON.parse(String(init?.body))).toEqual({
      productType: 'vehicle',
      version: 'v1',
      sections: []
    })
  })

  it('guards malformed content save payloads before request', async () => {
    const { saveRentalRules } = await import('@/api/content')

    fetchMock.mockResolvedValue(createSuccessPayload({}))

    expect(() => saveRentalRules(null as any)).toThrow('rental rules document is required')
    expect(() =>
      saveRentalRules({
        productType: '   ',
        version: 'v1',
        sections: []
      } as any)
    ).toThrow('productType is required')
    expect(() =>
      saveRentalRules({
        productType: 'vehicle',
        version: '   ',
        sections: []
      } as any)
    ).toThrow('version is required')
    expect(() =>
      saveRentalRules({
        productType: 'vehicle',
        version: 'v1',
        sections: {}
      } as any)
    ).toThrow('sections must be an array')
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requests content decoration page lifecycle through admin v1 apis', async () => {
    const {
      createContentPage,
      fetchContentPage,
      fetchContentPages,
      offlineContentPage,
      previewContentPage,
      publishContentPage,
      rollbackContentPage,
      saveContentPageDraft
    } = await import('@/api/content')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ pages: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home' }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home' }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home', status: 'draft' }))
      .mockResolvedValueOnce(createSuccessPayload({ pageKey: 'home', validation: { ok: true, errors: [] }, blocks: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home', status: 'published' }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home', publishedVersionNo: 3 }))
      .mockResolvedValueOnce(createSuccessPayload({ key: 'home', status: 'offline' }))

    await fetchContentPages({ channel: ' miniprogram ', status: ' draft ', keyword: ' 首页 ', page: '2' as any, pageSize: '10' as any })
    await createContentPage({ key: ' home ', title: ' 首页 ', channel: ' miniprogram ', description: ' 首页装修 ' })
    await fetchContentPage(' home ')
    await saveContentPageDraft(' home ', {
      blocks: [
        {
          id: ' hero ',
          type: 'banner',
          title: ' 首屏 ',
          sort: '1' as any,
          enabled: true,
          config: { image: '/hero.jpg', link: '/pages/index/index' }
        }
      ],
      remark: ' 保存草稿 '
    })
    await previewContentPage(' home ', '2' as any)
    await publishContentPage(' home ', { remark: ' 发布 ' })
    await rollbackContentPage(' home ', { versionNo: '1' as any, remark: ' 回滚 ' })
    await offlineContentPage(' home ', { remark: ' 下线 ' })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages?channel=miniprogram&status=draft&keyword=%E9%A6%96%E9%A1%B5&page=2&pageSize=10')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages')
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ key: 'home', title: '首页', channel: 'miniprogram', description: '首页装修' })
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home/draft')
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('PUT')
    expect(JSON.parse(String(fetchMock.mock.calls[3]?.[1]?.body))).toEqual({
      blocks: [
        {
          id: 'hero',
          type: 'banner',
          title: '首屏',
          sort: 1,
          enabled: true,
          config: { image: '/hero.jpg', link: '/pages/index/index' }
        }
      ],
      action: 'save_draft',
      remark: '保存草稿'
    })
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home/preview?versionNo=2')
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home/publish')
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home/rollback')
    expect(fetchMock.mock.calls[7]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/pages/home/offline')
  })

  it('uploads content decoration assets with FormData and auth headers', async () => {
    const { uploadContentAsset } = await import('@/api/content')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        url: 'http://127.0.0.1:3201/uploads/content-pages/banner-contract.png',
        publicPath: '/uploads/content-pages/banner-contract.png'
      })
    )

    const file = new File(['banner-contract'], 'banner-contract.png', { type: 'image/png' })

    await uploadContentAsset(file, 'home', 'gallery')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/content/assets/upload?pageKey=home&purpose=gallery')

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBeInstanceOf(FormData)

    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-1')
    expect(headers.get('content-type')).toBeNull()

    const body = init?.body as FormData
    expect(body.get('file')).toBe(file)
  })

  it('guards malformed content decoration params before request', async () => {
    const { createContentPage, fetchContentPage, rollbackContentPage, saveContentPageDraft } = await import('@/api/content')

    expect(() => createContentPage({ key: '   ', title: '首页' })).toThrow('key is required')
    expect(() => createContentPage({ key: 'home', title: '   ' })).toThrow('title is required')
    expect(() => fetchContentPage('   ')).toThrow('pageKey is required')
    expect(() => saveContentPageDraft('home', { blocks: {} as any })).toThrow('blocks must be an array')
    expect(() => rollbackContentPage('home', { versionNo: 0 })).toThrow('versionNo must be a positive integer')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
