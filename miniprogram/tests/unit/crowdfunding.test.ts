import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildCrowdfundingSelfUseBookingPayload,
  buildCrowdfundingParticipationPayload,
  buildCrowdfundingProjectPayload,
  buildCrowdfundingWithdrawPayload,
  buildShareForSalePayload,
  getCrowdfundingErrorMessage,
  getCrowdfundingIncomeAvailableAmount,
  isCrowdfundingIncomeRecordDeduction,
  normalizeCrowdfundingIncomeRecord,
  normalizeCrowdfundingIncomeResponse,
  normalizeCrowdfundingModelListResponse,
  normalizeCrowdfundingModelSummary,
  normalizeCrowdfundingProject,
  normalizeCrowdfundingProjectListResponse,
  normalizeCrowdfundingShare,
  normalizeCrowdfundingShareList,
  normalizeCrowdfundingSelfUseAvailability,
  normalizeShareMarketResponse,
  normalizeShareTransaction,
  validateCrowdfundingPhone
} from '../../utils/crowdfunding.ts'

test('buildCrowdfundingProjectPayload trims strings and keeps optional images', () => {
  assert.deepEqual(
    buildCrowdfundingProjectPayload({
      modelId: ' crowd-model-1 ',
      title: ' 周末亲子房车计划 ',
      description: ' 适合杭州周边轻出游 ',
      totalShares: 10,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: ' 王小明 ',
      contactPhone: ' 13800000000 ',
      images: [' https://example.com/a.jpg ', '', 'https://example.com/b.jpg']
    }),
    {
      modelId: 'crowd-model-1',
      title: '周末亲子房车计划',
      description: '适合杭州周边轻出游',
      totalShares: 10,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: '王小明',
      contactPhone: '13800000000',
      images: ['https://example.com/a.jpg', 'https://example.com/b.jpg']
    }
  )
})

test('buildCrowdfundingParticipationPayload trims strings and preserves optional remark', () => {
  assert.deepEqual(
    buildCrowdfundingParticipationPayload({
      projectId: ' crowd-project-1 ',
      shareCount: 2,
      contactName: ' 李四 ',
      contactPhone: ' 13800000001 ',
      remark: ' 先认购两份 ',
      riskDisclosureVersion: ' crowdfunding-risk-v1 ',
      riskConfirmed: true,
      riskConfirmText: ' 我已阅读并理解众筹风险揭示 ',
      suitabilityAnswers: [
        { questionId: ' riskTolerance ', answer: true },
        { questionId: ' liquidity ', answer: true }
      ]
    }),
    {
      projectId: 'crowd-project-1',
      shareCount: 2,
      contactName: '李四',
      contactPhone: '13800000001',
      remark: '先认购两份',
      riskDisclosureVersion: 'crowdfunding-risk-v1',
      riskConfirmed: true,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      suitabilityAnswers: [
        { questionId: 'riskTolerance', answer: true },
        { questionId: 'liquidity', answer: true }
      ]
    }
  )
})

test('validateCrowdfundingPhone accepts mainland mobile numbers only', () => {
  assert.equal(validateCrowdfundingPhone('13800000000'), true)
  assert.equal(validateCrowdfundingPhone(' 13800000000 '), true)
  assert.equal(validateCrowdfundingPhone('123456'), false)
  assert.equal(validateCrowdfundingPhone(''), false)
})

test('normalizeCrowdfundingModelSummary fills missing arrays and counts safely', () => {
  assert.deepEqual(
    normalizeCrowdfundingModelSummary({
      id: 'crowd-model-2',
      name: '生活家 V90',
      brand: '上汽大通',
      thumbnail: '',
      images: ['https://example.com/model.jpg'],
      purchasePrice: 32.98,
      suggestedShares: 10,
      suggestedPricePerShare: 3.298,
      estimatedMonthlyIncome: 6800,
      estimatedAnnualReturn: 12.8,
      description: '推荐车型',
      specifications: null,
      isRecommended: true,
      projectCount: null
    }),
    {
      id: 'crowd-model-2',
      name: '生活家 V90',
      brand: '上汽大通',
      thumbnail: '/static/default-vehicle.png',
      images: ['/static/default-vehicle.png'],
      purchasePrice: 32.98,
      suggestedShares: 10,
      suggestedPricePerShare: 3.298,
      estimatedMonthlyIncome: 6800,
      estimatedAnnualReturn: 12.8,
      description: '推荐车型',
      specifications: {},
      isRecommended: true,
      projectCount: 0
    }
  )
})

