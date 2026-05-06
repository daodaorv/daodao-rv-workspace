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
      remark: 'contract subscribe'
    })
  })

  assert.equal(participatePayload.data.projectId, createPayload.data.id)
  assert.equal(participatePayload.data.shareCount, 2)
  assert.equal(participatePayload.data.amount, 5)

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
  assert.ok(mySharesPayload.data.some((item) => item.projectId === createPayload.data.id && item.shares >= 2))

  const statsPayload = await requestJson('/v1/crowdfunding/statistics', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })
  assert.equal(typeof statsPayload.data.projectCount, 'number')
  assert.equal(typeof statsPayload.data.totalShares, 'number')
  assert.equal(typeof statsPayload.data.totalInvestment, 'number')
})
