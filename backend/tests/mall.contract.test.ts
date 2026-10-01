import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { randomUUID } from 'node:crypto'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let listingId = ''

beforeAll(async () => {
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  listingId = `mall-test-${randomUUID()}`
  await app.prisma.salesListing.create({ data: { id: listingId, listingType: 'new_preorder', status: 'published', title: '测试预售房车', publicSnapshot: { description: '测试车源' }, media: [], createdById: 'test' } })
  const quote = await app.prisma.salesListingQuote.create({ data: { listingId, version: 1, amountCents: 12000000, snapshot: { amountCents: 12000000 }, status: 'published', createdById: 'test' } })
  await app.prisma.salesListing.update({ where: { id: listingId }, data: { currentQuoteId: quote.id } })
})
afterAll(async () => { await app.prisma.salesListingQuote.deleteMany({ where: { listingId } }); await app.prisma.salesListing.deleteMany({ where: { id: listingId } }); await app?.close() })

describe('mall public contracts', () => {
  it('returns a whitelisted published listing', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/mall/listings' })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.items[0]).toMatchObject({ id: listingId, listingType: 'new_preorder', title: '测试预售房车' })
    expect(response.json().data.items[0].vin).toBeUndefined()
  })
  it('requires login for leads and accepts a lead for a published listing', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/v1/mall/leads', payload: { listingId } })).statusCode).toBe(401)
    const response = await app.inject({ method: 'POST', url: '/api/v1/mall/leads', headers: { authorization: `Bearer ${token}` }, payload: { listingId, message: '希望周末看车' } })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.listingId).toBe(listingId)
  })
})