test('crowdfunding normalizers rewrite placeholder images and avatars to local fallbacks', () => {
  const model = normalizeCrowdfundingModelSummary({
    id: 'crowd-model-placeholder',
    images: ['https://example.com/crowdfunding/model-v90-cover.jpg']
  })
  assert.equal(model.thumbnail, '/static/default-vehicle.png')
  assert.deepEqual(model.images, ['/static/default-vehicle.png'])

  const project = normalizeCrowdfundingProject({
    id: 'crowd-project-placeholder',
    images: ['https://example.com/crowdfunding/project-cover.jpg'],
    model: {
      thumbnail: 'https://example.com/crowdfunding/model-v90-cover.jpg'
    },
    initiator: {
      avatar: 'https://example.com/avatar/default.png'
    }
  })
  assert.deepEqual(project.images, ['/static/default-vehicle.png'])
  assert.equal(project.model.thumbnail, '/static/default-vehicle.png')
  assert.equal(project.initiator.avatar, '/static/default-avatar.png')

  const share = normalizeShareTransaction({
    id: 'share-placeholder',
    project: {
      model: {
        thumbnail: 'https://example.com/crowdfunding/model-v90-cover.jpg'
      }
    },
    seller: {
      avatar: 'https://example.com/avatar/seller.jpg'
    }
  } as Record<string, unknown>)
  assert.equal(share.project.model.thumbnail, '/static/default-vehicle.png')
  assert.equal(share.seller.avatar, '/static/default-avatar.png')
})

test('normalizeCrowdfundingProject fills nested objects and participation defaults', () => {
  assert.deepEqual(
    normalizeCrowdfundingProject({
      id: 'crowd-project-2',
      projectNo: 'CFP202604200001',
      title: '环杭州房车众筹',
      description: '测试项目',
      images: ['/static/default-vehicle.png'],
      totalShares: 10,
      pricePerShare: 2.5,
      targetAmount: 25,
      soldShares: 2,
      remainingShares: 8,
      progress: 20,
      participantCount: 1,
      estimatedMonthlyIncome: 6800,
      estimatedAnnualReturn: 12.8,
      durationDays: 30,
      status: 'funding',
      reviewRemark: '',
      createdAt: '2026-04-20T00:00:00.000Z',
      updatedAt: '2026-04-20T00:00:00.000Z',
      model: {
        id: 'crowd-model-2',
        name: '生活家 V90',
        brand: '上汽大通',
        thumbnail: 'https://example.com/model.jpg'
      },
      initiator: {
        id: 'account-1',
        name: '发起人',
        avatar: '/static/default-avatar.png'
      },
      riskDisclosure: {
        version: 'crowdfunding-risk-v1',
        title: '众筹风险揭示',
        summary: '不构成收益承诺',
        projectSnapshot: {
          projectId: 'crowd-project-2',
          projectNo: 'CFP202604200001',
          title: '环杭州房车众筹',
          totalShares: '10',
          pricePerShare: '2.5',
          targetAmount: '25',
          estimatedMonthlyIncome: '6800',
          estimatedAnnualReturn: '12.8',
          durationDays: '30'
        },
        items: [' 收益不承诺 ', '', '退出需撮合'],
        suitabilityQuestions: [
          { id: ' riskTolerance ', question: '我理解收益波动', requiredAnswer: true },
          { id: '', question: '无效问题', requiredAnswer: true }
        ],
        requiredConfirmText: ' 我已阅读并理解众筹风险揭示 '
      }
    }),
    {
      id: 'crowd-project-2',
      projectNo: 'CFP202604200001',
      title: '环杭州房车众筹',
      description: '测试项目',
      images: ['/static/default-vehicle.png'],
      totalShares: 10,
      pricePerShare: 2.5,
      targetAmount: 25,
      soldShares: 2,
      remainingShares: 8,
      progress: 20,
      participantCount: 1,
      estimatedMonthlyIncome: 6800,
      estimatedAnnualReturn: 12.8,
      durationDays: 30,
      status: 'funding',
      statusText: '募集中',
      reviewRemark: '',
      startTime: '',
      endTime: '',
      createdAt: '2026-04-20T00:00:00.000Z',
      updatedAt: '2026-04-20T00:00:00.000Z',
      contactName: '',
      contactPhone: '',
      initiator: {
        id: 'account-1',
        name: '发起人',
        avatar: '/static/default-avatar.png'
      },
      model: {
        id: 'crowd-model-2',
        name: '生活家 V90',
        brand: '上汽大通',
        thumbnail: '/static/default-vehicle.png'
      },
      myShares: 0,
      myInvestment: 0,
      myIncome: 0,
      isParticipated: false,
      riskDisclosure: {
        version: 'crowdfunding-risk-v1',
        title: '众筹风险揭示',
        summary: '不构成收益承诺',
        projectSnapshot: {
          projectId: 'crowd-project-2',
          projectNo: 'CFP202604200001',
          title: '环杭州房车众筹',
          totalShares: 10,
          pricePerShare: 2.5,
          targetAmount: 25,
          estimatedMonthlyIncome: 6800,
          estimatedAnnualReturn: 12.8,
          durationDays: 30
        },
        items: ['收益不承诺', '退出需撮合'],
        suitabilityQuestions: [
          {
            id: 'riskTolerance',
            question: '我理解收益波动',
            requiredAnswer: true
          }
        ],
        requiredConfirmText: '我已阅读并理解众筹风险揭示'
      }
    }
  )
})

