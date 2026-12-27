import { sealSystemConfig } from '../../../backend/src/services/system-settings-service.js'
import { PrismaClient, type Prisma } from '../../../backend/node_modules/@prisma/client/index.js'
import { resolveAdminE2ETarget } from '../../../scripts/admin-e2e-target.mjs'

const e2eTarget = resolveAdminE2ETarget(process.env)
const API_BASE_URL = e2eTarget.apiBaseUrl

export async function withIsolatedDatabase<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  const identity = await fetch(new URL('/ready/identity', API_BASE_URL), {
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN! }
  })
  if (!identity.ok || (await identity.json()).data?.databaseName !== e2eTarget.databaseName) throw new Error('unexpected rental fixture backend')
  const prisma = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL })
  try {
    const [database] = await prisma.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`
    if (database?.name !== e2eTarget.databaseName) throw new Error('unexpected rental fixture database')
    return await prisma.$transaction(run)
  } finally {
    await prisma.$disconnect()
  }
}

export async function fundWalletFixture(customerPhone: string, amount: number, withdrawable = false) {
  await withIsolatedDatabase(async tx => {
    const account = await tx.account.findUniqueOrThrow({ where: { phone: customerPhone } })
    const lot = await tx.walletFundingLot.create({ data: {
      accountId: account.id, fundingType: withdrawable ? 'commission' : 'recharge_principal', sourceType: 'pc_wallet_fixture',
      sourceId: crypto.randomUUID(), originalAmount: amount, remainingAmount: amount, withdrawableAmount: withdrawable ? amount : 0
    } })
    await tx.walletFundingMovement.create({ data: {
      accountId: account.id, lotId: lot.id, movementType: 'credit', amount, description: '浏览器测试钱包入账'
    } })
    await tx.account.update({ where: { id: account.id }, data: { balance: { increment: amount } } })
  })
}

export async function prepareRentalFixture(returnTime: string, customerPhone: string, walletAmountCents = 0) {
  return withIsolatedDatabase(async tx => {
      const account = await tx.account.findUniqueOrThrow({ where: { phone: customerPhone } })
      if (walletAmountCents > 0) {
        const lot = await tx.walletFundingLot.create({ data: {
          accountId: account.id, fundingType: 'recharge_principal', sourceType: 'pc_rental_contract_fixture',
          sourceId: crypto.randomUUID(), originalAmount: walletAmountCents, remainingAmount: walletAmountCents
        } })
        await tx.walletFundingMovement.create({ data: {
          accountId: account.id, lotId: lot.id, movementType: 'credit',
          amount: walletAmountCents, description: '售后浏览器测试充值本金'
        } })
        await tx.account.update({ where: { id: account.id }, data: { balance: { increment: walletAmountCents } } })
      }
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
      const notice = await tx.rentalRuleDocument.findUniqueOrThrow({ where: { productType: 'vehicle' } })
      if (!vehicle.brandModelProfileId) throw new Error('missing rental fixture brand model')
      const payment = sealSystemConfig('payment', { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' })
      await tx.systemConfig.upsert({
        where: { category: 'payment' },
        create: { category: 'payment', value: payment },
        update: { value: payment }
      })
      await ensureRentalPrices(tx, account.id)
      const assets = await Promise.all(['front', 'back'].map(side => tx.fileAsset.create({ data: {
        kind: 'image', url: `https://example.test/${side}.png`, path: `${side}.png`, filename: `${side}.png`,
        mimeType: 'image/png', size: 68, uploadedBy: account.id, storageProvider: 'oss',
        objectKey: `private/users/${account.id}/driver-license/${crypto.randomUUID()}-${side}.png`
      } })))
      const session = await tx.driverLicenseOcrSession.create({ data: {
        accountId: account.id, frontAssetId: assets[0].id, backAssetId: assets[1].id, name: '张三',
        licenseNo: '330102199001011234', carClass: 'C1', validTo: new Date(new Date(returnTime).getTime() + 86400000),
        expiresAt: new Date(Date.now() + 600000)
      } })
      return { rentalNoticeVersion: notice.version, ocrToken: session.id }
  })
}

export async function preparePendingSalesFixture() {
  return withIsolatedDatabase(async tx => {
    const buyer = await tx.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const actor = await tx.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    return tx.salesTransactionOrder.create({ data: {
      orderNo: `PCSALE${crypto.randomUUID()}`, businessType: 'new_vehicle_sale', saleMode: 'preorder', status: 'pending_payment',
      buyerAccountId: buyer.id, createdById: actor.id, totalAmountCents: 5000,
      resourceSnapshot: {}, feeSnapshot: [{ id: 'sale-total', name: '成交价', feeType: 'sale_total', amountCents: 5000 }]
    }, select: { orderNo: true } })
  })
}

export async function ensureRentalPrices(tx: Prisma.TransactionClient, accountId: string) {
  const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
  if (!vehicle.brandModelProfileId) throw new Error('missing rental fixture brand model')
  const rule = { active: true, reason: '浏览器租赁交接测试', createdById: accountId }
  await tx.vehicleRentalPriceRule.upsert({ where: { id: 'pc-e2e-rental-store' }, update: {}, create: {
    ...rule, id: 'pc-e2e-rental-store', name: '交接测试门店价', kind: 'replacement', amountCents: 68000,
    targets: { create: { targetKey: 'handoff-store', storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId } }
  } })
  await tx.vehicleRentalPriceRule.upsert({ where: { id: 'pc-e2e-rental-vehicle' }, update: {}, create: {
    ...rule, id: 'pc-e2e-rental-vehicle', name: '交接测试车辆差额', kind: 'vehicle_add', amountCents: 0,
    targets: { create: { targetKey: 'handoff-vehicle', vehicleId: vehicle.id } }
  } })
}
