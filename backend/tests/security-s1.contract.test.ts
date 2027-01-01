import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import { expect, it } from 'vitest'
import auth from '../src/plugins/auth.js'
import { prisma } from '../src/lib/prisma.js'
import { emptyRichContent, normalizeRichContent, parseRichContent, richContentFromText } from '../src/lib/rich-content.js'
import { feeDescriptionSchema } from '../src/lib/value-fee-description.js'
import { applyWalletOrderPayment, applyWalletCampsiteBookingPayment, applyWalletTourBookingPayment } from '../src/services/wallet-service.js'

it('keeps approved formatting and bound media while filtering HTML on read and write', () => {
  const html = '<p class="note" style="color:#abc;position:fixed"><strong>说明</strong><img src="/inline"><a href="//example.org">链接</a><a href="/help">帮助</a></p>'
  const doc = { ...emptyRichContent(), nodes: ['paragraph', 'heading', 'list', 'blockquote'].map(type => ({ type, html })) }
  const parsed = parseRichContent(doc)
  expect(normalizeRichContent(doc)).toEqual(parsed)
  for (const node of parsed.nodes) expect(node).toMatchObject({ html: '<p style="color:#abc"><strong>说明</strong><a>链接</a><a href="/help">帮助</a></p>' })
  expect(feeDescriptionSchema.safeParse(doc).success).toBe(false)
  expect(parseRichContent(parsed)).toEqual(parsed)
  expect(richContentFromText('<b>文本</b>').nodes[0]).toMatchObject({ html: '&lt;b&gt;文本&lt;/b&gt;' })
  const media = { ...emptyRichContent(), nodes: [{ type: 'image', assetId: 'a' }], assets: [{ assetId: 'a', url: 'https://example.org/a', version: '', hash: '' }] }
  expect(parseRichContent(media)).toEqual(media)
})

it('strips inline media even with asset metadata and keeps fee media strictly structured', () => {
  const assets = [{ assetId: 'photo', url: 'https://media.test/photo.png', version: '1', hash: 'fixture' }]
  const html = '<p>前文<img data-asset-id="photo" src="https://media.test/photo.png"><video controls src="/clip"></video>后文</p>'
  const doc = { ...emptyRichContent(), assets, nodes: [{ type: 'paragraph', html }] }
  for (const parse of [normalizeRichContent, parseRichContent]) {
    expect(parse(doc).nodes).toEqual([{ type: 'paragraph', html: '<p>前文后文</p>' }])
  }
  expect(feeDescriptionSchema.safeParse(doc).success).toBe(false)
  const structured = { ...doc, nodes: [{ type: 'image', assetId: 'photo' }] }
  expect(feeDescriptionSchema.parse(structured)).toEqual(structured)
  expect(feeDescriptionSchema.safeParse({ ...structured, assets: [] }).success).toBe(false)
})

it('removes event attributes and disallowed link protocols during parsing and normalization', () => {
  const html = '<p onclick="unused"><a href="javascript:" onfocus="unused">说明</a><a href="data:,note">备注</a><a href="https://example.org/help">帮助</a></p>'
  const doc = { ...emptyRichContent(), nodes: [{ type: 'paragraph', html }] }
  for (const parse of [parseRichContent, normalizeRichContent]) {
    expect(parse(doc).nodes).toEqual([{ type: 'paragraph', html: '<p><a>说明</a><a>备注</a><a href="https://example.org/help">帮助</a></p>' }])
  }
})

it('limits both JWT namespaces to HS256', async () => {
  const app = Fastify()
  try {
    await app.register(auth, { jwtSecret: randomUUID() })
    await app.ready()
    const portal = (app.jwt as typeof app.jwt & { cooperationPortal: typeof app.jwt }).cooperationPortal
    for (const jwt of [app.jwt, portal]) {
      const payload = { sub: 'fixture', phone: '13900352659', userType: 'customer', roles: [] }
      const token = jwt.sign(payload)
      expect(jwt.verify(token)).toMatchObject({ sub: 'fixture' })
      expect(jwt.options.sign.algorithm).toBe('HS256')
      expect(jwt.options.verify.algorithms).toEqual(['HS256'])
      expect(() => jwt.verify(jwt.sign(payload, { algorithm: 'HS384' }))).toThrow()
    }
  } finally { await app.close() }
})

it('serializes wallet payments and reads active freezes committed after the transaction snapshot', async () => {
  expect(new URL(process.env.DATABASE_URL!).pathname).toMatch(/^\/daodao_test_run_/)
  const id = randomUUID()
  const input = { accountId: id, amount: 600, orderId: id, bookingId: id, orderNo: id }
  await prisma.account.create({ data: { id, phone: '13900352659', passwordHash: 'test-only', nickname: '余额并发测试', userType: 'customer', roles: [], balance: 1000 } })
  try {
    for (const pay of [applyWalletOrderPayment, applyWalletCampsiteBookingPayment, applyWalletTourBookingPayment]) {
      await expect(prisma.$transaction(async tx => {
        await tx.account.findUniqueOrThrow({ where: { id } })
        await prisma.walletFreezeLedger.create({ data: { accountId: id, freezeNo: randomUUID(), freezeType: 'manual', amount: 500, remainingAmount: 500, reason: '测试' } })
        await pay(tx, input)
      }, { isolationLevel: 'RepeatableRead' })).rejects.toThrow('钱包余额不足')
      await prisma.walletFreezeLedger.updateMany({ where: { accountId: id }, data: { status: 'released' } })
    }
    const attempts = await Promise.allSettled([applyWalletOrderPayment, applyWalletTourBookingPayment].map(pay => prisma.$transaction(tx => pay(tx, input))))
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.find(result => result.status === 'rejected')).toMatchObject({ reason: new Error('钱包余额不足') })
    expect((await prisma.account.findUniqueOrThrow({ where: { id } })).balance).toBe(400)
    expect(await prisma.walletTransaction.count({ where: { accountId: id } })).toBe(1)
    expect((await prisma.walletFundingLot.findFirstOrThrow({ where: { accountId: id } })).remainingAmount).toBe(400)
  } finally {
    const where = { accountId: id }
    await prisma.walletTransaction.deleteMany({ where })
    await prisma.walletFundingMovement.deleteMany({ where })
    await prisma.walletFundingLot.deleteMany({ where })
    await prisma.account.delete({ where: { id } })
  }
})