test('normalizeCrowdfundingShare keeps project info and fills safe numbers', () => {
  assert.deepEqual(
    normalizeCrowdfundingShare({
      id: 'share-1',
      projectId: 'crowd-project-2',
      shares: 2,
      amount: 5,
      holdingDays: null,
      totalIncome: null,
      project: {
        id: 'crowd-project-2',
        title: '环杭州房车众筹',
        status: 'funding',
        statusText: '募集中',
        estimatedAnnualReturn: 12.8,
        model: {
          id: 'crowd-model-2',
          name: '生活家 V90',
          brand: '上汽大通',
          thumbnail: '/static/default-vehicle.png'
        }
      },
      exitRuleDisclosure: {
        version: ' crowdfunding-exit-v1 ',
        title: ' 份额转让规则 ',
        summary: ' 挂牌不承诺成交 ',
        projectSnapshot: {
          projectId: ' crowd-project-2 ',
          projectNo: ' CFP202604200001 ',
          title: ' 环杭州房车众筹 ',
          totalShares: '10',
          pricePerShare: '2.5',
          estimatedAnnualReturn: '12.8',
          status: ' funding '
        },
        items: [' 挂单不保证成交 ', '', '已成交不可撤销'],
        requiredConfirmText: ' 我已阅读并理解众筹份额转让规则 '
      }
    }),
    {
      id: 'share-1',
      projectId: 'crowd-project-2',
      shares: 2,
      amount: 5,
      holdingDays: 0,
      totalIncome: 0,
      project: {
        id: 'crowd-project-2',
        title: '环杭州房车众筹',
        status: 'funding',
        statusText: '募集中',
        estimatedAnnualReturn: 12.8,
        model: {
          id: 'crowd-model-2',
          name: '生活家 V90',
          brand: '上汽大通',
          thumbnail: '/static/default-vehicle.png'
        }
      },
      exitRuleDisclosure: {
        version: 'crowdfunding-exit-v1',
        title: '份额转让规则',
        summary: '挂牌不承诺成交',
        projectSnapshot: {
          projectId: 'crowd-project-2',
          projectNo: 'CFP202604200001',
          title: '环杭州房车众筹',
          totalShares: 10,
          pricePerShare: 2.5,
          estimatedAnnualReturn: 12.8,
          status: 'funding'
        },
        items: ['挂单不保证成交', '已成交不可撤销'],
        requiredConfirmText: '我已阅读并理解众筹份额转让规则'
      }
    }
  )
})

