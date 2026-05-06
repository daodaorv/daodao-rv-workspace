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

describe('crowdfunding api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-crowdfunding'
      })
    )
  })

  it('requests crowdfunding projects list with auth header and query params', async () => {
    const { fetchCrowdfundingProjects } = await import('@/api/crowdfunding')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        projects: [],
        pagination: {
          current: 2,
          pageSize: 10,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchCrowdfundingProjects({
      status: 'pending',
      page: 2,
      pageSize: 10
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects?status=pending&page=2&pageSize=10'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token-crowdfunding')
    expect(new Headers(init?.headers).get('content-type')).toBeNull()
  })

  it('normalizes crowdfunding project list query params before request', async () => {
    const { fetchCrowdfundingProjects } = await import('@/api/crowdfunding')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        projects: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchCrowdfundingProjects({
      status: ' funding ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchCrowdfundingProjects({
      status: ' all ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects?status=funding&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects')
  })

  it('returns crowdfunding projects list with review traceability fields', async () => {
    const { fetchCrowdfundingProjects } = await import('@/api/crowdfunding')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        projects: [
          {
            id: 'project-funding-1',
            projectNo: 'CFP202604240001',
            modelId: 'crowdfunding_model_1',
            title: 'Playwright crowdfunding project',
            totalShares: 10,
            pricePerShare: 2.5,
            soldShares: 0,
            remainingShares: 10,
            progress: 0,
            participantCount: 0,
            status: 'funding',
            reviewRemark: 'crowdfunding approve review',
            reviewedAt: '2026-04-24T10:00:00.000Z',
            createdAt: '2026-04-24T09:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchCrowdfundingProjects({
      status: 'funding',
      page: 1,
      pageSize: 20
    })

    expect(payload.projects[0]?.projectNo).toBe('CFP202604240001')
    expect(payload.projects[0]?.status).toBe('funding')
    expect(payload.projects[0]?.reviewRemark).toBe('crowdfunding approve review')
    expect(payload.projects[0]?.reviewedAt).toBe('2026-04-24T10:00:00.000Z')
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects?status=funding&page=1&pageSize=20'
    )
  })

  it('reviews a crowdfunding project with json body', async () => {
    const { reviewCrowdfundingProject } = await import('@/api/crowdfunding')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'project-1',
        projectNo: 'CFP202604200001',
        action: 'approve',
        status: 'funding',
        reviewRemark: 'crowdfunding approve review',
        reviewedAt: '2026-04-20T09:00:00.000Z'
      })
    )

    const payload = await reviewCrowdfundingProject({
      id: 'project-1',
      action: 'approve',
      remark: 'crowdfunding approve review'
    })

    expect(payload.status).toBe('funding')
    expect(payload.reviewedAt).toBe('2026-04-20T09:00:00.000Z')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects/project-1/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: 'crowdfunding approve review'
      })
    )
  })

  it('normalizes crowdfunding project review path and body params before request', async () => {
    const { reviewCrowdfundingProject } = await import('@/api/crowdfunding')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'project/1',
        projectNo: 'CFP202604290001',
        action: 'approve',
        status: 'funding',
        reviewedAt: '2026-04-29T10:00:00.000Z'
      })
    )

    await reviewCrowdfundingProject({
      id: ' project/1 ',
      action: ' approve ' as any,
      remark: ' 已通过 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/projects/project%2F1/review'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: '已通过'
      })
    )
  })

  it('rejects malformed crowdfunding project review params before request', async () => {
    const { reviewCrowdfundingProject } = await import('@/api/crowdfunding')
    const samples = ['   ', '', null, undefined, 123]

    for (const sample of samples) {
      await expect(
        Promise.resolve().then(() =>
          reviewCrowdfundingProject({
            id: sample,
            action: 'approve'
          } as any)
        )
      ).rejects.toThrow('id is required')
      await expect(
        Promise.resolve().then(() =>
          reviewCrowdfundingProject({
            id: 'project-1',
            action: sample
          } as any)
        )
      ).rejects.toThrow('action is required')
    }

    await expect(
      Promise.resolve().then(() =>
        reviewCrowdfundingProject({
          id: 'project-1',
          action: ' pause '
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests crowdfunding model operations with sanitized params and bodies', async () => {
    const {
      createCrowdfundingModel,
      fetchCrowdfundingModels,
      updateCrowdfundingModel
    } = await import('@/api/crowdfunding')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ models: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'model-1', status: 'active' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'model/1', status: 'inactive' }))

    await fetchCrowdfundingModels({ status: ' active ', keyword: ' V90 ', page: '2', pageSize: 20 } as any)
    await createCrowdfundingModel({
      id: ' model-1 ',
      name: ' V90 众筹 ',
      brand: ' 上汽 ',
      thumbnail: ' https://example.com/v90.jpg ',
      images: [' https://example.com/v90.jpg ', ''],
      purchasePrice: '300000',
      suggestedShares: '12',
      suggestedPricePerShare: '25000',
      estimatedMonthlyIncome: '6000',
      estimatedAnnualReturn: '8.5',
      description: ' 测试车型 ',
      specifications: { seats: 4 },
      isRecommended: true,
      sort: '3',
      status: 'active'
    } as any)
    await updateCrowdfundingModel({
      id: ' model/1 ',
      name: ' V90 下架 ',
      purchasePrice: '310000',
      status: 'inactive',
      reason: ' 下架 '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/models?status=active&keyword=V90&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/crowdfunding/models')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        id: 'model-1',
        name: 'V90 众筹',
        brand: '上汽',
        thumbnail: 'https://example.com/v90.jpg',
        images: ['https://example.com/v90.jpg'],
        purchasePrice: 300000,
        suggestedShares: 12,
        suggestedPricePerShare: 25000,
        estimatedMonthlyIncome: 6000,
        estimatedAnnualReturn: 8.5,
        description: '测试车型',
        specifications: { seats: 4 },
        isRecommended: true,
        sort: 3,
        status: 'active'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/models/model%2F1'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        name: 'V90 下架',
        purchasePrice: 310000,
        status: 'inactive',
        reason: '下架'
      })
    )
  })

  it('requests crowdfunding subscriptions and share ledger with sanitized query params', async () => {
    const { fetchCrowdfundingShareLedger, fetchCrowdfundingSubscriptions } = await import('@/api/crowdfunding')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ subscriptions: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ ledgers: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchCrowdfundingSubscriptions({ projectId: ' project-1 ', keyword: ' 138 ', page: 1, pageSize: 20 } as any)
    await fetchCrowdfundingShareLedger({ projectId: ' project-1 ', accountId: ' user-1 ', page: '2', pageSize: '10' } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/subscriptions?projectId=project-1&keyword=138&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/crowdfunding/share-ledger?projectId=project-1&accountId=user-1&page=2&pageSize=10'
    )
  })
})
