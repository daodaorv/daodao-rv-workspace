import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildCrowdfundingParticipationPayload,
  buildCrowdfundingProjectPayload,
  normalizeCrowdfundingModelSummary,
  normalizeCrowdfundingProject,
  normalizeCrowdfundingShare,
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
      remark: ' 先认购两份 '
    }),
    {
      projectId: 'crowd-project-1',
      shareCount: 2,
      contactName: '李四',
      contactPhone: '13800000001',
      remark: '先认购两份'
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
      thumbnail: 'https://example.com/model.jpg',
      images: ['https://example.com/model.jpg'],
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

test('normalizeCrowdfundingProject fills nested objects and participation defaults', () => {
  assert.deepEqual(
    normalizeCrowdfundingProject({
      id: 'crowd-project-2',
      projectNo: 'CFP202604200001',
      title: '环杭州房车众筹',
      description: '测试项目',
      images: ['https://example.com/project.jpg'],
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
        avatar: 'https://example.com/avatar.jpg'
      }
    }),
    {
      id: 'crowd-project-2',
      projectNo: 'CFP202604200001',
      title: '环杭州房车众筹',
      description: '测试项目',
      images: ['https://example.com/project.jpg'],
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
        avatar: 'https://example.com/avatar.jpg'
      },
      model: {
        id: 'crowd-model-2',
        name: '生活家 V90',
        brand: '上汽大通',
        thumbnail: 'https://example.com/model.jpg'
      },
      myShares: 0,
      myInvestment: 0,
      myIncome: 0,
      isParticipated: false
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
          thumbnail: 'https://example.com/model.jpg'
        }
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
          thumbnail: 'https://example.com/model.jpg'
        }
      }
    }
  )
})