test('normalizeCrowdfundingShare accepts backend share detail contract', () => {
  assert.deepEqual(
    normalizeCrowdfundingShare({
      id: 'sub-1',
      shareCount: 3,
      amount: 7.5,
      holdingDays: 18,
      totalIncome: 120,
      project: {
        id: 'crowd-project-3',
        projectNo: 'CFP202605080001',
        modelName: '生活家 V90',
        totalShares: 10,
        soldShares: 6,
        pricePerShare: 2.5,
        estimatedAnnualReturn: 13.2,
        contactName: '众筹运营',
        contactPhone: '13800000002',
        status: 'funding'
      },
      exitRuleDisclosure: {
        version: 'crowdfunding-exit-v1',
        title: '众筹份额转让规则',
        summary: '挂牌不承诺成交',
        projectSnapshot: {
          projectId: 'crowd-project-3',
          projectNo: 'CFP202605080001',
          title: '测试项目',
          totalShares: 10,
          pricePerShare: 2.5,
          estimatedAnnualReturn: 13.2,
          status: 'funding'
        },
        items: ['挂单不保证成交'],
        requiredConfirmText: '我已阅读并理解众筹份额转让规则'
      }
    }),
    {
      id: 'sub-1',
      projectId: 'crowd-project-3',
      shares: 3,
      amount: 7.5,
      holdingDays: 18,
      totalIncome: 120,
      project: {
        id: 'crowd-project-3',
        title: 'CFP202605080001',
        status: 'funding',
        statusText: '募集中',
        estimatedAnnualReturn: 13.2,
        totalShares: 10,
        contactName: '众筹运营',
        contactPhone: '13800000002',
        model: {
          id: '',
          name: '生活家 V90',
          brand: '',
          thumbnail: '/static/default-vehicle.png'
        }
      },
      exitRuleDisclosure: {
        version: 'crowdfunding-exit-v1',
        title: '众筹份额转让规则',
        summary: '挂牌不承诺成交',
        projectSnapshot: {
          projectId: 'crowd-project-3',
          projectNo: 'CFP202605080001',
          title: '测试项目',
          totalShares: 10,
          pricePerShare: 2.5,
          estimatedAnnualReturn: 13.2,
          status: 'funding'
        },
        items: ['挂单不保证成交'],
        requiredConfirmText: '我已阅读并理解众筹份额转让规则'
      }
    }
  )
})

test('normalizeShareTransaction fills market card fields without page mocks', () => {
  assert.deepEqual(
    normalizeShareTransaction({
      id: 'tx-1',
      shareId: 'sub-1',
      quantity: 2,
      pricePerShare: 2.8,
      referencePrice: 2.5,
      status: 'listing',
      listedAt: '2026-05-08T10:00:00.000Z',
      seller: {
        id: 'seller-1',
        nickname: '房车玩家',
        avatarUrl: 'https://example.com/avatar.jpg'
      },
      project: {
        id: 'crowd-project-4',
        title: '川西环线房车众筹',
        status: 'funding',
        totalShares: 10,
        progress: 60,
        estimatedAnnualReturn: 11.5,
        model: {
          id: 'model-1',
          name: '探索家 T90',
          brand: '大通',
          thumbnail: 'https://example.com/model.jpg'
        }
      }
    }).priceChange,
    12
  )
})

test('normalizeCrowdfundingSelfUseAvailability keeps backend quota and safe empty defaults', () => {
  assert.deepEqual(
    normalizeCrowdfundingSelfUseAvailability({
      dates: ['2026-05-20', '', '2026-05-21'],
      maxDaysPerMonth: 3,
      quota: {
        period: '2026年5月',
        total: 6,
        used: 2,
        remaining: 4
      }
    }),
    {
      dates: ['2026-05-20', '2026-05-21'],
      maxDaysPerMonth: 3,
      quota: {
        period: '2026年5月',
        total: 6,
        used: 2,
        remaining: 4
      },
      stores: []
    }
  )

  assert.equal(normalizeCrowdfundingSelfUseAvailability({ dates: [], maxDaysPerMonth: 0 }).quota.total, 0)
})

