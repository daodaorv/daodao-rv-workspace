import type { Prisma } from '@prisma/client'
import * as adminSystem from '../src/routes/admin-system.js'
import * as mediaReferences from '../src/services/media-reference-locations.js'
import * as mediaDeletion from '../src/services/media-deletion-service.js'
import { authorizePrivateMediaAssetRead } from '../src/routes/v1/media-assets.js'
import { resolveOssConfig } from '../src/services/oss-config-service.js'
import bcrypt from 'bcryptjs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { toEnterpriseBookingRequestPayload } from '../src/services/enterprise-booking-service.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { payEnterpriseGuaranteeWithWallet } from '../src/services/enterprise-guarantee-wallet.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let customerId = ''

const ENTERPRISE_COMPANY = '企业团建合同测试公司'
const ADMIN_ENTERPRISE_COMPANY = 'PC 企业需求测试公司'

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function cleanupEnterpriseFixtures() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: 'enterprise_booking_request'
    }
  }).catch(() => undefined)
  await prisma.enterpriseBookingRequest.deleteMany({
    where: {
      OR: [
        { companyName: ENTERPRISE_COMPANY },
        { companyName: ADMIN_ENTERPRISE_COMPANY },
        { companyName: { startsWith: '[TEST] 企业团建' } }
      ]
    }
  }).catch(() => undefined)
  if (customerId) {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        status: 'active',
      }
    }).catch(() => undefined)
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' },
    select: { id: true }
  })
  if (!customer) {
    throw new Error('seeded customer account missing')
  }
  customerId = customer.id
  customerToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupEnterpriseFixtures()
})

afterAll(async () => {
  await cleanupEnterpriseFixtures()
  await app.close()
})

