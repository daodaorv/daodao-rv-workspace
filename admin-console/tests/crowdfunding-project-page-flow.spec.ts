import { describe, expect, it } from 'vitest'
import {
  buildCrowdfundingModelSubmitPlan,
  buildCrowdfundingProjectReviewPlan,
  evaluateCrowdfundingProjectLoad,
  normalizeCrowdfundingModelListPayload,
  normalizeCrowdfundingProjectListPayload
} from '@/modules/crowdfunding/crowdfunding-project-page-logic'
import type { CrowdfundingProjectRecord } from '@/api/types/crowdfunding'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

function createProject(overrides: Partial<CrowdfundingProjectRecord> = {}): CrowdfundingProjectRecord {
  return {
    id: 'project-1',
    projectNo: 'CFP202604300001',
    title: 'V90 共创计划',
    totalShares: 100,
    pricePerShare: 1000,
    soldShares: 0,
    remainingShares: 100,
    progress: 0,
    participantCount: 0,
    status: 'pending',
    createdAt: '2026-04-30T08:00:00.000Z',
    ...overrides
  }
}

describe('crowdfunding project page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateCrowdfundingProjectLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateCrowdfundingProjectLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('keeps valid project list payload usable for page state', () => {
    const project = createProject()

    expect(
      normalizeCrowdfundingProjectListPayload(
        {
          projects: [project],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 21,
            pages: 3
          }
        },
        fallbackPagination
      )
    ).toEqual({
      projects: [project],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 21,
        pages: 3
      }
    })
  })

  it('defaults invalid list and pagination payload before writing page state', () => {
    expect(
      normalizeCrowdfundingProjectListPayload(
        {
          projects: null,
          pagination: {
            current: '2',
            pageSize: Infinity,
            total: '3',
            pages: Number.NaN
          }
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        }
      )
    ).toEqual({
      projects: [],
      pagination: {
        current: 4,
        pageSize: 30,
        total: 0,
        pages: 8
      }
    })
  })

  it('returns busy before confirmation side effects when another review is active', () => {
    expect(
      buildCrowdfundingProjectReviewPlan({
        activeProjectId: 'project-active',
        activeAction: 'approve',
        project: createProject(),
        action: 'reject'
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects review attempts when the project id is missing', () => {
    expect(
      buildCrowdfundingProjectReviewPlan({
        activeProjectId: '',
        activeAction: '',
        project: createProject({
          id: '   '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_project_id',
      message: '缺少众筹项目 ID'
    })
  })

  it('rejects direct review attempts for projects that are not pending', () => {
    expect(
      buildCrowdfundingProjectReviewPlan({
        activeProjectId: '',
        activeAction: '',
        project: createProject({
          status: 'funding'
        }),
        action: 'reject'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '当前众筹项目不支持审核'
    })
  })

  it('builds a ready review plan with trimmed project identity', () => {
    expect(
      buildCrowdfundingProjectReviewPlan({
        activeProjectId: '',
        activeAction: '',
        project: createProject({
          id: ' project-1 ',
          projectNo: ' CFP202604300001 '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'ready',
      projectId: 'project-1',
      projectNo: 'CFP202604300001',
      action: 'approve'
    })
  })

  it('normalizes crowdfunding operation payloads for page state', () => {
    expect(
      normalizeCrowdfundingModelListPayload(
        {
          models: [
            {
              id: ' model-1 ',
              name: ' V90 众筹 ',
              brand: ' 上汽 ',
              purchasePrice: 300000,
              suggestedShares: 12,
              suggestedPricePerShare: 25000,
              estimatedMonthlyIncome: 6000,
              estimatedAnnualReturn: 8.5,
              status: ' active ',
              createdAt: '2026-05-05T00:00:00.000Z'
            }
          ]
        },
        fallbackPagination
      ).models[0]
    ).toMatchObject({
      id: 'model-1',
      name: 'V90 众筹',
      brand: '上汽',
      purchasePrice: 300000,
      status: 'active'
    })
  })

  it('guards crowdfunding model form submission before side effects', () => {
    expect(
      buildCrowdfundingModelSubmitPlan({
        activeModelId: 'model-active',
        form: { id: 'model-1', name: 'V90', brand: '上汽', purchasePrice: 300000 }
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildCrowdfundingModelSubmitPlan({
        activeModelId: '',
        form: { id: ' ', name: ' ', brand: '上汽', purchasePrice: 300000 }
      })
    ).toEqual({
      status: 'invalid',
      message: '请填写车型名称'
    })

    expect(
      buildCrowdfundingModelSubmitPlan({
        activeModelId: '',
        form: {
          id: ' model-1 ',
          name: ' V90 众筹 ',
          brand: ' 上汽 ',
          purchasePrice: 300000,
          suggestedShares: 12,
          suggestedPricePerShare: 25000,
          estimatedMonthlyIncome: 6000,
          estimatedAnnualReturn: 8.5,
          status: 'active'
        }
      })
    ).toEqual({
      status: 'ready',
      modelId: 'model-1',
      payload: {
        id: 'model-1',
        name: 'V90 众筹',
        brand: '上汽',
        purchasePrice: 300000,
        suggestedShares: 12,
        suggestedPricePerShare: 25000,
        estimatedMonthlyIncome: 6000,
        estimatedAnnualReturn: 8.5,
        status: 'active'
      }
    })
  })
})