test('crowdfunding action payload helpers trim and omit empty optional fields', () => {
  assert.deepEqual(
    buildShareForSalePayload({
      shareId: ' sub-1 ',
      projectId: ' ',
      quantity: 2,
      pricePerShare: 2.8,
      exitRuleVersion: ' crowdfunding-exit-v1 ',
      exitConfirmed: true,
      exitConfirmText: ' 我已阅读并理解众筹份额转让规则 '
    }),
    {
      shareId: 'sub-1',
      quantity: 2,
      pricePerShare: 2.8,
      exitRuleVersion: 'crowdfunding-exit-v1',
      exitConfirmed: true,
      exitConfirmText: '我已阅读并理解众筹份额转让规则'
    }
  )

  assert.deepEqual(
    buildCrowdfundingSelfUseBookingPayload({
      projectId: ' crowd-project-1 ',
      shareId: ' ',
      startDate: ' 2026-05-20 ',
      endDate: ' 2026-05-22 ',
      storeId: undefined,
      purpose: ' 家庭自用 '
    }),
    {
      projectId: 'crowd-project-1',
      startDate: '2026-05-20',
      endDate: '2026-05-22',
      purpose: '家庭自用'
    }
  )

  assert.deepEqual(
    buildCrowdfundingWithdrawPayload({
      amount: 120,
      method: ' wechat ',
      account: ' 默认微信账户 ',
      projectId: ' crowd-project-1 '
    }),
    {
      amount: 120,
      method: 'wechat',
      account: '默认微信账户',
      projectId: 'crowd-project-1'
    }
  )
})

test('normalizeCrowdfundingIncomeRecord and error messages are user-safe', () => {
  assert.deepEqual(
    normalizeCrowdfundingIncomeRecord({
      id: 'income-1',
      projectId: 'crowd-project-1',
      listingId: 'listing-1',
      amount: 88,
      availableAmount: '66.5',
      withdrawnAmount: '11',
      pendingWithdrawalAmount: '10.5',
      type: 'share_transfer',
      description: '运营收益分账',
      createdAt: '2026-05-08T10:00:00.000Z'
    }),
    {
      id: 'income-1',
      projectId: 'crowd-project-1',
      listingId: 'listing-1',
      amount: 88,
      availableAmount: 66.5,
      withdrawnAmount: 11,
      pendingWithdrawalAmount: 10.5,
      type: 'share_transfer',
      title: '运营收益分账',
      description: '运营收益分账',
      status: '',
      statusText: '',
      createdAt: '2026-05-08T10:00:00.000Z'
    }
  )

  const normalizedRecord = normalizeCrowdfundingIncomeRecord({ amount: 88, availableAmount: 66.5, type: 'share_transfer' })
  assert.equal(getCrowdfundingIncomeAvailableAmount(normalizedRecord), 66.5)
  assert.equal(getCrowdfundingIncomeAvailableAmount({ ...normalizedRecord, availableAmount: undefined, withdrawnAmount: 11, pendingWithdrawalAmount: 10.5 }), 66.5)
  assert.equal(isCrowdfundingIncomeRecordDeduction(normalizedRecord), false)
  assert.equal(isCrowdfundingIncomeRecordDeduction({ ...normalizedRecord, type: 'withdraw' }), true)
  assert.equal(getCrowdfundingErrorMessage(new Error('可提现收益不足')), '可提现收益不足')
  assert.equal(getCrowdfundingErrorMessage({ message: '' }, '请稍后重试'), '请稍后重试')
})

test('crowdfunding paginated normalizers guard non-array lists before page append', () => {
  assert.deepEqual(normalizeCrowdfundingModelListResponse({ list: null }).list, [])
  assert.deepEqual(normalizeCrowdfundingProjectListResponse({ list: { id: 'not-array' } }).list, [])
  assert.deepEqual(normalizeShareMarketResponse({ list: null }).list, [])
  assert.deepEqual(normalizeCrowdfundingIncomeResponse({ list: { id: 'not-array' } }).list, [])
  assert.deepEqual(normalizeCrowdfundingShareList(null), [])
})
