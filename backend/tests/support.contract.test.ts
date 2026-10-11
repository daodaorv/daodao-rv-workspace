import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let isolatedCustomerId = ''

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  expect(typeof payload.data.token).toBe('string')
  return payload.data.token as string
}

async function cleanupContacts(accountId: string) {
  await prisma.contact.deleteMany({
    where: { accountId }
  })
  await prisma.fileAsset.deleteMany({
    where: { uploadedBy: accountId, kind: 'driver-license' }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const isolatedCustomer = await prisma.account.findUnique({
    where: { phone: '13600000000' }
  })

  if (!isolatedCustomer) {
    throw new Error('isolated seeded customer account missing')
  }

  isolatedCustomerId = isolatedCustomer.id
  customerToken = await login('13600000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupContacts(isolatedCustomerId)
})

afterAll(async () => {
  await cleanupContacts(isolatedCustomerId)
  await app.close()
})

describe('support contract', () => {
  it('returns store detail fields consumed by the miniprogram detail page', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/stores/store_hz_001'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: 'store_hz_001',
        name: expect.any(String),
        address: expect.any(String),
        phone: expect.any(String),
        businessHours: expect.any(String),
        openingDate: expect.any(String),
        reviewCount: expect.any(Number),
        images: expect.any(Array),
        facilities: expect.any(Array),
        services: expect.any(Array)
      }
    })
  })

  it('returns rental rules and allows admin updates for the active product type document', async () => {
    const readResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/rules/rental?productType=vehicle'
    })

    expect(readResponse.statusCode).toBe(200)
    const readPayload = readResponse.json()
    expect(readPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        productType: 'vehicle',
        version: expect.any(String),
        sections: expect.any(Array)
      }
    })
    expect(readPayload.data.sections.length).toBeGreaterThan(0)

    const originalDocument = readPayload.data

    const updateResponse = await app.inject({
      method: 'PUT',
      url: '/api/v1/rules/rental',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        productType: 'vehicle',
        version: '2026.04.contract',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程',
            summary: '请提前 30 分钟到店核验',
            highlight: '到店前保持电话畅通',
            items: [
              {
                title: '到店',
                description: '核验订单、身份证和驾驶证'
              }
            ],
            content: '逾时请先联系门店。'
          }
        ]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        productType: 'vehicle',
        version: '2026.04.contract',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程'
          }
        ]
      }
    })

    const refreshedResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/rules/rental?productType=vehicle'
    })

    expect(refreshedResponse.statusCode).toBe(200)
    expect(refreshedResponse.json()).toMatchObject({
      code: 0,
      data: {
        productType: 'vehicle',
        version: '2026.04.contract',
        sections: [
          {
            id: 'pickup',
            title: '取还车流程'
          }
        ]
      }
    })

    const restoreResponse = await app.inject({
      method: 'PUT',
      url: '/api/v1/rules/rental',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: originalDocument
    })

    expect(restoreResponse.statusCode).toBe(200)
  })

  it('supports authenticated contact CRUD with fields used by order confirm and contact pages', async () => {
    const unauthorizedListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts'
    })

    expect(unauthorizedListResponse.statusCode).toBe(401)

    const frontAssetId = `contact-front-${Date.now()}`
    const backAssetId = `contact-back-${Date.now()}`
    await prisma.fileAsset.createMany({
      data: [
        { id: frontAssetId, kind: 'driver-license', url: '', path: `private/users/${isolatedCustomerId}/driver-license/front.jpg`, filename: 'front.jpg', mimeType: 'image/jpeg', size: 10, uploadedBy: isolatedCustomerId, storageProvider: 'oss', mirrorStatus: 'synced', objectKey: `private/users/${isolatedCustomerId}/driver-license/front.jpg` },
        { id: backAssetId, kind: 'driver-license', url: '', path: `private/users/${isolatedCustomerId}/driver-license/back.jpg`, filename: 'back.jpg', mimeType: 'image/jpeg', size: 10, uploadedBy: isolatedCustomerId, storageProvider: 'oss', mirrorStatus: 'synced', objectKey: `private/users/${isolatedCustomerId}/driver-license/back.jpg` }
      ]
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/contacts',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        name: '张三',
        phone: '13600000000',
        idCard: '',
        driverLicenseNo: 'DL-CONTACT-001',
        driverLicenseFront: frontAssetId,
        driverLicenseBack: backAssetId,
        isDefault: true
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        name: '张三',
        phone: '13600000000',
        idCard: '',
        driverLicenseNo: 'DL-CONTACT-001',
        driverLicenseFront: frontAssetId,
        driverLicenseBack: backAssetId,
        isDefault: true
      }
    })

    const contactId = createdPayload.data.id as string

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: [
        {
          id: contactId,
          name: '张三',
          phone: '13600000000',
          driverLicenseNo: 'DL-CONTACT-001',
          isDefault: true
        }
      ]
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/contacts/${contactId}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: contactId,
        name: '张三',
        phone: '13600000000',
        driverLicenseFront: frontAssetId
      }
    })

    const updatedFrontAssetId = `contact-front-updated-${Date.now()}`
    const updatedBackAssetId = `contact-back-updated-${Date.now()}`
    await prisma.fileAsset.createMany({
      data: [
        { id: updatedFrontAssetId, kind: 'driver-license', url: '', path: `private/users/${isolatedCustomerId}/driver-license/front-updated.jpg`, filename: 'front-updated.jpg', mimeType: 'image/jpeg', size: 10, uploadedBy: isolatedCustomerId, storageProvider: 'oss', mirrorStatus: 'synced', objectKey: `private/users/${isolatedCustomerId}/driver-license/front-updated.jpg` },
        { id: updatedBackAssetId, kind: 'driver-license', url: '', path: `private/users/${isolatedCustomerId}/driver-license/back-updated.jpg`, filename: 'back-updated.jpg', mimeType: 'image/jpeg', size: 10, uploadedBy: isolatedCustomerId, storageProvider: 'oss', mirrorStatus: 'synced', objectKey: `private/users/${isolatedCustomerId}/driver-license/back-updated.jpg` }
      ]
    })

    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/api/v1/contacts/${contactId}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        id: contactId,
        name: '李四',
        phone: '13600000001',
        idCard: '330102199001011234',
        driverLicenseNo: 'DL-CONTACT-002',
        driverLicenseFront: updatedFrontAssetId,
        driverLicenseBack: updatedBackAssetId,
        isDefault: true
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: contactId,
        name: '李四',
        phone: '13600000001',
        idCard: '330102199001011234',
        driverLicenseNo: 'DL-CONTACT-002',
        driverLicenseFront: updatedFrontAssetId,
        driverLicenseBack: updatedBackAssetId,
        isDefault: true
      }
    })

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/contacts/${contactId}`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        success: true,
        id: contactId
      }
    })

    const emptyListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(emptyListResponse.statusCode).toBe(200)
    expect(emptyListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: []
    })
  })
})
