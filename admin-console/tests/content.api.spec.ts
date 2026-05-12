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

  it('requests homepage content resources with auth headers', async () => {
    const { fetchBanners, fetchNotices, fetchRentalRules } = await import('@/api/content')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload([
          {
            id: 'banner-1',
            image: '/banner-1.jpg',
            link: '/pages/business/special-offer/list'
          }
        ])
      )
      .mockResolvedValueOnce(
        createSuccessPayload([
          {
            id: 'notice-1',
            content: 'notice content',
            link: '/pages/business/membership/index'
          }
        ])
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          productType: 'vehicle',
          version: '2026.04.17',
          sections: [
            {
              id: 'pickup',
              title: '取还车流程'
            }
          ]
        })
      )

    await fetchBanners()
    await fetchNotices()
    await fetchRentalRules('vehicle')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/miniprogram/banners')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/v1/miniprogram/notices')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/v1/rules/rental?productType=vehicle')

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-1')
  })

  it('saves homepage banners and notices back to the backend', async () => {
    const { saveBanners, saveNotices, saveRentalRules } = await import('@/api/content')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload([{ id: 'banner-1' }]))
      .mockResolvedValueOnce(createSuccessPayload([{ id: 'notice-1' }]))
      .mockResolvedValueOnce(
        createSuccessPayload({
          productType: 'vehicle',
          version: '2026.04.contract',
          sections: [
            {
              id: 'pickup',
              title: '取还车流程'
            }
          ]
        })
      )

    await saveBanners([
      {
        id: 'banner-1',
        image: '/banner-1.jpg',
        link: '/pages/business/special-offer/list',
        sort: 1
      }
    ])

    await saveNotices([
      {
        id: 'notice-1',
        content: 'notice content',
        link: '/pages/business/membership/index',
        sort: 1
      }
    ])

    await saveRentalRules({
      productType: 'vehicle',
      version: '2026.04.contract',
      sections: [
        {
          id: 'pickup',
          title: '取还车流程'
        }
      ]
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/miniprogram/banners')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/v1/miniprogram/notices')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/v1/rules/rental')

    const bannerInit = fetchMock.mock.calls[0]?.[1]
    expect(bannerInit?.method).toBe('PUT')
    expect(new Headers(bannerInit?.headers).get('content-type')).toBe('application/json')

    const noticeInit = fetchMock.mock.calls[1]?.[1]
    expect(noticeInit?.method).toBe('PUT')
    expect(new Headers(noticeInit?.headers).get('content-type')).toBe('application/json')

    const rentalRulesInit = fetchMock.mock.calls[2]?.[1]
    expect(rentalRulesInit?.method).toBe('PUT')
    expect(new Headers(rentalRulesInit?.headers).get('content-type')).toBe('application/json')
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
      'http://127.0.0.1:3001/api/v1/rules/rental?productType=vehicle'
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
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/rules/rental')
    expect(JSON.parse(String(init?.body))).toEqual({
      productType: 'vehicle',
      version: 'v1',
      sections: []
    })
  })

  it('guards malformed content save payloads before request', async () => {
    const { saveBanners, saveNotices, saveRentalRules } = await import('@/api/content')

    fetchMock.mockResolvedValue(createSuccessPayload({}))

    expect(() => saveBanners({} as any)).toThrow('banners must be an array')
    expect(() => saveNotices('not-array' as any)).toThrow('notices must be an array')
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
  it('uses admin home content preview, publish, and rollback endpoints', async () => {
    const { previewAdminHomeContent, publishAdminHomeContent, rollbackAdminHomeContent } = await import('@/api/content')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ status: 'valid', differences: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ status: 'published', snapshotId: 'home_content_1' }))
      .mockResolvedValueOnce(createSuccessPayload({ status: 'rolled_back', snapshotId: 'home_content_1' }))

    await previewAdminHomeContent({
      banners: [{ id: ' banner-1 ', image: ' /banner.jpg ', sort: 1 }],
      notices: [{ id: ' notice-1 ', content: ' notice ', sort: 1 }]
    })
    await publishAdminHomeContent({
      banners: [{ id: ' banner-1 ', image: ' /banner.jpg ', sort: 1 }],
      notices: [{ id: ' notice-1 ', content: ' notice ', sort: 1 }],
      reason: ' publish home '
    })
    await rollbackAdminHomeContent({ snapshotId: ' home_content_1 ', reason: ' rollback home ' })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/content/home/preview')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        banners: [{ id: 'banner-1', image: '/banner.jpg', sort: 1 }],
        notices: [{ id: 'notice-1', content: 'notice', sort: 1 }]
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/content/home/publish')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toContain('publish home')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/content/home/rollback')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({ snapshotId: 'home_content_1', reason: 'rollback home' })
    )
  })
})
