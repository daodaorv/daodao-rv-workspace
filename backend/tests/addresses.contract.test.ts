import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let secondCustomerToken = ''

const addressPayload = {
  name: '张三',
  phone: '13800138000',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  detail: '文三路 1 号',
  tag: '家'
}

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password: 'Passw0rd!' }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

function headers(token: string) {
  return {
    authorization: `Bearer ${token}`,
    'x-contract-test': 'addresses-contract'
  }
}

async function deleteAddress(token: string, id: string) {
  await app.inject({
    method: 'DELETE',
    url: `/api/v1/addresses/${id}`,
    headers: headers(token)
  })
}

async function clearAddresses(token: string) {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/addresses',
    headers: headers(token)
  })
  if (response.statusCode !== 200) return
  for (const address of response.json().data as Array<{ id: string }>) {
    await deleteAddress(token, address.id)
  }

  const remaining = await app.inject({
    method: 'GET',
    url: '/api/v1/addresses',
    headers: headers(token)
  })
  expect(remaining.json().data).toHaveLength(0)
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  customerToken = await login('13800000000')
  secondCustomerToken = await login('13900000000')
})

afterAll(async () => {
  await app.close()
})

beforeEach(async () => {
  await clearAddresses(customerToken)
  await clearAddresses(secondCustomerToken)
})

describe('account address contract', () => {
  it('requires authentication and validates the address payload', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/addresses' })).statusCode).toBe(401)

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/addresses',
      headers: headers(customerToken),
      payload: { ...addressPayload, phone: '123' }
    })

    expect(invalid.statusCode).toBe(400)

    const unknownField = await app.inject({
      method: 'POST',
      url: '/api/v1/addresses',
      headers: headers(customerToken),
      payload: { ...addressPayload, legacyAddress: '不再使用' }
    })

    expect(unknownField.statusCode).toBe(400)
  })

  it('keeps CRUD account-scoped and maintains one default address', async () => {
    const firstCreated = await app.inject({
      method: 'POST',
      url: '/api/v1/addresses',
      headers: headers(customerToken),
      payload: { ...addressPayload, detail: '文三路 1 号', isDefault: false }
    })
    expect(firstCreated.statusCode).toBe(200)
    const first = firstCreated.json().data
    expect(first).toMatchObject({ ...addressPayload, isDefault: true })

    const secondCreated = await app.inject({
      method: 'POST',
      url: '/api/v1/addresses',
      headers: headers(customerToken),
      payload: { ...addressPayload, detail: '天目山路 2 号', tag: '公司', isDefault: false }
    })
    expect(secondCreated.statusCode).toBe(200)
    const second = secondCreated.json().data
    expect(second.isDefault).toBe(false)

    const unsetOnlyDefault = await app.inject({
      method: 'PUT',
      url: `/api/v1/addresses/${first.id}`,
      headers: headers(customerToken),
      payload: { isDefault: false }
    })
    expect(unsetOnlyDefault.statusCode).toBe(409)

    const listed = await app.inject({
      method: 'GET',
      url: '/api/v1/addresses',
      headers: headers(customerToken)
    })
    expect(listed.statusCode).toBe(200)
    expect(listed.json().data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, isDefault: true }),
      expect.objectContaining({ id: second.id, isDefault: false })
    ]))

    const crossAccountRead = await app.inject({
      method: 'GET',
      url: `/api/v1/addresses/${first.id}`,
      headers: headers(secondCustomerToken)
    })
    expect(crossAccountRead.statusCode).toBe(404)

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/v1/addresses/${second.id}`,
      headers: headers(customerToken),
      payload: { detail: '灵隐路 3 号', isDefault: true }
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json().data).toMatchObject({ id: second.id, detail: '灵隐路 3 号', isDefault: true })

    const firstAfterSwitch = await app.inject({
      method: 'GET',
      url: `/api/v1/addresses/${first.id}`,
      headers: headers(customerToken)
    })
    expect(firstAfterSwitch.json().data.isDefault).toBe(false)

    const crossAccountUpdate = await app.inject({
      method: 'PUT',
      url: `/api/v1/addresses/${first.id}`,
      headers: headers(secondCustomerToken),
      payload: { detail: '越权地址', isDefault: true }
    })
    expect(crossAccountUpdate.statusCode).toBe(404)

    const deletedDefault = await app.inject({
      method: 'DELETE',
      url: `/api/v1/addresses/${second.id}`,
      headers: headers(customerToken)
    })
    expect(deletedDefault.statusCode).toBe(200)

    const fallback = await app.inject({
      method: 'GET',
      url: `/api/v1/addresses/${first.id}`,
      headers: headers(customerToken)
    })
    expect(fallback.json().data.isDefault).toBe(true)

    await deleteAddress(customerToken, first.id)
  })

  it('does not clear the newly selected default when an older update resumes', async () => {
    const first = (await app.inject({
      method: 'POST', url: '/api/v1/addresses', headers: headers(customerToken), payload: addressPayload
    })).json().data
    const second = (await app.inject({
      method: 'POST', url: '/api/v1/addresses', headers: headers(customerToken),
      payload: { ...addressPayload, detail: '第二个地址', isDefault: false }
    })).json().data

    const originalFindFirst = app.prisma.accountAddress.findFirst.bind(app.prisma.accountAddress)
    let releaseOlderRead!: () => void
    let signalOlderRead!: () => void
    const olderReadDone = new Promise<void>((resolve) => { signalOlderRead = resolve })
    const releaseOlderUpdate = new Promise<void>((resolve) => { releaseOlderRead = resolve })
    let intercepted = false
    const findFirstWithPause = async (args: Parameters<typeof originalFindFirst>[0]) => {
      const address = await originalFindFirst(args)
      if (!intercepted && args?.where?.id === second.id) {
        intercepted = true
        signalOlderRead()
        await releaseOlderUpdate
      }
      return address
    }
    const spy = vi.spyOn(app.prisma.accountAddress, 'findFirst').mockImplementation(
      findFirstWithPause as unknown as typeof app.prisma.accountAddress.findFirst
    )

    try {
      const olderUnset = app.inject({
        method: 'PUT', url: `/api/v1/addresses/${second.id}`, headers: headers(customerToken),
        payload: { isDefault: false }
      })
      await olderReadDone
      const chooseSecond = await app.inject({
        method: 'PUT', url: `/api/v1/addresses/${second.id}`, headers: headers(customerToken),
        payload: { isDefault: true }
      })
      expect(chooseSecond.statusCode).toBe(200)
      releaseOlderRead()
      const olderResult = await olderUnset
      expect(olderResult.statusCode).toBe(409)

      const listed = await app.inject({ method: 'GET', url: '/api/v1/addresses', headers: headers(customerToken) })
      expect(listed.json().data).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: first.id, isDefault: false }),
        expect.objectContaining({ id: second.id, isDefault: true })
      ]))
    } finally {
      releaseOlderRead()
      spy.mockRestore()
    }
  })
})