describe('enterprise booking request contract', () => {
  it('拒绝以占位手机号账号自助提交或管理代建', async () => {
    const phone = '13800000000'
    const payload = { companyName: ENTERPRISE_COMPANY, contactName: '需求负责人', contactPhone: phone,
      businessScenario: 'enterprise_rental', vehicleCount: 2, attendeeCount: 8, contractRequired: false,
      startTime: '2026-12-20T09:00:00+08:00', endTime: '2026-12-21T18:00:00+08:00' }
    await prisma.account.update({ where: { id: customerId }, data: { phone: 'wechat_enterprise_placeholder' } })
    try {
      const self = await app.inject({ method: 'POST', url: '/api/v1/enterprise-bookings',
        headers: { authorization: 'Bearer ' + customerToken }, payload })
      const managed = await app.inject({ method: 'POST', url: '/api/admin/v1/enterprise-bookings',
        headers: { authorization: 'Bearer ' + adminToken }, payload: { ...payload, accountId: customerId } })
      for (const response of [self, managed]) {
        expect(response.statusCode, response.body).toBe(400)
        expect(response.json().message).toBe('请先绑定手机号后再申请企业用车')
      }
      expect(await prisma.enterpriseBookingRequest.count({ where: { companyName: ENTERPRISE_COMPANY } })).toBe(0)
    } finally {
      await prisma.account.update({ where: { id: customerId }, data: { phone } })
    }
  })

  it('核实签约和授信后转单，隔离本人主单并在并发支付时只扣一次', async () => {
    const account = await prisma.account.create({ data: {
      phone: '13800008994', nickname: '企业钱包测试', userType: 'customer', roles: [], balance: 10000,
      passwordHash: await bcrypt.hash('Passw0rd!', 4), paymentPasswordHash: await bcrypt.hash('123456', 4)
    } })
    const headers = { authorization: 'Bearer ' + adminToken }
    const owner = { authorization: 'Bearer ' + await login(account.phone) }
    const other = { authorization: 'Bearer ' + customerToken }
    const base = '/api/v1/enterprise-master-orders'
    const storeId = 'store_hz_001'
    const staff = await prisma.account.create({ data: {
      phone: '13900352659', passwordHash: await bcrypt.hash('Passw0rd!', 4), nickname: '还车门店员工',
      roles: [{ id: 3, code: 'mobile_admin', type: 'admin', name: '现场员工' }], userType: 'staff', staffScope: 'store', staffStores: { create: { storeId } }
    } })
    const failures: unknown[] = []
    try {
      const storeHeaders = { authorization: 'Bearer ' + await login(staff.phone) }
      expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: storeHeaders, payload: { storeId } })).statusCode).toBe(200)
      const fulfill = (subId: string) => app.inject({ method: 'POST', headers: storeHeaders,
        url: '/api/ops/v1/enterprise-sub-orders/' + subId + '/fulfill' })
      const created = await app.inject({ method: 'POST', url: '/api/v1/enterprise-bookings', headers: owner, payload: {
        companyName: ENTERPRISE_COMPANY, contactName: '经办人', contactPhone: account.phone, businessScenario: 'enterprise_rental',
        vehicleCount: 1, attendeeCount: 2, contractRequired: true, creditRequired: true, returnStoreId: storeId,
        startTime: '2027-01-01T09:00:00+08:00', endTime: '2027-01-02T09:00:00+08:00'
      } })
      expect(created.statusCode, created.body).toBe(200)
      const booking = created.json().data
      const url = '/api/admin/v1/enterprise-bookings/' + booking.id
      const review = (payload: object) => app.inject({ method: 'PATCH', url, headers, payload })
      const convert = () => app.inject({ method: 'POST', url: url + '/convert', headers })
      expect((await review({ status: 'approved', contractStatus: 'ready', creditStatus: 'ready' })).statusCode).toBe(200)
      expect((await convert()).statusCode).toBe(409)
      expect((await review({ contractStatus: 'signed' })).statusCode).toBe(400)
      expect((await review({ contractStatus: 'signed', reviewRemark: '核实纸质合同' })).statusCode).toBe(200)
      expect((await convert()).statusCode).toBe(409)
      expect((await review({ creditStatus: 'approved', reviewRemark: '授信已核实' })).statusCode).toBe(200)
      expect(await prisma.adminAuditLog.count({ where: { targetId: booking.id, action: 'enterprise.booking.review' } })).toBe(3)
      const result = await convert()
      expect(result.statusCode, result.body).toBe(200)
      const id = result.json().data.masterOrderId
      const path = base + '/' + id
      const pay = () => app.inject({ method: 'POST', url: path + '/pay-wallet', headers: owner, payload: { paymentPassword: '123456', confirmedAmount: 1234 } })
      expect((await pay()).statusCode).toBe(409)
      expect((await app.inject({ url: path, headers: other })).statusCode).toBe(404)
      expect((await app.inject({ method: 'POST', url: path + '/transfer-proof/upload', headers: other })).statusCode).toBe(404)
      expect((await app.inject({ url: base, headers: other })).json().data.items.some((row: { id: string }) => row.id === id)).toBe(false)
      expect((await app.inject({ url: base, headers: owner })).json().data).toMatchObject({ total: 1, items: [{ id, subOrderCount: 1, _count: { subOrders: 1 } }] })
      const sub = await prisma.enterpriseRentalSubOrder.findFirstOrThrow({ where: { masterOrderId: id } })
      const quote = (amount: number) => app.inject({ method: 'POST', url: '/api/admin/v1/enterprise-sub-orders/' + sub.id + '/requote',
        headers, payload: { amount, enterpriseConfirmed: true } })
      expect((await quote(0)).statusCode).toBe(400)
      const quoted = await quote(12.34)
      expect(quoted.statusCode, quoted.body).toBe(200)
      const config = await resolveOssConfig(prisma)
      const asset = { kind: 'enterprise-transfer-proof', uploadedBy: account.id, storageProvider: 'oss',
        objectKey: [config.pathPrefix, 'private', 'payments', 'enterprise-' + id, 'transfer-proof', 'proof.png'].filter(Boolean).join('/') }
      const read = (sub: string, data = asset) => authorizePrivateMediaAssetRead(app, { user: { sub } }, data)
      expect(await read(account.id)).toBe(true)
      expect(await read(customerId)).toBe(false)
      expect(await read(customerId, { ...asset, uploadedBy: customerId })).toBe(false)
      expect(await read(account.id, { ...asset, objectKey: asset.objectKey.replace('/proof.png', '/other/proof.png') })).toBe(false)
      const createMaster = async () => prisma.enterpriseMasterOrder.create({ data: {
        masterOrderNo: 'EM' + crypto.randomUUID(), accountId: account.id, enterpriseRequestId: booking.id, status: 'quoted',
        subOrders: { create: [1, 2].map(n => ({ subOrderNo: crypto.randomUUID() + n, inventoryStatus: 'confirmed' })) }
      }, include: { subOrders: true } })
      const bank = await createMaster()
      const bankPath = base + '/' + bank.id
      const detail = async () => (await app.inject({ url: bankPath, headers: owner })).json().data
      const price = (index: number, amount: number, isFree = false) => app.inject({ method: 'POST', headers,
        url: '/api/' + (index ? 'ops' : 'admin') + '/v1/enterprise-sub-orders/' + bank.subOrders[index].id + '/requote',
        payload: { amount, isFree, enterpriseConfirmed: true } })
      let bankAmount = 1000
      const bankPay = () => app.inject({ method: 'POST', url: bankPath + '/pay-wallet', headers: owner, payload: { paymentPassword: '123456', confirmedAmount: bankAmount } })
      expect((await price(0, 0, true)).statusCode).toBe(200)
      expect((await price(1, 0, true)).statusCode).toBe(200)
      expect(await detail()).toMatchObject({ canPay: false, canSubmitProof: false, paymentStatus: 'unpaid' })
      expect((await bankPay()).statusCode).toBe(409)
      expect((await price(0, 10)).statusCode).toBe(200)
      expect(await detail()).toMatchObject({ canPay: true, canSubmitProof: true, actualAmount: 1000 })
      expect((await detail()).subOrders.find((row: { id: string }) => row.id === bank.subOrders[1].id).isFree).toBe(true)
      const makeImage = async (masterId: string) => {
        const boundary = 'enterprise-proof-test'
        const payload = Buffer.concat([
          Buffer.from('--enterprise-proof-test\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n'),
          Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
          Buffer.from('\r\n--enterprise-proof-test--\r\n')
        ])
        const uploaded = await app.inject({ method: 'POST', url: base + '/' + masterId + '/transfer-proof/upload',
          headers: { ...owner, 'content-type': 'multipart/form-data; boundary=' + boundary }, payload })
        expect(uploaded.statusCode, uploaded.body).toBe(200)
        expect(uploaded.json().data).not.toHaveProperty('url')
        const saved = await prisma.fileAsset.findUniqueOrThrow({ where: { id: uploaded.json().data.assetId } })
        expect(saved.url).toBe('')
        expect(saved.objectKey).toContain('private/payments/enterprise-' + masterId + '/transfer-proof/')
        const contentUrl = '/api/v1/media-assets/' + saved.id + '/content'
        expect((await app.inject({ url: contentUrl, headers: owner })).statusCode).toBe(200)
        expect((await app.inject({ url: contentUrl, headers: other })).statusCode).toBe(403)
        return saved
      }
      const onsite = '/api/ops/v1/enterprise-master-orders'
      const checkStore = async (canFulfill: boolean) => {
        const view = (await app.inject({ url: onsite + '/' + bank.id, headers: storeHeaders })).json().data
        const list = (await app.inject({ url: onsite + '?pageSize=50', headers: storeHeaders })).json().data
        expect(view).not.toHaveProperty('paymentStatus')
        expect(view.subOrders).toHaveLength(2)
        expect(view.subOrders.every((sub: { canFulfill: boolean }) => sub.canFulfill === canFulfill)).toBe(true)
        expect(list.items.find((row: { id: string }) => row.id === bank.id).subOrders).toEqual(view.subOrders)
      }
      const image = await makeImage(bank.id)
      await checkStore(true)
      const submit = (target = bankPath, assetId = image.id, confirmedAmount = target === bankPath ? bankAmount : target === path ? 1234 : 200) => app.inject({ method: 'POST', url: target + '/transfer-proofs', headers: owner,
        payload: { confirmedAmount, assetIds: [assetId], remark: '对公转账' } })
      expect((await submit(path)).statusCode).toBe(404)
      await prisma.enterpriseBookingRequest.update({ where: { id: booking.id }, data: { settlementMethod: 'platform_balance' } })
      expect((await submit()).statusCode).toBe(409)
      expect((await app.inject({ method: 'POST', url: bankPath + '/transfer-proof/upload', headers: owner })).statusCode).toBe(409)
      await prisma.enterpriseBookingRequest.update({ where: { id: booking.id }, data: { settlementMethod: 'offline_bank_transfer' } })
      const remove = async (assetId: string) => app.inject({ method: 'POST', headers,
        url: '/api/admin/v1/media-library/deletions/execute', payload: { assetIds: [assetId] } })
      const stale = await makeImage(bank.id)
      const beforeDelete = await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: bank.id } })
      const lock = mediaDeletion.lockMediaAssets
      const spy = vi.spyOn(mediaDeletion, 'lockMediaAssets')
      spy.mockImplementationOnce(async (tx, ids) => {
        const deleted = await remove(stale.id)
        expect(deleted.json().data.items[0].status).toBe('deleted')
        await lock(tx, ids)
      })
      const lost = await app.inject({ method: 'POST', url: bankPath + '/transfer-proofs', headers: owner,
        payload: { confirmedAmount: bankAmount, assetIds: [image.id, stale.id] } })
      expect(lost.statusCode, lost.body).toBe(404)
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: bank.id } })).toEqual(beforeDelete)
      expect(await prisma.transferProof.count({ where: { orderNo: 'enterprise:' + bank.id } })).toBe(0)
      let deletion: ReturnType<typeof remove> | undefined
      spy.mockImplementationOnce(async (tx, ids) => {
        await lock(tx, ids)
        deletion = remove(image.id)
      })
      const sent = await submit()
      spy.mockRestore()
      expect((await deletion)?.json().data).toMatchObject({ blocked: true, items: [{ status: 'blocked' }] })
      expect(await prisma.fileAsset.count({ where: { id: image.id } })).toBe(1)
      expect(sent.statusCode, sent.body).toBe(200)
      const proofId = sent.json().data.id
      const subId = bank.subOrders[0].id
      const snapshot = () => prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: bank.id }, include: { subOrders: { orderBy: { id: 'asc' } } } })
      const pending = await snapshot()
      expect((await fulfill(subId)).statusCode).toBe(409)
      expect((await app.inject({ method: 'POST', headers, url: '/api/admin/v1/enterprise-sub-orders/' + subId + '/fulfill' })).statusCode).toBe(403)
      expect(await snapshot()).toEqual(pending)
      expect(await prisma.adminAuditLog.count({ where: { targetId: subId, action: 'enterprise.suborder.fulfill' } })).toBe(0)
      await checkStore(false)
      expect((await submit()).statusCode).toBe(409)
      expect((await bankPay()).statusCode).toBe(409)
      expect((await price(0, 11)).statusCode).toBe(409)
      const reviewBase = (mobile: boolean) => '/api/' + (mobile ? 'ops' : 'admin') + '/v1/enterprise-transfer-proofs'
      const reviewProof = (key: string, mobile: boolean, receivedAmount?: number) => app.inject({ method: 'POST', headers,
        url: reviewBase(mobile) + '/' + key + '/review', payload: receivedAmount
          ? { action: 'approve', receivedAmount, remark: '已核对银行流水' } : { action: 'reject', remark: '凭证信息不清晰' } })
      for (const mobile of [true, false]) {
        const list = await app.inject({ url: reviewBase(mobile) + '?reviewStatus=pending', headers })
        expect(list.statusCode, list.body).toBe(200)
        expect(list.json().data.items).toContainEqual(expect.objectContaining({ id: proofId, amount: 1000, assetIds: [image.id] }))
        expect((await app.inject({ url: reviewBase(mobile), headers: owner })).statusCode).toBe(403)
        expect((await app.inject({ url: reviewBase(mobile) + '/' + proofId + '/assets/wrong/content', headers })).statusCode).toBe(404)
        const imageUrl = reviewBase(mobile) + '/' + proofId + '/assets/' + image.id + '/content'
        const downloaded = await app.inject({ url: imageUrl, headers })
        expect(downloaded.statusCode).toBe(200)
        expect(downloaded.headers['cache-control']).toBe('private, no-store')
        expect((await app.inject({ url: imageUrl, headers: other })).statusCode).toBe(403)
      }
      expect((await reviewProof(proofId, false, 999)).statusCode).toBe(409)
      expect((await reviewProof(proofId, true, 1001)).statusCode).toBe(409)
      expect((await reviewProof(proofId, true)).statusCode).toBe(200)
      expect(await detail()).toMatchObject({ paidAmount: 0, paymentStatus: 'unpaid', canPay: true })
      await checkStore(true)
      for (const confirmedAmount of [undefined, '1000', 10.5, 0, -1]) {
        for (const [endpoint, payload] of [['pay-wallet', { paymentPassword: '123456' }], ['transfer-proofs', { assetIds: [image.id] }]] as const) {
          expect((await app.inject({ method: 'POST', url: bankPath + '/' + endpoint, headers: owner,
            payload: { ...payload, confirmedAmount } })).statusCode).toBe(400)
        }
      }
      // 改价事务持有主单锁，两个旧报价请求均排队后再允许改价提交。
      const audit = adminSystem.createAdminAuditLog
      const staleRequests = () => Promise.allSettled([bankPay(), submit()])
      let pendingStaleRequests: ReturnType<typeof staleRequests> | undefined
      let observationError: Error | undefined
      const holdQuote = vi.spyOn(adminSystem, 'createAdminAuditLog').mockImplementationOnce(async (...args) => {
        // 三个事务已占满小连接池，观察锁等待必须复用持锁的改价连接。
        const tx = args[0].prisma as Prisma.TransactionClient
        pendingStaleRequests = staleRequests()
        for (let i = 0; i < 200; i++) {
          const waiting = await tx.$queryRaw<Array<{ pid: number }>>
            `SELECT ID AS pid FROM information_schema.PROCESSLIST WHERE DB = DATABASE() AND ID <> CONNECTION_ID()
             AND INFO LIKE '%FROM EnterpriseMasterOrder WHERE id%FOR UPDATE%'`
          if (waiting.length >= 2) return audit(...args)
          await new Promise(resolve => setTimeout(resolve, 10))
        }
        observationError = new Error('未观察到钱包和凭证送审同时等待主单锁')
        throw observationError
      })
      let quoteResponse
      let staleResponses
      try {
        quoteResponse = await price(0, 11)
      } finally {
        holdQuote.mockRestore()
        staleResponses = await pendingStaleRequests
      }
      if (observationError) throw observationError
      expect(quoteResponse.statusCode, quoteResponse.body).toBe(200)
      if (!staleResponses) throw new Error('改价未触发并发请求')
      for (const result of staleResponses) {
        if (result.status === 'rejected') throw result.reason
        const response = result.value
        expect(response.statusCode).toBe(409)
        expect(response.json()).toMatchObject({ code: 409, errorCode: 'ENTERPRISE_QUOTE_CHANGED', data: null })
      }
      expect(await detail()).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0, actualAmount: 1100 })
      expect(await prisma.walletTransaction.count({ where: { relatedId: bank.id } })).toBe(0)
      expect(await prisma.transferProof.count({ where: { orderNo: 'enterprise:' + bank.id } })).toBe(1)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ balance: 10000 })
      bankAmount = 1100
      const again = (await submit()).json().data.id
      expect((await reviewProof(proofId, false, 1100)).statusCode).toBe(409)
      const approvals = await Promise.all([reviewProof(again, false, 1100), reviewProof(again, true, 1100), bankPay()])
      expect(approvals.map(row => row.statusCode).sort()).toEqual([200, 409, 409])
      expect(await detail()).toMatchObject({ paymentStatus: 'paid', paidAmount: 1100, canPay: false })
      expect(await prisma.walletTransaction.count({ where: { relatedId: bank.id } })).toBe(0)
      expect(await prisma.adminAuditLog.count({ where: { targetId: again, action: 'enterprise.transfer.approve' } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { targetId: proofId, action: 'enterprise.transfer.reject' } })).toBe(1)
      await checkStore(true)
      expect((await fulfill(subId)).statusCode).toBe(200)
      expect(await detail()).toMatchObject({ status: 'partially_fulfilled', paidAmount: 1100, paymentStatus: 'paid' })
      expect((await bankPay()).statusCode).toBe(409)
      expect((await submit()).statusCode).toBe(409)
      const singleImage = await makeImage(id)
      const singleProof = await submit(path, singleImage.id)
      expect(singleProof.statusCode).toBe(200)
      expect((await fulfill(sub.id)).statusCode).toBe(409)
      await prisma.enterpriseRentalSubOrder.update({ where: { id: sub.id }, data: { inventoryStatus: 'confirmed' } })
      expect((await fulfill(sub.id)).statusCode).toBe(409)
      expect((await reviewProof(singleProof.json().data.id, false)).statusCode).toBe(200)
      expect((await app.inject({ url: path, headers: owner })).json().data).toMatchObject({
        status: 'quoted', paymentStatus: 'unpaid', paidAmount: 0, canPay: true, canSubmitProof: true
      })
      const results = await Promise.all([pay(), pay()])
      expect(results.map(row => row.statusCode).sort(), results.map(row => row.body).join()).toEqual([200, 409])
      expect((await pay()).statusCode).toBe(409)
      expect((await quote(15)).statusCode).toBe(409)
      expect(await prisma.walletTransaction.count({ where: { relatedId: id } })).toBe(1)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ balance: 8766 })
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id } })).toMatchObject({ paidAmount: 1234, paymentStatus: 'paid' })
      const prepared = async () => {
        const master = await createMaster()
        for (const sub of master.subOrders) {
          expect((await app.inject({ method: 'POST', headers, url: '/api/admin/v1/enterprise-sub-orders/' + sub.id + '/requote',
            payload: { amount: 1, enterpriseConfirmed: true } })).statusCode).toBe(200)
        }
        return { master, target: base + '/' + master.id, asset: await makeImage(master.id) }
      }
      // A 已锁定，开始扫描共用文件前让 B 取得行锁。两个事务均走真实接口和 SQL。
      const targetB = await prepared()
      const assetA = await makeImage(targetB.master.id)
      const sharedFiles = mediaReferences.findSharedMediaFiles
      let signalLocked!: () => void
      const lockedB = new Promise<void>(resolve => { signalLocked = resolve })
      const lockSpy = vi.spyOn(mediaDeletion, 'lockMediaAssets').mockImplementationOnce(async (tx, ids) => {
        await lock(tx, ids)
        signalLocked()
      })
      let submitting: Promise<Awaited<ReturnType<typeof submit>>> | undefined
      const scanSpy = vi.spyOn(mediaReferences, 'findSharedMediaFiles').mockImplementationOnce(async (tx, assets) => {
        submitting = Promise.resolve(submit(targetB.target, targetB.asset.id))
        await Promise.race([lockedB, submitting.then(() => { throw new Error('送审未取得图片锁') })])
        return sharedFiles(tx, assets)
      })
      try {
        const deleted = await remove(assetA.id)
        const submittedB = await submitting
        expect(deleted.statusCode, deleted.body).toBe(200)
        expect(deleted.json().data.items).toMatchObject([{ id: assetA.id, status: 'deleted' }])
        expect(submittedB?.statusCode, submittedB?.body).toBe(200)
        expect(await prisma.fileAsset.findMany({ where: { id: { in: [assetA.id, targetB.asset.id] } }, select: { id: true } }))
          .toEqual([{ id: targetB.asset.id }])
        expect(await prisma.transferProof.findMany({ where: { orderNo: 'enterprise:' + targetB.master.id }, select: { assetIds: true, reviewStatus: true } }))
          .toEqual([{ assetIds: [targetB.asset.id], reviewStatus: 'pending' }])
      } finally {
        scanSpy.mockRestore()
        lockSpy.mockRestore()
      }
      // 等待另一连接实际发出素材锁查询，避免仅凭请求发起顺序推断事务交错。
      const waitForAssetLock = async () => {
        for (let i = 0; i < 150; i++) {
          const rows = await prisma.$queryRaw<Array<{ pid: number }>>
            `SELECT ID AS pid FROM information_schema.PROCESSLIST WHERE DB = DATABASE() AND ID <> CONNECTION_ID()
             AND INFO LIKE '%FROM FileAsset FORCE INDEX%FOR UPDATE%'`
          if (rows.length) return
          await new Promise(resolve => setTimeout(resolve, 10))
        }
        throw new Error('未观察到并发素材锁查询')
      }
      for (const deleteFirst of [true, false]) {
        const pair = await prepared()
        const [b, a] = [pair.asset.id, (await makeImage(pair.master.id)).id].sort()
        const sendPair = async () => app.inject({ method: 'POST', url: pair.target + '/transfer-proofs', headers: owner,
          payload: { confirmedAmount: 200, assetIds: [b, a] } })
        const state = () => Promise.all([
          prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: pair.master.id }, include: { subOrders: { orderBy: { id: 'asc' } } } }),
          prisma.adminAuditLog.count({ where: { actorId: account.id, action: 'enterprise.transfer.submit' } }),
          prisma.transferProof.findMany({ where: { orderNo: 'enterprise:' + pair.master.id }, select: { assetIds: true, reviewStatus: true } })
        ])
        const before = await state()
        if (deleteFirst) {
          let sending: ReturnType<typeof sendPair> | undefined
          const scan = vi.spyOn(mediaReferences, 'findSharedMediaFiles').mockImplementationOnce(async (tx, assets) => {
            sending = sendPair()
            await waitForAssetLock()
            return sharedFiles(tx, assets)
          })
          try {
            const removed = await remove(a)
            const response = await sending
            expect(removed.statusCode, removed.body).toBe(200)
            expect(removed.json().data.items).toMatchObject([{ id: a, status: 'deleted' }])
            expect(response?.statusCode, response?.body).toBe(404)
            expect(await state()).toEqual(before)
            expect(await prisma.fileAsset.findMany({ where: { id: { in: [b, a] } }, select: { id: true } })).toEqual([{ id: b }])
          } finally { scan.mockRestore() }
        } else {
          let removing: ReturnType<typeof remove> | undefined
          const hold = vi.spyOn(mediaDeletion, 'lockMediaAssets').mockImplementationOnce(async (tx, ids) => {
            await lock(tx, ids)
            removing = remove(a)
            await waitForAssetLock()
          })
          try {
            const response = await sendPair()
            const removed = await removing
            expect(response.statusCode, response.body).toBe(200)
            expect(removed?.statusCode, removed?.body).toBe(200)
            expect(removed?.json().data).toMatchObject({ blocked: true, items: [{ id: a, status: 'blocked' }] })
            const [master, audits, proofs] = await state()
            expect(master.paymentStatus).toBe('proof_pending')
            expect(audits).toBe(before[1] + 1)
            expect(proofs).toEqual([{ assetIds: [b, a], reviewStatus: 'pending' }])
            expect(await prisma.fileAsset.count({ where: { id: { in: [b, a] } } })).toBe(2)
          } finally { hold.mockRestore() }
        }
      }
      const rejected = await prepared()
      const rejectedProof = await submit(rejected.target, rejected.asset.id)
      expect((await reviewProof(rejectedProof.json().data.id, false)).statusCode).toBe(200)
      expect((await fulfill(rejected.master.subOrders[0].id)).statusCode).toBe(200)
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: rejected.master.id } })).toMatchObject({
        status: 'partially_fulfilled', paymentStatus: 'unpaid', paidAmount: 0
      })
      const uploaded = await prepared()
      expect((await fulfill(uploaded.master.subOrders[0].id)).statusCode).toBe(200)
      expect((await submit(uploaded.target, uploaded.asset.id)).statusCode).toBe(409)
      const { master: conflict, target: conflictPath, asset: upload } = await prepared()
      const targetId = conflict.subOrders[0].id
      const [sentProof, completed] = await Promise.all([submit(conflictPath, upload.id), fulfill(targetId)])
      expect([sentProof.statusCode, completed.statusCode].sort()).toEqual([200, 409])
      const submitted = sentProof.statusCode === 200
      expect((await prisma.enterpriseRentalSubOrder.findUniqueOrThrow({ where: { id: targetId } })).status)
        .toBe(submitted ? conflict.subOrders[0].status : 'fulfilled')
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: conflict.id } })).toMatchObject({
        status: submitted ? 'quoted' : 'partially_fulfilled', paymentStatus: submitted ? 'proof_pending' : 'unpaid', paidAmount: 0
      })
      expect(await prisma.transferProof.count({ where: { orderNo: 'enterprise:' + conflict.id } })).toBe(submitted ? 1 : 0)
      expect(await prisma.adminAuditLog.count({ where: { targetId, action: 'enterprise.suborder.fulfill' } })).toBe(submitted ? 0 : 1)
      const race = await createMaster()
      const racePath = base + '/' + race.id
      const raceQuote = (index: number) => app.inject({ method: 'POST', headers,
        url: '/api/admin/v1/enterprise-sub-orders/' + race.subOrders[index].id + '/requote', payload: { amount: 1, enterpriseConfirmed: true } })
      expect((await raceQuote(0)).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: racePath + '/transfer-proof/upload', headers: owner })).statusCode).toBe(409)
      const racePay = () => app.inject({ method: 'POST', url: racePath + '/pay-wallet', headers: owner, payload: { paymentPassword: '123456', confirmedAmount: 200 } })
      expect((await racePay()).statusCode).toBe(409)
      expect((await raceQuote(1)).statusCode).toBe(200)
      const raceImage = await makeImage(race.id)
      const [wallet, proof] = await Promise.all([racePay(), submit(racePath, raceImage.id)])
      expect([wallet.statusCode, proof.statusCode].sort()).toEqual([200, 409])
      expect(await prisma.walletTransaction.count({ where: { relatedId: race.id } })).toBe(wallet.statusCode === 200 ? 1 : 0)
      expect(await prisma.transferProof.count({ where: { orderNo: 'enterprise:' + race.id } })).toBe(proof.statusCode === 200 ? 1 : 0)
    } catch (error) {
      failures.push(error)
    }
    try {
      await prisma.account.delete({ where: { id: staff.id } })
      const orders = await prisma.enterpriseMasterOrder.findMany({ where: { accountId: account.id } })
      await prisma.transferProof.deleteMany({ where: { orderNo: { in: orders.map(row => 'enterprise:' + row.id) } } })
      await prisma.fileAsset.deleteMany({ where: { uploadedBy: account.id } })
      await prisma.walletTransaction.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingMovement.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingLot.deleteMany({ where: { accountId: account.id } })
      await prisma.enterpriseRentalSubOrder.deleteMany({ where: { masterOrder: { accountId: account.id } } })
      await prisma.enterpriseMasterOrder.deleteMany({ where: { accountId: account.id } })
      await prisma.enterpriseBookingRequest.deleteMany({ where: { accountId: account.id } })
      await prisma.account.delete({ where: { id: account.id } })
    } catch (error) {
      failures.push(error)
    }
    if (failures.length > 1) throw new AggregateError(failures, '企业订单并发验证和清理均失败')
    if (failures.length) throw failures[0]
  })

  it('lets live platform staff record and review demands and converts once across both clients', async () => {
    const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const staff = await prisma.account.create({ data: { phone: '13800008996', userType: 'staff', staffScope: 'headquarters', nickname: '企业运营', passwordHash, roles } })
    const data = { companyName: ADMIN_ENTERPRISE_COMPANY, contactName: '需求负责人', contactPhone: '13800000000', businessScenario: 'enterprise_rental', vehicleCount: 2, attendeeCount: 8, contractRequired: false, startTime: '2026-12-01T09:00:00+08:00', endTime: '2026-12-02T18:00:00+08:00', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001' }
    let requestId: string | undefined
    try {
      const headers = { authorization: 'Bearer ' + await login(staff.phone) }
      const mobileBase = '/api/ops/v1/enterprise-bookings'
      const create = (payload: object) => app.inject({ method: 'POST', url: mobileBase, headers, payload })
      expect((await create({ ...data, contactPhone: '13800008995' })).statusCode).toBe(404)
      const created = await create(data)
      expect(created.statusCode, created.body).toBe(200)
      const booking = created.json().data
      requestId = booking.id
      expect(booking).toMatchObject({ accountId: customerId, metadata: { source: 'mobile_admin' } })
      const listed = await app.inject({ url: mobileBase + '?keyword=' + encodeURIComponent(booking.requestNo), headers })
      expect(listed.json().data.requests).toHaveLength(1)
      const review = (payload: object) => app.inject({ method: 'PATCH', url: mobileBase + '/' + booking.id, headers, payload: { expectedUpdatedAt: booking.updatedAt, ...payload } })
      expect((await review({ status: 'converted' })).statusCode).toBe(400)
      const reviewed = await review({ status: 'approved', reviewRemark: '已核实需求' })
      expect(reviewed.statusCode, reviewed.body).toBe(200)
      expect((await review({ riskNotes: '过期表单' })).statusCode).toBe(409)
      const convert = (mobile: boolean) => app.inject({ method: 'POST', url: `/api/${mobile ? 'ops' : 'admin'}/v1/enterprise-bookings/${booking.id}/convert`, headers: mobile ? headers : { authorization: `Bearer ${adminToken}` } })
      const results = await Promise.all([convert(true), convert(false)])
      for (const result of results) expect(result.statusCode, result.body).toBe(200)
      expect(results[0].json().data).toEqual(results[1].json().data)
      const master = await prisma.enterpriseMasterOrder.findMany({ where: { enterpriseRequestId: booking.id }, include: { subOrders: true } })
      expect(master).toHaveLength(1)
      expect(master[0].subOrders).toHaveLength(2)
      expect(await prisma.adminAuditLog.count({ where: { targetId: booking.id, action: 'enterprise.booking.convert' } })).toBe(1)
      const orderId = master[0].id
      await prisma.enterpriseMasterOrder.update({ where: { id: orderId }, data: { guaranteeAmount: 10345, paidAmount: 6789 } })
      const platformOrders = mobileBase + '/master-orders'
      const platformDetail = platformOrders + '/' + orderId
      const listedOrders = await app.inject({ url: platformOrders + '?status=quoted&keyword=' + master[0].masterOrderNo, headers })
      expect(listedOrders.statusCode, listedOrders.body).toBe(200)
      expect(listedOrders.json().data.items).toEqual([expect.objectContaining({ id: orderId, guaranteeAmount: 10345, paidAmount: 6789, _count: { subOrders: 2 } })])
      const excluded = await app.inject({ url: platformOrders + '?status=cancelled&keyword=' + master[0].masterOrderNo, headers })
      expect(excluded.json().data).toMatchObject({ items: [], total: 0 })
      const detail = await app.inject({ url: platformDetail, headers })
      expect(detail.statusCode, detail.body).toBe(200)
      expect(detail.json().data).toMatchObject({ id: orderId, subOrders: expect.any(Array), guaranteeLedgers: [], invoices: [] })
      for (const key of ['accountId', 'contractSnapshot', 'vehicleSnapshot']) expect(detail.json().data).not.toHaveProperty(key)
      const pcDetail = await app.inject({ url: '/api/admin/v1/enterprise-master-orders/' + orderId, headers: { authorization: `Bearer ${adminToken}` } })
      expect(pcDetail.statusCode, pcDetail.body).toBe(200)
      expect(pcDetail.json().data).toMatchObject({ guaranteeAmount: 10345, paidAmount: 6789 })
      expect((await app.inject({ url: platformDetail, headers: { authorization: `Bearer ${customerToken}` } })).statusCode).toBe(403)
      const roleCode = 'enterprise_manager_' + staff.id
      await prisma.adminRolePermission.create({ data: { roleCode, roleName: '企业需求管理', permissions: ['enterprise.bookings.manage'] } })
      try {
        await prisma.account.update({ where: { id: staff.id }, data: { roles: [{ ...roles[0], code: roleCode }] } })
        expect((await app.inject({ url: mobileBase, headers })).statusCode).toBe(200)
        for (const client of ['admin', 'ops']) {
          const proofBase = '/api/' + client + '/v1/enterprise-transfer-proofs'
          expect((await app.inject({ url: proofBase, headers })).statusCode).toBe(403)
          expect((await app.inject({ method: 'POST', url: proofBase + '/unknown/review', headers, payload: { action: 'reject', remark: '无权操作' } })).statusCode).toBe(403)
        }
        await prisma.account.update({ where: { id: staff.id }, data: { staffScope: 'store', adminStoreId: 'store_hz_001',
          roles: [{ id: 13, code: 'store_finance', type: 'admin', name: '门店财务' }] } })
        for (const client of ['admin', 'ops']) {
          expect((await app.inject({ url: '/api/' + client + '/v1/enterprise-transfer-proofs', headers })).statusCode).toBe(403)
        }
      } finally {
        await prisma.adminRolePermission.delete({ where: { roleCode } })
      }
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ url: mobileBase, headers })).statusCode).toBe(403)
      expect((await convert(true)).statusCode).toBe(403)
      expect((await app.inject({ url: platformDetail, headers })).statusCode).toBe(403)
    } finally {
      if (requestId) {
        await prisma.enterpriseRentalSubOrder.deleteMany({ where: { masterOrder: { enterpriseRequestId: requestId } } })
        await prisma.enterpriseMasterOrder.deleteMany({ where: { enterpriseRequestId: requestId } })
      }
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })
  it('creates user-side enterprise group booking requests with readiness fields', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/enterprise-bookings',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        companyName: ENTERPRISE_COMPANY,
        contactName: '张经理',
        contactPhone: '13800000000',
        contactEmail: 'team@example.com',
        businessScenario: 'team_building',
        vehicleCount: 4,
        attendeeCount: 28,
        startTime: '2026-07-01T09:00:00.000Z',
        endTime: '2026-07-03T18:00:00.000Z',
        pickupCity: '杭州',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        itinerary: '杭州集合，莫干山团建，两晚三天',
        budgetAmount: 68000,
        contractRequired: true,
        invoiceRequired: true,
        creditRequired: true,
        settlementMethod: 'monthly_settlement'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        requestNo: expect.stringMatching(/^EB\d{8}/),
        companyName: ENTERPRISE_COMPANY,
        businessScenario: 'team_building',
        budgetAmount: 68000,
        status: 'pending',
        statusText: '待运营评估',
        pickupStoreName: expect.any(String),
        readinessSummary: {
          requiredTotal: 4,
          readyTotal: 0,
          allRequiredReady: false,
          items: expect.arrayContaining([
            expect.objectContaining({ code: 'contract', label: '合同', status: 'pending' }),
            expect.objectContaining({ code: 'invoice', label: '发票', status: 'pending' }),
            expect.objectContaining({ code: 'credit', label: '授信', status: 'pending' }),
            expect.objectContaining({ code: 'settlement', label: '对公结算', status: 'pending' })
          ])
        }
      }
    })

    const record = await prisma.enterpriseBookingRequest.findUnique({
      where: {
        requestNo: response.json().data.requestNo
      }
    })
    expect(record?.budgetAmount).toBe(6800000)
    expect(record?.accountId).toBe(customerId)
    expect(record).not.toBeNull()
    if (!record) throw new Error('Enterprise booking fixture missing')
    const future = toEnterpriseBookingRequestPayload({ ...record, status: 'constructor', settlementStatus: 'future_status' })
    expect(future.statusText).toBe('状态待核查')
    expect(future.readinessSummary.items).toContainEqual(expect.objectContaining({ code: 'settlement', statusText: '状态待核查' }))
  })

  it('lets PC admin list, create and review enterprise booking readiness without fake settlement', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/enterprise-bookings',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        accountId: customerId,
        companyName: ADMIN_ENTERPRISE_COMPANY,
        contactName: '王经理',
        contactPhone: '13800000000',
        businessScenario: 'long_term_contract',
        vehicleCount: 8,
        attendeeCount: 40,
        startTime: '2026-08-01T09:00:00.000Z',
        endTime: '2026-08-31T18:00:00.000Z',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        budgetAmount: 188000,
        creditRequired: true,
        settlementMethod: 'offline_bank_transfer',
        riskNotes: '需要核验企业付款主体'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const requestNo = createResponse.json().data.requestNo as string

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/enterprise-bookings?keyword=${encodeURIComponent(ADMIN_ENTERPRISE_COMPANY)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        requests: [
          expect.objectContaining({
            requestNo,
            companyName: ADMIN_ENTERPRISE_COMPANY,
            budgetAmount: 188000,
            readinessSummary: expect.objectContaining({
              requiredTotal: 4,
              readyTotal: 0
            })
          })
        ],
        summary: expect.objectContaining({
          total: 1,
          pendingCount: expect.any(Number),
          budgetAmount: 188000
        })
      }
    })

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/enterprise-bookings/${encodeURIComponent(requestNo)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'approved',
        contractStatus: 'ready',
        invoiceStatus: 'pending',
        creditStatus: 'ready',
        settlementStatus: 'blocked',
        reviewRemark: '合同与授信已准备，对公收款待财务确认'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        requestNo,
        status: 'approved',
        readinessSummary: {
          requiredTotal: 4,
          readyTotal: 2,
          blockedTotal: 1,
          allRequiredReady: false
        },
        reviewedById: expect.any(String)
      }
    })

    const audit = await prisma.adminAuditLog.findFirst({
      where: {
        targetType: 'enterprise_booking_request',
        targetId: createResponse.json().data.id,
        action: 'enterprise.booking.review'
      }
    })
    expect(audit?.reason).toBe('合同与授信已准备，对公收款待财务确认')
  })

  it('PC 主单同一创建时间按编号稳定翻页', async () => {
    const prefix = `page-${crypto.randomUUID()}`
    const ids = ['a','b','c'].map(suffix => `${prefix}-${suffix}`)
    try {
      await prisma.enterpriseMasterOrder.createMany({ data: ids.map(id => ({ id, masterOrderNo: id, accountId: customerId, createdAt: new Date('2090-01-01T00:00:00Z') })) })
      for (const [index, expected] of [...ids].reverse().entries()) {
        const response = await app.inject({ url: `/api/admin/v1/enterprise-master-orders?keyword=${prefix}&accountId=${customerId}&page=${index+1}&pageSize=1`, headers: { authorization: `Bearer ${adminToken}` } })
        expect(response.statusCode).toBe(200); expect(response.json().data.items.map((row: { id: string }) => row.id)).toEqual([expected])
        expect(response.json().data.total).toBe(3)
      }
      const single = await app.inject({ url: `/api/admin/v1/enterprise-master-orders?keyword=${ids[1]}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(single.json().data).toMatchObject({ total: 1, items: [{ id: ids[1] }] })
    } finally { await prisma.enterpriseMasterOrder.deleteMany({ where: { id: { in: ids } } }) }
  })
  it('denies the unmapped admin invoice action without changing a paid and settled master order', async () => {
    const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const master = await prisma.enterpriseMasterOrder.create({ data: {
      masterOrderNo: `TEST-${crypto.randomUUID()}`, accountId: account.id,
      status: 'settled', paymentStatus: 'paid', totalAmount: 10000, actualAmount: 10000, paidAmount: 10000
    } })
    try {
      const response = await app.inject({
        method: 'POST', url: `/api/admin/v1/enterprise-master-orders/${master.id}/invoice`,
        headers: { authorization: `Bearer ${adminToken}` }
      })
      expect(response.statusCode).toBe(403)
      expect(await prisma.enterpriseInvoice.count({ where: { masterOrderId: master.id } })).toBe(0)
      expect(await prisma.enterpriseMasterOrder.findUniqueOrThrow({ where: { id: master.id } })).toEqual(master)
    } finally {
      await prisma.enterpriseMasterOrder.delete({ where: { id: master.id } })
    }
  })

  it('freezes and debits a shared guarantee only once and leaves an ineligible ledger unchanged', async () => {
    const account = await prisma.account.create({ data: {
      phone: `176${crypto.randomUUID().replace(/\D/g, '').padEnd(8, '0').slice(0, 8)}`,
      passwordHash: 'test-only', nickname: '企业共享保证金测试账户', userType: 'customer', roles: [], balance: 10000
    } })
    try {
      const master = await prisma.enterpriseMasterOrder.create({ data: {
        masterOrderNo: `TEST-${crypto.randomUUID()}`, accountId: account.id
      } })
      const createGuarantee = (status: string) => prisma.enterpriseGuaranteeLedger.create({ data: {
        guaranteeNo: `TEST-${crypto.randomUUID()}`, masterOrderId: master.id, accountId: account.id,
        guaranteeType: 'vehicle', amount: 10000, status, reason: '隔离测试'
      } })
      const pending = await createGuarantee('pending')
      const released = await createGuarantee('released')
      const pay = (id: string) => app.inject({
        method: 'POST', url: `/api/admin/v1/enterprise-guarantees/${id}/pay-wallet`,
        headers: { authorization: `Bearer ${adminToken}` }
      })
      expect((await pay(pending.id)).statusCode).toBe(403)
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: pending.id } })).toEqual(pending)
      expect(await prisma.walletTransaction.count({ where: { accountId: account.id } })).toBe(0)
      expect(await prisma.walletFreezeLedger.count({ where: { accountId: account.id } })).toBe(0)

      const operator = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
      const payDirect = (id: string) => payEnterpriseGuaranteeWithWallet(prisma, id, operator.id)
      await expect(payEnterpriseGuaranteeWithWallet(prisma, pending.id, crypto.randomUUID())).rejects.toMatchObject({ code: 'P2003' })
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: pending.id } })).toEqual(pending)
      expect((await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(10000)
      expect(await prisma.walletFundingLot.count({ where: { accountId: account.id } })).toBe(0)
      expect(await prisma.walletFundingMovement.count({ where: { accountId: account.id } })).toBe(0)
      expect(await prisma.walletFreezeLedger.count({ where: { accountId: account.id } })).toBe(0)
      const results = await Promise.all([payDirect(pending.id), payDirect(pending.id)])
      for (const result of results) {
        expect(result).toMatchObject({ guaranteeNo: pending.guaranteeNo, status: 'frozen', amount: 10000 })
      }
      await expect(payDirect(released.id)).rejects.toMatchObject({ statusCode: 409 })
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: pending.id } }))
        .toMatchObject({ status: 'frozen', frozenAmount: 10000 })
      expect(await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: released.id } })).toEqual(released)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).toMatchObject({ balance: 0 })
      expect(await prisma.walletFundingLot.findFirstOrThrow({ where: { accountId: account.id } })).toMatchObject({ remainingAmount: 0, consumedAmount: 10000 })
      expect(await prisma.walletFreezeLedger.findMany({ where: { accountId: account.id } }))
        .toEqual([expect.objectContaining({ relatedId: pending.id, amount: 10000 })])
      expect(await prisma.walletTransaction.findMany({ where: { accountId: account.id } }))
        .toEqual([expect.objectContaining({ relatedId: pending.id, amount: 10000 })])
    } finally {
      await prisma.walletTransaction.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFreezeLedger.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingMovement.deleteMany({ where: { accountId: account.id } })
      await prisma.walletFundingLot.deleteMany({ where: { accountId: account.id } })
      await prisma.enterpriseMasterOrder.deleteMany({ where: { accountId: account.id } })
      await prisma.account.delete({ where: { id: account.id } })
    }
  })
})
