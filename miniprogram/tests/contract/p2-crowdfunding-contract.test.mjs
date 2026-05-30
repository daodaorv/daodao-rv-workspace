import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

async function requestJson(url, options = {}) {
  const headers = {
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined') {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload
}

async function requestRawJson(url, options = {}) {
  const headers = {
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined') {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  return {
    status: response.status,
    ok: response.ok,
    payload
  }
}
async function login(phone = '13800000000') {
  const payload = await requestJson('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: 'Passw0rd!'
    })
  })

  return payload.data.token
}

test('miniprogram P2 crowdfunding contract stays aligned with backend', async () => {
  const token = await login()
  const buyerToken = await login('13600000000')
  const adminToken = await login('13900000000')

  const modelsPayload = await requestJson('/v1/crowdfunding/models?page=1&pageSize=10')
  assert.ok(Array.isArray(modelsPayload.data.list))
  assert.ok(modelsPayload.data.list.length > 0)
  assert.equal(typeof modelsPayload.data.list[0].purchasePrice, 'number')

  const modelId = modelsPayload.data.list[0].id

  const createPayload = await requestJson('/v1/crowdfunding/projects', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      modelId,
      title: `小程序众筹项目 ${Date.now()}`,
      description: '用于小程序众筹契约回归测试',
      totalShares: 10,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: '众筹发起人',
      contactPhone: '13800000000'
    })
  })

  assert.equal(createPayload.data.status, 'pending')
  assert.equal(createPayload.data.model.id, modelId)

  const reviewPayload = await requestJson(`/admin/v1/crowdfunding/projects/${createPayload.data.id}/review`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      action: 'approve',
      remark: 'contract approve'
    })
  })

  assert.equal(reviewPayload.data.status, 'funding')

  const projectDetailPayload = await requestJson(`/v1/crowdfunding/projects/${createPayload.data.id}`)
  assert.equal(projectDetailPayload.data.id, createPayload.data.id)
  assert.equal(projectDetailPayload.data.status, 'funding')
  assert.equal(projectDetailPayload.data.riskDisclosure.version, 'crowdfunding-risk-v1')
  assert.equal(projectDetailPayload.data.riskDisclosure.requiredConfirmText, '我已阅读并理解众筹风险揭示')
  assert.ok(Array.isArray(projectDetailPayload.data.riskDisclosure.suitabilityQuestions))
  assert.ok(projectDetailPayload.data.riskDisclosure.suitabilityQuestions.length > 0)

  const missingRiskPayload = await requestRawJson('/v1/crowdfunding/participate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      projectId: createPayload.data.id,
      shareCount: 1,
      contactName: '众筹认购人',
      contactPhone: '13800000000',
      remark: 'missing risk'
    })
  })
  assert.equal(missingRiskPayload.status, 400)

  const participatePayload = await requestJson('/v1/crowdfunding/participate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      projectId: createPayload.data.id,
      shareCount: 2,
      contactName: '众筹认购人',
      contactPhone: '13800000000',
      remark: 'contract subscribe',
      riskDisclosureVersion: projectDetailPayload.data.riskDisclosure.version,
      riskConfirmed: true,
      riskConfirmText: projectDetailPayload.data.riskDisclosure.requiredConfirmText,
      suitabilityAnswers: projectDetailPayload.data.riskDisclosure.suitabilityQuestions.map((question) => ({
        questionId: question.id,
        answer: question.requiredAnswer
      }))
    })
  })

  assert.equal(participatePayload.data.projectId, createPayload.data.id)
  assert.equal(participatePayload.data.shareCount, 2)
  assert.equal(participatePayload.data.amount, 5)
  assert.equal(participatePayload.data.riskDisclosureVersion, 'crowdfunding-risk-v1')
  assert.equal(typeof participatePayload.data.riskConfirmedAt, 'string')

  const myProjectsPayload = await requestJson('/v1/crowdfunding/my-projects', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.ok(myProjectsPayload.data.some((item) => item.id === createPayload.data.id && item.myShares >= 2))

  const mySharesPayload = await requestJson('/v1/crowdfunding/my-shares', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  const heldShare = mySharesPayload.data.find((item) => item.projectId === createPayload.data.id && item.shares >= 2)
  assert.ok(heldShare)

  const shareDetailPayload = await requestJson(`/v1/crowdfunding/shares/${heldShare.id}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(shareDetailPayload.data.id, heldShare.id)
  assert.equal(shareDetailPayload.data.project.id, createPayload.data.id)
  assert.equal(typeof shareDetailPayload.data.project.contactPhone, 'string')
  assert.equal(shareDetailPayload.data.exitRuleDisclosure.version, 'crowdfunding-exit-v1')
  assert.equal(shareDetailPayload.data.exitRuleDisclosure.requiredConfirmText, '我已阅读并理解众筹份额转让规则')
  assert.ok(Array.isArray(shareDetailPayload.data.exitRuleDisclosure.items))
  assert.ok(shareDetailPayload.data.exitRuleDisclosure.items.length > 0)

  const marketPayload = await requestJson('/v1/crowdfunding/share-market?page=1&pageSize=10')
  assert.ok(Array.isArray(marketPayload.data.list))
  assert.equal(typeof marketPayload.data.hasMore, 'boolean')

  const incomePayload = await requestJson(`/v1/crowdfunding/income-records?projectId=${createPayload.data.id}&page=1&pageSize=10`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.ok(Array.isArray(incomePayload.data.list))

  const availabilityPayload = await requestJson(
    `/v1/crowdfunding/self-use/available-dates?projectId=${createPayload.data.id}&shareId=${heldShare.id}`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )
  assert.ok(Array.isArray(availabilityPayload.data.dates))
  assert.equal(typeof availabilityPayload.data.maxDaysPerMonth, 'number')

  const sellPayload = await requestJson('/v1/crowdfunding/shares/sell', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      shareId: heldShare.id,
      quantity: 1,
      pricePerShare: 2.5,
      exitRuleVersion: shareDetailPayload.data.exitRuleDisclosure.version,
      exitConfirmed: true,
      exitConfirmText: shareDetailPayload.data.exitRuleDisclosure.requiredConfirmText
    })
  })
  assert.equal(sellPayload.data.shareId, heldShare.id)
  assert.equal(sellPayload.data.projectId, createPayload.data.id)
  assert.equal(sellPayload.data.quantity, 1)
  assert.equal(sellPayload.data.shares, 1)
  assert.equal(sellPayload.data.pricePerShare, 2.5)
  assert.equal(sellPayload.data.exitRuleVersion, 'crowdfunding-exit-v1')
  assert.equal(typeof sellPayload.data.exitConfirmedAt, 'string')
  assert.equal(sellPayload.data.exitConfirmText, '我已阅读并理解众筹份额转让规则')
  assert.equal(sellPayload.data.status, 'listing')
  assert.equal(sellPayload.data.statusText, '挂牌中')

  const listedMarketPayload = await requestJson(
    `/v1/crowdfunding/share-market?projectId=${createPayload.data.id}&page=1&pageSize=10`
  )
  assert.ok(listedMarketPayload.data.list.some((item) => item.id === sellPayload.data.id && item.status === 'listing'))

  const unsupportedBuyPayload = await requestRawJson(`/v1/crowdfunding/shares/${sellPayload.data.id}/buy`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ paymentMethod: 'wechat' })
  })
  assert.equal(unsupportedBuyPayload.status, 400)
  assert.match(unsupportedBuyPayload.payload.message, /仅支持钱包余额支付/)

  const buyPayload = await requestJson(`/v1/crowdfunding/shares/${sellPayload.data.id}/buy`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${buyerToken}`
    },
    body: JSON.stringify({ paymentMethod: 'wallet' })
  })
  assert.equal(buyPayload.data.id, sellPayload.data.id)
  assert.equal(buyPayload.data.buyerId, buyPayload.data.buyer.id)
  assert.equal(buyPayload.data.status, 'completed')
  assert.equal(buyPayload.data.statusText, '已成交')

  const transferIncomePayload = await requestJson(
    `/v1/crowdfunding/income-records?projectId=${createPayload.data.id}&page=1&pageSize=10`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )
  const transferIncome = transferIncomePayload.data.list.find((item) => item.listingId === sellPayload.data.id)
  assert.ok(transferIncome)
  assert.equal(transferIncome.type, 'share_transfer')
  assert.equal(transferIncome.amount, 2.5)
  assert.equal(transferIncome.availableAmount, 2.5)

  const sellerIncomeProjectsPayload = await requestJson('/v1/crowdfunding/my-projects', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  const sellerIncomeProject = sellerIncomeProjectsPayload.data.find((item) => item.id === createPayload.data.id)
  assert.ok(sellerIncomeProject)
  assert.equal(sellerIncomeProject.myIncome, 2.5)

  const sellerIncomeSharesPayload = await requestJson('/v1/crowdfunding/my-shares', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  const sellerIncomeShare = sellerIncomeSharesPayload.data.find((item) => item.projectId === createPayload.data.id)
  assert.ok(sellerIncomeShare)
  assert.equal(sellerIncomeShare.totalIncome, 2.5)

  const postTransferShareDetailPayload = await requestJson(`/v1/crowdfunding/shares/${heldShare.id}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(postTransferShareDetailPayload.data.totalIncome, 2.5)

  const sellerStatisticsPayload = await requestJson('/v1/crowdfunding/statistics', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(sellerStatisticsPayload.data.totalIncome, 2.5)

  const buyerSharesPayload = await requestJson('/v1/crowdfunding/my-shares', {
    headers: {
      Authorization: `Bearer ${buyerToken}`
    }
  })
  const buyerTransferredShare = buyerSharesPayload.data.find((item) => item.projectId === createPayload.data.id)
  assert.ok(buyerTransferredShare)
  assert.equal(buyerTransferredShare.totalIncome, 0)

  const cancellableListingPayload = await requestJson('/v1/crowdfunding/shares/sell', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      shareId: heldShare.id,
      quantity: 1,
      pricePerShare: 2.6,
      exitRuleVersion: shareDetailPayload.data.exitRuleDisclosure.version,
      exitConfirmed: true,
      exitConfirmText: shareDetailPayload.data.exitRuleDisclosure.requiredConfirmText
    })
  })
  assert.equal(cancellableListingPayload.data.status, 'listing')

  const cancelPayload = await requestJson(`/v1/crowdfunding/shares/${cancellableListingPayload.data.id}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(cancelPayload.data.id, cancellableListingPayload.data.id)
  assert.equal(cancelPayload.data.status, 'cancelled')
  assert.equal(cancelPayload.data.statusText, '已取消')

  const withdrawPayload = await requestJson('/v1/crowdfunding/withdraw', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ amount: 1, method: 'wechat', account: '默认微信账户', projectId: createPayload.data.id })
  })
  assert.equal(typeof withdrawPayload.data.id, 'string')
  assert.equal(typeof withdrawPayload.data.withdrawalNo, 'string')
  assert.equal(withdrawPayload.data.amount, 1)
  assert.equal(withdrawPayload.data.method, 'wechat')
  assert.equal(withdrawPayload.data.status, 'pending')
  assert.equal(withdrawPayload.data.availableIncome, 1.5)

  const selfUseBookPayload = await requestJson('/v1/crowdfunding/self-use/book', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      projectId: createPayload.data.id,
      shareId: heldShare.id,
      startDate: '2026-05-20',
      endDate: '2026-05-22',
      storeId: availabilityPayload.data.stores[0]?.id,
      purpose: 'contract self use'
    })
  })
  assert.equal(selfUseBookPayload.data.projectId, createPayload.data.id)
  assert.equal(selfUseBookPayload.data.shareId, heldShare.id)
  assert.equal(selfUseBookPayload.data.status, 'pending')
  assert.equal(selfUseBookPayload.data.days, 3)
  assert.equal(typeof selfUseBookPayload.data.quota.remaining, 'number')
  const statsPayload = await requestJson('/v1/crowdfunding/statistics', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(typeof statsPayload.data.projectCount, 'number')
  assert.equal(typeof statsPayload.data.totalShares, 'number')
  assert.equal(typeof statsPayload.data.totalInvestment, 'number')
})
