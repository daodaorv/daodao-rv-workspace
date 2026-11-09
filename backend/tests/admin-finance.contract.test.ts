import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''
let invitedCustomerId = ''
let orderId = ''

const ORDER_NO = 'ADMIN_FINANCE_ORDER'
const INVITE_REWARD_SOURCE = 'finance_settlement_fixture'
const REPORT_SELF_ORDER_NO = 'ADMIN_FINANCE_REPORT_SELF'
const REPORT_HOSTING_ORDER_NO = 'ADMIN_FINANCE_REPORT_HOSTING'
const REPORT_CANCELLED_ORDER_NO = 'ADMIN_FINANCE_REPORT_CANCELLED'
const REPORT_SH_ORDER_NO = 'ADMIN_FINANCE_REPORT_SH'
const REPORT_SELF_VEHICLE_ID = 'vehicle_finance_report_self'
const REPORT_HOSTING_VEHICLE_ID = 'vehicle_finance_report_hosting'
const REPORT_SH_VEHICLE_ID = 'vehicle_finance_report_sh'
const REPORT_ORDER_NOS = [REPORT_SELF_ORDER_NO, REPORT_HOSTING_ORDER_NO, REPORT_CANCELLED_ORDER_NO, REPORT_SH_ORDER_NO]
const REPORT_VEHICLE_IDS = [REPORT_SELF_VEHICLE_ID, REPORT_HOSTING_VEHICLE_ID, REPORT_SH_VEHICLE_ID]
const REFUND_CREATE_SECOND_CONFIRM_TEXT = '确认创建退款单'
const REFUND_APPROVE_SECOND_CONFIRM_TEXT = '确认通过退款审核'
const REFUND_REJECT_SECOND_CONFIRM_TEXT = '确认驳回退款审核'
const GUARANTEE_CREATE_SECOND_CONFIRM_TEXT = '确认冻结保证金'
const GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT = '确认扣减保证金'
const GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT = '确认释放保证金'

type FinancialPostingRow = {
  postingType: string
  direction: string
  status: string
  amount: number
  accountId: string | null
  orderNo: string | null
  relatedType: string
  relatedId: string
  channel: string | null
  channelTransactionNo: string | null
  idempotencyKey: string | null
  debitAccountCode: string | null
  debitAccountName: string | null
  creditAccountCode: string | null
  creditAccountName: string | null
  metadata: unknown
}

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
  return payload.data.token as string
}

async function cleanupFinanceFixture() {
  const order = await prisma.order.findUnique({
    where: { orderNo: ORDER_NO },
    select: { id: true }
  })
  const reportOrders = await prisma.order.findMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    },
    select: {
      id: true
    }
  })
  const reportOrderIds = reportOrders.map((item) => item.id)
  const guaranteeIds = await prisma.orderGuaranteeLedger.findMany({
    where: { orderNo: ORDER_NO },
    select: { id: true }
  }).catch(() => [])

  await prisma.$executeRawUnsafe("DELETE FROM `FinancialPostingLedger` WHERE `orderNo` = ?", ORDER_NO).catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `FinancialPostingLedger` WHERE `relatedType` = ?", 'channel_reconciliation_difference').catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `ChannelReconciliationDifference`").catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `ChannelReconciliationBatch`").catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `ReconciliationFile` WHERE `scope` = ?", 'finance').catch(() => undefined)
  await prisma.walletFreezeLedger.deleteMany({
    where: {
      relatedType: 'order_guarantee_ledger',
      relatedId: {
        in: guaranteeIds.map((guarantee) => guarantee.id)
      }
    }
  }).catch(() => undefined)

  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: {
        in: [
          'payment_refund',
          'order_guarantee_ledger',
          'invite_reward_ledger',
          'channel_reconciliation_difference',
          'channel_reconciliation_batch'
        ]
      }
    }
  }).catch(() => undefined)
  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: 'invite_reward_ledger',
      relatedId: {
        in: (
          await prisma.inviteRewardLedger.findMany({
            where: { rewardSource: { startsWith: INVITE_REWARD_SOURCE } },
            select: { id: true }
          })
        ).map((ledger) => ledger.id)
      }
    }
  }).catch(() => undefined)
  await prisma.inviteRewardLedger.deleteMany({
    where: { rewardSource: { startsWith: INVITE_REWARD_SOURCE } }
  }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`OrderGuaranteeLedger\` WHERE \`orderNo\` = '${ORDER_NO}'`).catch(() => undefined)
  await prisma
    .$executeRawUnsafe(
      `DELETE FROM \`WalletTransaction\` WHERE \`relatedType\` = 'payment_refund' AND \`relatedId\` IN (SELECT \`id\` FROM \`PaymentRefund\` WHERE \`orderNo\` = '${ORDER_NO}')`
    )
    .catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`PaymentRefund\` WHERE \`orderNo\` = '${ORDER_NO}'`).catch(() => undefined)
  await prisma.paymentRefund.deleteMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    }
  }).catch(() => undefined)

  await prisma.walletTransaction.deleteMany({
    where: {
      relatedId: {
        in: [ORDER_NO, order?.id ?? '', ...REPORT_ORDER_NOS, ...reportOrderIds]
      }
    }
  })
  await prisma.payment.deleteMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    }
  }).catch(() => undefined)
  await prisma.orderIncidentVendorSettlementLedger.deleteMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    }
  }).catch(() => undefined)
  await prisma.orderIncidentExpenseReview.deleteMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    }
  }).catch(() => undefined)
  await prisma.orderStatusLog.deleteMany({
    where: {
      orderId: {
        in: reportOrderIds
      }
    }
  }).catch(() => undefined)
  await prisma.orderIncidentReport.deleteMany({
    where: {
      orderId: {
        in: reportOrderIds
      }
    }
  }).catch(() => undefined)
  await prisma.order.deleteMany({
    where: {
      orderNo: {
        in: REPORT_ORDER_NOS
      }
    }
  }).catch(() => undefined)
  await prisma.hostingVehicleBinding.deleteMany({
    where: {
      vehicleId: {
        in: REPORT_VEHICLE_IDS
      }
    }
  }).catch(() => undefined)
  await prisma.vehicleLock.deleteMany({
    where: {
      vehicleId: {
        in: REPORT_VEHICLE_IDS
      }
    }
  }).catch(() => undefined)
  await prisma.vehicle.deleteMany({
    where: {
      id: {
        in: REPORT_VEHICLE_IDS
      }
    }
  }).catch(() => undefined)

  if (!order) {
    return
  }

  await prisma.transferProof.deleteMany({
    where: { orderNo: ORDER_NO }
  })
  await prisma.payment.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.orderStatusLog.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.order.delete({
    where: { id: order.id }
  })

  await prisma.account.update({
    where: { id: customerId },
    data: { balance: 500000 }
  }).catch(() => undefined)
}

async function getFinancialPostings(relatedType: string, relatedId: string) {
  return prisma.$queryRawUnsafe<FinancialPostingRow[]>(
    "SELECT `postingType`, `direction`, `status`, `amount`, `accountId`, `orderNo`, `relatedType`, `relatedId`, `channel`, `channelTransactionNo`, `idempotencyKey`, `debitAccountCode`, `debitAccountName`, `creditAccountCode`, `creditAccountName`, `metadata` FROM `FinancialPostingLedger` WHERE `relatedType` = ? AND `relatedId` = ? ORDER BY `createdAt` ASC", relatedType, relatedId
  )
}

async function createFinanceFixture() {
  await cleanupFinanceFixture()

  await prisma.account.update({
    where: { id: customerId },
    data: { balance: 500000 }
  })

  const order = await prisma.order.create({
    data: {
      orderNo: ORDER_NO,
      accountId: customerId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-05-20T10:00:00.000Z'),
      returnTime: new Date('2026-05-22T10:00:00.000Z'),
      status: 'paid',
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin finance fixture',
      contactName: 'Admin Finance User',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-FINANCE'
    }
  })

  await prisma.payment.create({
    data: {
      paymentNo: 'PMADMIN001',
      orderId: order.id,
      orderNo: ORDER_NO,
      paymentMethod: 'balance',
      amount: 240000,
      status: 'success',
      paidAt: new Date('2026-05-20T10:05:00.000Z')
    }
  })

  await prisma.walletTransaction.create({
    data: {
      accountId: customerId,
      type: 'EXPENSE',
      source: 'ORDER_PAYMENT',
      status: 'success',
      amount: 240000,
      balanceAfter: 260000,
      description: 'admin finance fixture order payment',
      relatedType: 'order',
      relatedId: order.id
    }
  })

  orderId = order.id
}

async function createOperatingReportFixture() {
  await prisma.vehicle.createMany({
    data: [
      {
        id: REPORT_SELF_VEHICLE_ID,
        storeId: 'store_hz_001',
        name: '财务报表自营车',
        brand: '叨叨',
        model: 'Finance-S',
        vehicleType: 'rv',
        status: 'available',
        seats: 4,
        beds: 2,
        transmission: 'automatic',
        fuelType: 'diesel',
        image: '/static/report-self.jpg',
        images: ['/static/report-self.jpg'],
        features: [],
        tags: [],
        licensePlate: 'FIN-SELF-1',
        sourceType: 'self_operated'
      },
      {
        id: REPORT_HOSTING_VEHICLE_ID,
        storeId: 'store_hz_001',
        name: '财务报表托管车',
        brand: '叨叨',
        model: 'Finance-H',
        vehicleType: 'rv',
        status: 'available',
        seats: 4,
        beds: 2,
        transmission: 'automatic',
        fuelType: 'diesel',
        image: '/static/report-hosting.jpg',
        images: ['/static/report-hosting.jpg'],
        features: [],
        tags: [],
        licensePlate: 'FIN-HOST-1',
        sourceType: 'hosting'
      },
      {
        id: REPORT_SH_VEHICLE_ID,
        storeId: 'store_sh_001',
        name: '财务报表上海车',
        brand: '叨叨',
        model: 'Finance-SH',
        vehicleType: 'rv',
        status: 'available',
        seats: 4,
        beds: 2,
        transmission: 'automatic',
        fuelType: 'diesel',
        image: '/static/report-sh.jpg',
        images: ['/static/report-sh.jpg'],
        features: [],
        tags: [],
        licensePlate: 'FIN-SH-1',
        sourceType: 'self_operated'
      }
    ]
  })

  await prisma.hostingVehicleBinding.create({
    data: {
      accountId: customerId,
      vehicleId: REPORT_HOSTING_VEHICLE_ID,
      status: 'active',
      sourceType: 'hosting',
      plateNumber: 'FIN-HOST-1',
      location: '杭州西湖门店',
      contractNo: 'CONTRACT-FINANCE-REPORT',
      revenueSharePercent: 40
    }
  })

  const selfOrder = await prisma.order.create({
    data: {
      orderNo: REPORT_SELF_ORDER_NO,
      accountId: customerId,
      vehicleId: REPORT_SELF_VEHICLE_ID,
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-06-10T10:00:00.000Z'),
      returnTime: new Date('2026-06-12T10:00:00.000Z'),
      status: 'completed',
      totalAmount: 120000,
      actualAmount: 120000,
      insuranceType: 'basic',
      remarks: 'finance operating report self order',
      contactName: '财务报表用户',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-FINANCE-REPORT',
      createdAt: new Date('2026-06-10T09:00:00.000Z')
    }
  })
  const hostingOrder = await prisma.order.create({
    data: {
      orderNo: REPORT_HOSTING_ORDER_NO,
      accountId: customerId,
      vehicleId: REPORT_HOSTING_VEHICLE_ID,
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-06-14T10:00:00.000Z'),
      returnTime: new Date('2026-06-16T10:00:00.000Z'),
      status: 'completed',
      totalAmount: 100000,
      actualAmount: 100000,
      insuranceType: 'basic',
      remarks: 'finance operating report hosting order',
      contactName: '财务报表用户',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-FINANCE-REPORT',
      createdAt: new Date('2026-06-14T09:00:00.000Z')
    }
  })
  const cancelledOrder = await prisma.order.create({
    data: {
      orderNo: REPORT_CANCELLED_ORDER_NO,
      accountId: customerId,
      vehicleId: REPORT_SELF_VEHICLE_ID,
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-06-18T10:00:00.000Z'),
      returnTime: new Date('2026-06-20T10:00:00.000Z'),
      status: 'cancelled',
      totalAmount: 90000,
      actualAmount: 90000,
      insuranceType: 'basic',
      remarks: 'finance operating report cancelled order',
      contactName: '财务报表取消用户',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-FINANCE-REPORT',
      createdAt: new Date('2026-06-18T09:00:00.000Z')
    }
  })
  const shOrder = await prisma.order.create({
    data: {
      orderNo: REPORT_SH_ORDER_NO,
      accountId: customerId,
      vehicleId: REPORT_SH_VEHICLE_ID,
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001',
      pickupTime: new Date('2026-06-20T10:00:00.000Z'),
      returnTime: new Date('2026-06-22T10:00:00.000Z'),
      status: 'completed',
      totalAmount: 80000,
      actualAmount: 80000,
      insuranceType: 'basic',
      remarks: 'finance operating report shanghai order',
      contactName: '财务报表上海用户',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-FINANCE-REPORT',
      createdAt: new Date('2026-06-20T09:00:00.000Z')
    }
  })

  await prisma.payment.createMany({
    data: [
      {
        paymentNo: 'PMREPORTSELF001',
        orderId: selfOrder.id,
        orderNo: selfOrder.orderNo,
        paymentMethod: 'balance',
        amount: 120000,
        status: 'success',
        paidAt: new Date('2026-06-10T10:05:00.000Z')
      },
      {
        paymentNo: 'PMREPORTHOST001',
        orderId: hostingOrder.id,
        orderNo: hostingOrder.orderNo,
        paymentMethod: 'wechat',
        amount: 100000,
        status: 'success',
        paidAt: new Date('2026-06-14T10:05:00.000Z')
      },
      {
        paymentNo: 'PMREPORTSH001',
        orderId: shOrder.id,
        orderNo: shOrder.orderNo,
        paymentMethod: 'alipay',
        amount: 80000,
        status: 'success',
        paidAt: new Date('2026-06-20T10:05:00.000Z')
      }
    ]
  })
  const hostingPayment = await prisma.payment.findUniqueOrThrow({
    where: {
      paymentNo: 'PMREPORTHOST001'
    }
  })

  await prisma.paymentRefund.create({
    data: {
      refundNo: 'RFREPORTHOST001',
      paymentId: hostingPayment.id,
      paymentNo: hostingPayment.paymentNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      amount: 10000,
      reason: '财务经营报表退款',
      status: 'succeeded',
      reviewRemark: '经营报表测试退款',
      reviewedAt: new Date('2026-06-15T09:00:00.000Z'),
      reviewedById: customerId
    }
  })

  const incident = await prisma.orderIncidentReport.create({
    data: {
      orderId: hostingOrder.id,
      reportNo: 'IRFINANCEREPORT001',
      reportType: 'accident',
      description: '经营质量报表事故单',
      imageUrls: ['https://example.com/finance-incident.jpg'],
      contactPhone: '13800000000',
      address: '杭州西湖门店',
      status: 'reported',
      createdAt: new Date('2026-06-15T12:00:00.000Z')
    }
  })

  const validExpense = await prisma.orderIncidentExpenseReview.create({
    data: {
      expenseNo: 'EXFINANCETAX001',
      incidentId: incident.id,
      reportNo: incident.reportNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      expenseType: 'repair_invoice',
      vendorName: '财务报表维修供应商',
      invoiceNo: 'INV-FIN-TAX-001',
      amount: 30000,
      taxAmount: 1800,
      description: '经营报表税票有效费用',
      attachments: ['https://example.com/finance-tax-expense-1.jpg'],
      status: 'approved',
      reviewRemark: '税票已校验',
      reviewedAt: new Date('2026-06-16T09:00:00.000Z'),
      reviewedById: customerId,
      taxValidationStatus: 'valid',
      taxValidationRemark: '税票有效',
      taxValidationAttachments: ['https://example.com/finance-tax-validation.pdf'],
      taxValidatedAt: new Date('2026-06-16T10:00:00.000Z'),
      taxValidatedById: customerId,
      createdAt: new Date('2026-06-16T08:00:00.000Z')
    }
  })

  await prisma.orderIncidentExpenseReview.create({
    data: {
      expenseNo: 'EXFINANCETAX002',
      incidentId: incident.id,
      reportNo: incident.reportNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      expenseType: 'repair_invoice',
      vendorName: '财务报表维修供应商',
      amount: 12000,
      taxAmount: 600,
      description: '经营报表待税票校验费用',
      attachments: ['https://example.com/finance-tax-expense-2.jpg'],
      status: 'approved',
      reviewRemark: '等待税票补齐',
      reviewedAt: new Date('2026-06-17T09:00:00.000Z'),
      reviewedById: customerId,
      taxValidationStatus: 'unchecked',
      createdAt: new Date('2026-06-17T08:00:00.000Z')
    }
  })

  await prisma.orderIncidentExpenseReview.create({
    data: {
      expenseNo: 'EXFINANCETAX003',
      incidentId: incident.id,
      reportNo: incident.reportNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      expenseType: 'repair_invoice',
      vendorName: '财务报表待审供应商',
      amount: 5000,
      taxAmount: 300,
      description: '经营报表待审核费用不计入税务缺口',
      attachments: ['https://example.com/finance-tax-expense-3.jpg'],
      status: 'pending',
      taxValidationStatus: 'unchecked',
      createdAt: new Date('2026-06-17T10:00:00.000Z')
    }
  })

  await prisma.orderIncidentExpenseReview.create({
    data: {
      expenseNo: 'EXFINANCETAX004',
      incidentId: incident.id,
      reportNo: incident.reportNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      expenseType: 'rescue_service',
      vendorName: '财务报表道路救援供应商',
      amount: 8000,
      taxAmount: 0,
      description: '经营报表税票不适用费用',
      attachments: ['https://example.com/finance-tax-expense-4.jpg'],
      status: 'approved',
      reviewRemark: '救援服务无税票场景已确认',
      reviewedAt: new Date('2026-06-17T11:00:00.000Z'),
      reviewedById: customerId,
      taxValidationStatus: 'not_applicable',
      taxValidationRemark: '道路救援服务不适用税票',
      taxValidatedAt: new Date('2026-06-17T11:30:00.000Z'),
      taxValidatedById: customerId,
      createdAt: new Date('2026-06-17T11:00:00.000Z')
    }
  })

  await prisma.orderIncidentVendorSettlementLedger.create({
    data: {
      settlementNo: 'VSFINANCETAX001',
      expenseId: validExpense.id,
      expenseNo: validExpense.expenseNo,
      incidentId: incident.id,
      reportNo: incident.reportNo,
      orderId: hostingOrder.id,
      orderNo: hostingOrder.orderNo,
      accountId: customerId,
      expenseType: validExpense.expenseType,
      vendorName: validExpense.vendorName,
      invoiceNo: validExpense.invoiceNo,
      payableAmount: 24000,
      taxAmount: 1200,
      payeeAccountName: '财务报表维修供应商',
      payeeAccountNo: '6222000000000000',
      payeeBankName: '测试银行',
      plannedPayAt: new Date('2026-06-20T09:00:00.000Z'),
      settlementRemark: '经营报表供应商结算税额',
      attachments: ['https://example.com/finance-vendor-settlement.pdf'],
      status: 'pending',
      createdAt: new Date('2026-06-18T08:00:00.000Z')
    }
  })
}

async function createInviteRewardFixture(input?: {
  source?: string
  rewardStatus?: string
  rewardType?: string
  rewardAmount?: number
  riskStatus?: string
}) {
  const source = input?.source ?? INVITE_REWARD_SOURCE

  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: 'invite_reward_ledger',
      relatedId: {
        in: (
          await prisma.inviteRewardLedger.findMany({
            where: { rewardSource: source },
            select: { id: true }
          })
        ).map((ledger) => ledger.id)
      }
    }
  })
  await prisma.inviteRewardLedger.deleteMany({
    where: {
      rewardSource: source
    }
  })

  return prisma.inviteRewardLedger.create({
    data: {
      inviterAccountId: customerId,
      invitedAccountId: invitedCustomerId,
      rewardAmount: input?.rewardAmount ?? 1500,
      rewardStatus: input?.rewardStatus ?? 'pending',
      rewardSource: source,
      rewardType: input?.rewardType ?? 'cash',
      riskStatus: input?.riskStatus ?? 'clear',
      settledAt: null
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customer, invitedCustomer] = await Promise.all([
    prisma.account.findUnique({
      where: { phone: '13800000000' }
    }),
    prisma.account.findUnique({
      where: { phone: '13600000000' }
    })
  ])

  if (!customer || !invitedCustomer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  invitedCustomerId = invitedCustomer.id
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await createFinanceFixture()
})

afterEach(async () => {
  await cleanupFinanceFixture()
})

afterAll(async () => {
  await cleanupFinanceFixture()
  await app.close()
})

describe('admin finance contract', () => {
  it('returns store accounting, owner income, and platform gross margin report', async () => {
    await createOperatingReportFixture()

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/operating-report?from=2026-06-01&to=2026-06-30&storeId=store_hz_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        period: {
          from: '2026-06-01',
          to: '2026-06-30'
        },
        summary: {
          storeCount: 1,
          orderCount: 2,
          paymentCount: 2,
          refundCount: 1,
          grossRevenue: 2200,
          refundAmount: 100,
          netRevenue: 2100,
          ownerIncome: 360,
          platformGrossMargin: 1740,
          grossMarginRate: 82.86,
          channelCount: 2,
          totalOrderCount: 3,
          cancelledOrderCount: 1,
          cancellationRate: 33.33,
          incidentCount: 1,
          incidentOrderCount: 1,
          incidentRate: 33.33,
          accidentIncidentCount: 1,
          accidentOrderCount: 1,
          accidentRate: 33.33,
          taxReadiness: expect.objectContaining({
            expenseCount: 4,
            approvedExpenseCount: 3,
            expenseAmount: 550,
            expenseTaxAmount: 27,
            validTaxExpenseCount: 1,
            uncheckedTaxExpenseCount: 1,
            notApplicableTaxExpenseCount: 1,
            invoiceMissingCount: 1,
            vendorSettlementCount: 1,
            pendingVendorSettlementCount: 1,
            vendorSettlementPayableAmount: 240,
            vendorSettlementTaxAmount: 12,
            requiredTaxExpenseCount: 2,
            readyExpenseCount: 2,
            missingTaxValidationCount: 1,
            ready: false,
            missingItems: expect.arrayContaining([
              '缺少发票号费用 1 条',
              '待税票校验费用 1 条',
              '待供应商结算 1 条'
            ])
          })
        },
        cityRecords: [
          expect.objectContaining({
            cityId: '330100',
            cityName: expect.any(String),
            storeCount: 1,
            orderCount: 2,
            paymentCount: 2,
            refundCount: 1,
            grossRevenue: 2200,
            refundAmount: 100,
            netRevenue: 2100,
            ownerIncome: 360,
            platformGrossMargin: 1740,
            grossMarginRate: 82.86,
            totalOrderCount: 3,
            cancelledOrderCount: 1,
            cancellationRate: 33.33,
            incidentCount: 1,
            incidentOrderCount: 1,
            incidentRate: 33.33,
            accidentIncidentCount: 1,
            accidentOrderCount: 1,
            accidentRate: 33.33,
            taxReadiness: expect.objectContaining({
              expenseCount: 4,
              approvedExpenseCount: 3,
              expenseAmount: 550,
              expenseTaxAmount: 27,
              notApplicableTaxExpenseCount: 1,
              vendorSettlementPayableAmount: 240,
              vendorSettlementTaxAmount: 12,
              ready: false
            }),
            channelSettlementRecords: expect.arrayContaining([
              expect.objectContaining({
                channel: 'balance',
                netRevenue: 1200
              }),
              expect.objectContaining({
                channel: 'wechat',
                netRevenue: 900
              })
            ])
          })
        ],
        stores: [
          expect.objectContaining({
            storeId: 'store_hz_001',
            storeName: expect.any(String),
            orderCount: 2,
            paymentCount: 2,
            refundCount: 1,
            grossRevenue: 2200,
            refundAmount: 100,
            netRevenue: 2100,
            ownerIncome: 360,
            platformGrossMargin: 1740,
            grossMarginRate: 82.86,
            totalOrderCount: 3,
            cancelledOrderCount: 1,
            cancellationRate: 33.33,
            incidentCount: 1,
            incidentOrderCount: 1,
            incidentRate: 33.33,
            accidentIncidentCount: 1,
            accidentOrderCount: 1,
            accidentRate: 33.33,
            taxReadiness: expect.objectContaining({
              expenseCount: 4,
              approvedExpenseCount: 3,
              expenseAmount: 550,
              expenseTaxAmount: 27,
              notApplicableTaxExpenseCount: 1,
              invoiceMissingCount: 1,
              vendorSettlementCount: 1,
              pendingVendorSettlementCount: 1,
              vendorSettlementTaxAmount: 12,
              ready: false
            }),
            channelSettlementRecords: expect.arrayContaining([
              expect.objectContaining({
                channel: 'balance',
                paymentCount: 1,
                refundCount: 0,
                grossRevenue: 1200,
                refundAmount: 0,
                netRevenue: 1200
              }),
              expect.objectContaining({
                channel: 'wechat',
                paymentCount: 1,
                refundCount: 1,
                grossRevenue: 1000,
                refundAmount: 100,
                netRevenue: 900
              })
            ])
          })
        ],
        channelSettlementRecords: expect.arrayContaining([
          expect.objectContaining({
            channel: 'balance',
            paymentCount: 1,
            refundCount: 0,
            grossRevenue: 1200,
            refundAmount: 0,
            netRevenue: 1200
          }),
          expect.objectContaining({
            channel: 'wechat',
            paymentCount: 1,
            refundCount: 1,
            grossRevenue: 1000,
            refundAmount: 100,
            netRevenue: 900
          })
        ]),
        taxReadiness: expect.objectContaining({
          expenseCount: 4,
          approvedExpenseCount: 3,
          expenseAmount: 550,
          expenseTaxAmount: 27,
          validTaxExpenseCount: 1,
          uncheckedTaxExpenseCount: 1,
          notApplicableTaxExpenseCount: 1,
          invoiceMissingCount: 1,
          vendorSettlementCount: 1,
          pendingVendorSettlementCount: 1,
          vendorSettlementPayableAmount: 240,
          vendorSettlementTaxAmount: 12,
          requiredTaxExpenseCount: 2,
          readyExpenseCount: 2,
          missingTaxValidationCount: 1,
          ready: false
        }),
        incidentTypeRecords: [
          expect.objectContaining({
            reportType: 'accident',
            incidentCount: 1,
            incidentOrderCount: 1
          })
        ],
        ownerIncomeRecords: [
          expect.objectContaining({
            orderNo: REPORT_HOSTING_ORDER_NO,
            vehicleId: REPORT_HOSTING_VEHICLE_ID,
            ownerAccountId: customerId,
            revenueSharePercent: 40,
            orderAmount: 1000,
            refundAmount: 100,
            netAmount: 900,
            ownerIncome: 360,
            platformIncome: 540,
            settleDate: '2026-06-16'
          })
        ]
      }
    })
  })

  it('returns city operating records across stores and cities', async () => {
    await createOperatingReportFixture()

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/operating-report?from=2026-06-01&to=2026-06-30',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    const data = response.json().data
    expect(data.summary).toMatchObject({
      storeCount: 2,
      orderCount: 3,
      paymentCount: 3,
      grossRevenue: 3000,
      refundAmount: 100,
      netRevenue: 2900,
      ownerIncome: 360,
      platformGrossMargin: 2540,
      totalOrderCount: 4,
      cancelledOrderCount: 1,
      cancellationRate: 25,
      incidentOrderCount: 1,
      incidentRate: 25,
      accidentOrderCount: 1,
      accidentRate: 25
    })
    expect(data.cityRecords).toEqual([
      expect.objectContaining({
        cityId: '330100',
        cityName: expect.any(String),
        storeCount: 1,
        orderCount: 2,
        paymentCount: 2,
        refundCount: 1,
        grossRevenue: 2200,
        refundAmount: 100,
        netRevenue: 2100,
        ownerIncome: 360,
        platformGrossMargin: 1740,
        grossMarginRate: 82.86,
        totalOrderCount: 3,
        cancelledOrderCount: 1,
        cancellationRate: 33.33,
        incidentOrderCount: 1,
        incidentRate: 33.33,
        accidentOrderCount: 1,
        accidentRate: 33.33
      }),
      expect.objectContaining({
        cityId: '310000',
        cityName: expect.any(String),
        storeCount: 1,
        orderCount: 1,
        paymentCount: 1,
        refundCount: 0,
        grossRevenue: 800,
        refundAmount: 0,
        netRevenue: 800,
        ownerIncome: 0,
        platformGrossMargin: 800,
        grossMarginRate: 100,
        totalOrderCount: 1,
        cancelledOrderCount: 0,
        cancellationRate: 0,
        incidentOrderCount: 0,
        incidentRate: 0,
        accidentOrderCount: 0,
        accidentRate: 0,
        channelSettlementRecords: [
          expect.objectContaining({
            channel: 'alipay',
            netRevenue: 800
          })
        ]
      })
    ])
  })

  it('settles pending cash invite rewards into inviter wallet ledgers', async () => {
    const reward = await createInviteRewardFixture()
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/invite-rewards?status=pending&source=${INVITE_REWARD_SOURCE}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        rewards: expect.arrayContaining([
          expect.objectContaining({
            id: reward.id,
            inviterAccountId: customerId,
            invitedAccountId: invitedCustomerId,
            rewardAmount: 15,
            rewardStatus: 'pending',
            rewardSource: INVITE_REWARD_SOURCE,
            rewardType: 'cash',
            riskStatus: 'clear',
            walletTransaction: null,
            inviter: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            }),
            invited: expect.objectContaining({
              id: invitedCustomerId,
              phone: '13600000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const settleResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${reward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'finance settlement verified'
      }
    })

    expect(settleResponse.statusCode).toBe(200)
    expect(settleResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: reward.id,
        rewardStatus: 'granted',
        rewardAmount: 15,
        settledAt: expect.any(String),
        walletTransaction: expect.objectContaining({
          type: 'INCOME',
          source: 'INVITE_REWARD',
          status: 'success',
          amount: 15,
          relatedType: 'invite_reward_ledger',
          relatedId: reward.id
        })
      })
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    expect(accountAfter.balance).toBe(accountBefore.balance + reward.rewardAmount)

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${await login('13800000000')}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            source: 'INVITE_REWARD',
            amount: 15,
            relatedType: 'invite_reward_ledger',
            relatedId: reward.id
          })
        ])
      }
    })

    const exportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(exportResponse.statusCode).toBe(200)
    const exportPayload = exportResponse.json()
    expect(exportPayload).toMatchObject({
      data: {
        file: {
          id: expect.any(String),
          fileNo: expect.stringMatching(/^FRC/),
          fileName: expect.stringMatching(/^finance-reconciliation-/),
          contentType: 'text/csv; charset=utf-8',
          downloadUrl: expect.stringMatching(/^\/api\/admin\/v1\/finance\/reconciliation\/files\/.+\/download$/)
        },
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'wallet_transaction',
            source: 'INVITE_REWARD',
            relatedType: 'invite_reward_ledger',
            relatedId: reward.id
          })
        ])
      }
    })

    const downloadResponse = await app.inject({
      method: 'GET',
      url: exportPayload.data.file.downloadUrl,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(downloadResponse.statusCode).toBe(200)
    expect(downloadResponse.headers['content-type']).toContain('text/csv')
    expect(downloadResponse.headers['content-disposition']).toContain(exportPayload.data.file.fileName)
    expect(downloadResponse.body).toContain('wallet_transaction')

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${reward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'duplicate settlement'
      }
    })

    expect(duplicateResponse.statusCode).toBe(409)

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: 'finance.invite_reward.settle',
        targetType: 'invite_reward_ledger',
        targetId: reward.id
      }
    })
    expect(auditCount).toBe(1)
  })

  it('exports financial postings with general ledger account mapping', async () => {
    const guaranteeResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderId,
        guaranteeType: 'rental_deposit',
        amount: 1200,
        reason: 'collect rental deposit for GL mapping',
        secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      }
    })
    expect(guaranteeResponse.statusCode).toBe(200)
    const guaranteeId = guaranteeResponse.json().data.id as string

    const postings = await getFinancialPostings('order_guarantee_ledger', guaranteeId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'guarantee_freeze',
        debitAccountCode: '1122.01',
        debitAccountName: '客户保证金应收',
        creditAccountCode: '2241.01',
        creditAccountName: '客户保证金负债'
      })
    ])

    const exportResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31&orderNo=${ORDER_NO}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(exportResponse.statusCode).toBe(200)
    expect(exportResponse.json()).toMatchObject({
      data: {
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'financial_posting',
            postingType: 'guarantee_freeze',
            debitAccountCode: '1122.01',
            creditAccountCode: '2241.01',
            relatedType: 'order_guarantee_ledger',
            relatedId: guaranteeId
          })
        ])
      }
    })
  })

  it('imports channel reconciliation differences from a stored internal file and persists review rows', async () => {
    const exportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-05-01&to=2026-05-31&paymentMethod=balance',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(exportResponse.statusCode).toBe(200)
    const exportPayload = exportResponse.json()
    const internalFileId = exportPayload.data.file.id as string

    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/reconciliation/channel-diffs',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        provider: 'balance',
        internalFileId,
        channelStatementFileName: 'balance-statement-2026-05.csv',
        channelStatementCsv: [
          'trade_no,amount,status',
          'PMADMIN001,2399.00,SUCCESS',
          'PM_CHANNEL_ONLY,55.00,SUCCESS'
        ].join('\n')
      }
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload).toMatchObject({
      code: 0,
      data: {
        batch: {
          id: expect.any(String),
          batchNo: expect.stringMatching(/^FRD/),
          provider: 'balance',
          status: 'pending_review',
          internalFileId,
          internalFileName: expect.stringMatching(/^finance-reconciliation-/),
          channelStatementFileName: 'balance-statement-2026-05.csv',
          differenceCount: 2,
          pendingDifferenceCount: 2
        },
        summary: {
          internalCount: 1,
          channelCount: 2,
          matchedCount: 0,
          amountMismatchCount: 1,
          internalMissingCount: 1,
          channelMissingCount: 0,
          duplicateChannelTransactionCount: 0,
          totalDifferenceCount: 2
        },
        differences: expect.arrayContaining([
          expect.objectContaining({
            type: 'amount_mismatch',
            transactionId: 'PMADMIN001',
            internalAmount: 2400,
            channelAmount: 2399,
            reviewAction: '核对渠道实收/实退金额、手续费和退款拆分'
          }),
          expect.objectContaining({
            type: 'internal_missing',
            transactionId: 'PM_CHANNEL_ONLY',
            channelAmount: 55,
            reviewAction: '检查支付回调、退款回调或财务入账是否漏入库'
          })
        ])
      }
    })

    const storedBatches = await prisma.$queryRawUnsafe<Array<{
      id: string
      batchNo: string
      provider: string
      status: string
      internalFileId: string | null
    }>>(
      "SELECT `id`, `batchNo`, `provider`, `status`, `internalFileId` FROM `ChannelReconciliationBatch` WHERE `id` = ?", payload.data.batch.id
    )
    expect(storedBatches).toHaveLength(1)
    expect(storedBatches[0]).toMatchObject({
      batchNo: payload.data.batch.batchNo,
      provider: 'balance',
      status: 'pending_review',
      internalFileId
    })

    const storedDifferences = await prisma.$queryRawUnsafe<Array<{
      differenceType: string
      transactionId: string
      internalAmount: number | null
      channelAmount: number | null
    }>>(
      "SELECT `differenceType`, `transactionId`, `internalAmount`, `channelAmount` FROM `ChannelReconciliationDifference` WHERE `batchId` = ? ORDER BY `differenceType` ASC", payload.data.batch.id
    )
    expect(storedDifferences).toEqual([
      {
        differenceType: 'amount_mismatch',
        transactionId: 'PMADMIN001',
        internalAmount: 240000,
        channelAmount: 239900
      },
      {
        differenceType: 'internal_missing',
        transactionId: 'PM_CHANNEL_ONLY',
        internalAmount: null,
        channelAmount: 5500
      }
    ])
  })

  it('reviews channel reconciliation differences and closes the batch when all rows are handled', async () => {
    const exportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-05-01&to=2026-05-31&paymentMethod=balance',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(exportResponse.statusCode).toBe(200)

    const importResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/reconciliation/channel-diffs',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        provider: 'balance',
        internalFileId: exportResponse.json().data.file.id,
        channelStatementFileName: 'balance-statement-review.csv',
        channelStatementCsv: [
          'trade_no,amount,status',
          'PMADMIN001,2399.00,SUCCESS',
          'PM_CHANNEL_ONLY_REVIEW,55.00,SUCCESS'
        ].join('\n')
      }
    })
    expect(importResponse.statusCode).toBe(200)
    const importPayload = importResponse.json()
    const [amountMismatch, internalMissing] = importPayload.data.differences as Array<{ id: string; type: string }>
    expect(amountMismatch?.type).toBe('amount_mismatch')
    expect(internalMissing?.type).toBe('internal_missing')

    const resolveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${amountMismatch.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'resolve',
        remark: '已核对渠道手续费差异，转入财务调整'
      }
    })
    expect(resolveResponse.statusCode).toBe(200)
    expect(resolveResponse.json()).toMatchObject({
      code: 0,
      data: {
        batch: {
          id: importPayload.data.batch.id,
          status: 'partially_resolved',
          differenceCount: 2,
          pendingDifferenceCount: 1
        },
        difference: {
          id: amountMismatch.id,
          status: 'resolved',
          reviewRemark: '已核对渠道手续费差异，转入财务调整',
          reviewedById: expect.any(String),
          reviewedAt: expect.any(String)
        }
      }
    })

    const ignoreResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${internalMissing.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'ignore',
        remark: '渠道测试交易，确认无需调整'
      }
    })
    expect(ignoreResponse.statusCode).toBe(200)
    expect(ignoreResponse.json()).toMatchObject({
      code: 0,
      data: {
        batch: {
          id: importPayload.data.batch.id,
          status: 'resolved',
          pendingDifferenceCount: 0
        },
        difference: {
          id: internalMissing.id,
          status: 'ignored',
          reviewRemark: '渠道测试交易，确认无需调整',
          reviewedById: expect.any(String),
          reviewedAt: expect.any(String)
        }
      }
    })

    const storedRows = await prisma.$queryRawUnsafe<Array<{
      status: string
      reviewRemark: string | null
      reviewedById: string | null
      reviewedAt: Date | null
    }>>(
      "SELECT `status`, `reviewRemark`, `reviewedById`, `reviewedAt` FROM `ChannelReconciliationDifference` WHERE `batchId` = ? ORDER BY `differenceType` ASC", importPayload.data.batch.id
    )
    expect(storedRows).toEqual([
      expect.objectContaining({
        status: 'resolved',
        reviewRemark: '已核对渠道手续费差异，转入财务调整',
        reviewedById: expect.any(String),
        reviewedAt: expect.any(Date)
      }),
      expect.objectContaining({
        status: 'ignored',
        reviewRemark: '渠道测试交易，确认无需调整',
        reviewedById: expect.any(String),
        reviewedAt: expect.any(Date)
      })
    ])

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: 'finance.reconciliation.channel_diff.review',
        targetType: 'channel_reconciliation_difference'
      }
    })
    expect(auditCount).toBe(2)
  })

  it('creates a financial adjustment posting for a resolved channel reconciliation difference', async () => {
    const exportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-05-01&to=2026-05-31&paymentMethod=balance',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(exportResponse.statusCode).toBe(200)

    const importResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/reconciliation/channel-diffs',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        provider: 'balance',
        internalFileId: exportResponse.json().data.file.id,
        channelStatementFileName: 'balance-statement-adjustment.csv',
        channelStatementCsv: [
          'trade_no,amount,status',
          'PMADMIN001,2399.00,SUCCESS'
        ].join('\n')
      }
    })
    expect(importResponse.statusCode).toBe(200)
    const importPayload = importResponse.json()
    const [difference] = importPayload.data.differences as Array<{ id: string; type: string }>
    expect(difference?.type).toBe('amount_mismatch')

    const pendingAdjustmentResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${difference.id}/adjustment`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        remark: '未复核前禁止调整',
        secondConfirmText: '确认生成渠道对账调整凭证'
      }
    })
    expect(pendingAdjustmentResponse.statusCode).toBe(409)

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${difference.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'resolve',
        remark: '已核对渠道手续费差异，生成调整凭证'
      }
    })
    expect(reviewResponse.statusCode).toBe(200)

    const mismatchSecondConfirmResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${difference.id}/adjustment`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        remark: '渠道实收少 1 元，记入对账调整',
        secondConfirmText: '确认生成'
      }
    })
    expect(mismatchSecondConfirmResponse.statusCode).toBe(400)
    expect(mismatchSecondConfirmResponse.json().message).toBe('channel reconciliation adjustment second confirmation mismatch')

    const adjustmentResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${difference.id}/adjustment`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        remark: '渠道实收少 1 元，记入对账调整',
        secondConfirmText: '确认生成渠道对账调整凭证'
      }
    })
    expect(adjustmentResponse.statusCode).toBe(200)
    expect(adjustmentResponse.json()).toMatchObject({
      code: 0,
      data: {
        difference: {
          id: difference.id,
          status: 'resolved',
          adjustmentPostingId: expect.any(String),
          adjustmentPostingNo: expect.any(String),
          adjustmentRemark: '渠道实收少 1 元，记入对账调整',
          adjustedById: expect.any(String),
          adjustedAt: expect.any(String)
        },
        posting: {
          postingType: 'channel_reconciliation_adjustment',
          direction: 'adjustment',
          status: 'posted',
          amount: 1,
          relatedType: 'channel_reconciliation_difference',
          relatedId: difference.id,
          channel: 'balance',
          channelTransactionNo: 'PMADMIN001',
          debitAccountCode: '6602.04',
          debitAccountName: '渠道对账调整损益',
          creditAccountCode: '1122.02',
          creditAccountName: '渠道对账应收调整'
        }
      }
    })

    const postings = await getFinancialPostings('channel_reconciliation_difference', difference.id)
    expect(postings).toHaveLength(1)
    expect(postings[0]).toMatchObject({
      postingType: 'channel_reconciliation_adjustment',
      direction: 'adjustment',
      status: 'posted',
      amount: 100,
      relatedType: 'channel_reconciliation_difference',
      relatedId: difference.id,
      channel: 'balance',
      channelTransactionNo: 'PMADMIN001',
      idempotencyKey: `channel_reconciliation_difference:${difference.id}:adjustment`,
      debitAccountCode: '6602.04',
      debitAccountName: '渠道对账调整损益',
      creditAccountCode: '1122.02',
      creditAccountName: '渠道对账应收调整'
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/reconciliation/channel-differences/${difference.id}/adjustment`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        remark: '重复生成调整凭证',
        secondConfirmText: '确认生成渠道对账调整凭证'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const auditRows = await prisma.adminAuditLog.findMany({
      where: {
        module: 'finance',
        action: 'finance.reconciliation.channel_diff.adjustment',
        targetType: 'channel_reconciliation_difference',
        targetId: difference.id
      },
      select: {
        metadata: true
      }
    })
    expect(auditRows).toHaveLength(1)
    expect(auditRows[0]?.metadata).toMatchObject({
      highRiskSecondConfirm: true,
      secondConfirmText: '确认生成渠道对账调整凭证'
    })
  })

  it('rejects invite rewards that are not finance-settleable', async () => {
    const couponReward = await createInviteRewardFixture({
      source: `${INVITE_REWARD_SOURCE}_coupon`,
      rewardType: 'coupon',
      rewardAmount: 0
    })

    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${couponReward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'coupon cannot be cash-settled'
      }
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({
      code: 409,
      data: null
    })
  })

  it('lists payment orders with account and order summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments?status=success&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        payments: expect.arrayContaining([
          expect.objectContaining({
            paymentNo: 'PMADMIN001',
            orderNo: ORDER_NO,
            orderId,
            paymentMethod: 'balance',
            status: 'success',
            amount: 2400,
            customer: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('returns payment detail with refund and wallet traceability', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments/PMADMIN001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        payment: expect.objectContaining({
          paymentNo: 'PMADMIN001',
          orderNo: ORDER_NO,
          amount: 2400,
          status: 'success'
        }),
        order: expect.objectContaining({
          orderNo: ORDER_NO,
          status: 'paid'
        }),
        customer: expect.objectContaining({
          id: customerId,
          phone: '13800000000'
        }),
        walletTransactions: expect.arrayContaining([
          expect.objectContaining({
            source: 'ORDER_PAYMENT',
            relatedId: orderId
          })
        ]),
        refunds: []
      }
    })
  })

  it('creates and approves a refund with wallet refund ledger writeback', async () => {
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    const createRefundResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 100,
        reason: 'customer negotiated refund',
        secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(createRefundResponse.statusCode).toBe(200)
    expect(createRefundResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        refundNo: expect.any(String),
        paymentNo: 'PMADMIN001',
        orderNo: ORDER_NO,
        amount: 100,
        status: 'pending',
        reason: 'customer negotiated refund'
      })
    })

    const refundId = createRefundResponse.json().data.id as string

    const pendingRefundsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/refunds?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingRefundsResponse.statusCode).toBe(200)
    expect(pendingRefundsResponse.json()).toMatchObject({
      data: {
        refunds: expect.arrayContaining([
          expect.objectContaining({
            id: refundId,
            refundNo: createRefundResponse.json().data.refundNo,
            status: 'pending'
          })
        ])
      }
    })

    const approveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'finance approved',
        secondConfirmText: REFUND_APPROVE_SECOND_CONFIRM_TEXT
      }
    })

    expect(approveResponse.statusCode).toBe(200)
    expect(approveResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: refundId,
        action: 'approve',
        status: 'succeeded',
        orderStatus: 'paid',
        walletTransaction: expect.objectContaining({
          type: 'INCOME',
          source: 'REFUND',
          amount: 100,
          relatedType: 'payment_refund',
          relatedId: refundId
        })
      })
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    expect(accountAfter.balance).toBe(accountBefore.balance + 10000)

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${await login('13800000000')}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            source: 'REFUND',
            amount: 100,
            relatedType: 'payment_refund',
            relatedId: refundId
          })
        ])
      }
    })

    const postings = await getFinancialPostings('payment_refund', refundId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'refund_wallet',
        direction: 'outbound',
        status: 'posted',
        amount: 10000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'wallet',
        channelTransactionNo: approveResponse.json().data.walletTransaction.id,
        idempotencyKey: `payment_refund:${refundId}:posted`,
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: REFUND_APPROVE_SECOND_CONFIRM_TEXT
        })
      })
    ])

    const auditRows = await prisma.adminAuditLog.findMany({
      where: {
        module: 'finance',
        targetType: 'payment_refund',
        targetId: refundId,
        action: {
          in: ['finance.refund.create', 'finance.refund.approve']
        }
      },
      orderBy: {
        createdAt: 'asc'
      },
      select: {
        action: true,
        metadata: true
      }
    })
    expect(auditRows).toHaveLength(2)
    expect(auditRows).toEqual([
      expect.objectContaining({
        action: 'finance.refund.create',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
        })
      }),
      expect.objectContaining({
        action: 'finance.refund.approve',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: REFUND_APPROVE_SECOND_CONFIRM_TEXT
        })
      })
    ])
  })

  it('requires fixed second confirmation text before refund create and review actions', async () => {
    const mismatchCreateResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 100,
        reason: 'customer negotiated refund',
        secondConfirmText: '确认退款'
      }
    })
    expect(mismatchCreateResponse.statusCode).toBe(400)
    expect(mismatchCreateResponse.json().message).toBe('finance refund second confirmation mismatch')

    const createRefundResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 100,
        reason: 'customer negotiated refund',
        secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
      }
    })
    expect(createRefundResponse.statusCode).toBe(200)
    const refundId = createRefundResponse.json().data.id as string

    const mismatchApproveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'finance approved',
        secondConfirmText: REFUND_REJECT_SECOND_CONFIRM_TEXT
      }
    })
    expect(mismatchApproveResponse.statusCode).toBe(400)
    expect(mismatchApproveResponse.json().message).toBe('finance refund second confirmation mismatch')

    const rejectResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: 'finance rejected',
        secondConfirmText: REFUND_REJECT_SECOND_CONFIRM_TEXT
      }
    })
    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: refundId,
        action: 'reject',
        status: 'rejected',
        reviewRemark: 'finance rejected'
      })
    })

    const auditRows = await prisma.adminAuditLog.findMany({
      where: {
        module: 'finance',
        targetType: 'payment_refund',
        targetId: refundId,
        action: {
          in: ['finance.refund.create', 'finance.refund.reject']
        }
      },
      orderBy: {
        createdAt: 'asc'
      },
      select: {
        action: true,
        metadata: true
      }
    })
    expect(auditRows).toHaveLength(2)
    expect(auditRows).toEqual([
      expect.objectContaining({
        action: 'finance.refund.create',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
        })
      }),
      expect.objectContaining({
        action: 'finance.refund.reject',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: REFUND_REJECT_SECOND_CONFIRM_TEXT
        })
      })
    ])
  })

  it('rejects refund amounts above the remaining refundable payment amount', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 2500,
        reason: 'too much',
        secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({
      code: 409,
      data: null
    })
  })

  it('reserves an in-progress refund before accepting another refund request', async () => {
    const first = await app.inject({
      method: 'POST', url: '/api/admin/v1/finance/refunds',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { paymentNo: 'PMADMIN001', amount: 2000, reason: 'first refund', secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT }
    })
    expect(first.statusCode).toBe(200)
    await prisma.paymentRefund.update({ where: { id: first.json().data.id }, data: { status: 'processing' } })

    const second = await app.inject({
      method: 'POST', url: '/api/admin/v1/finance/refunds',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { paymentNo: 'PMADMIN001', amount: 500, reason: 'second refund', secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT }
    })
    expect(second.statusCode).toBe(409)
    expect(await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).toBe(1)
  })

  it.each([100, 2400])('refund of a completed rental keeps fulfillment completed (¥%i)', async amount => {
    await prisma.order.update({ where: { orderNo: ORDER_NO }, data: { status: 'completed' } })
    const created = await app.inject({
      method: 'POST', url: '/api/admin/v1/finance/refunds',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { paymentNo: 'PMADMIN001', amount, reason: 'post-fulfillment adjustment', secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT }
    })
    expect(created.statusCode).toBe(200)
    const approved = await app.inject({
      method: 'PATCH', url: `/api/admin/v1/finance/refunds/${created.json().data.id}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action: 'approve', secondConfirmText: REFUND_APPROVE_SECOND_CONFIRM_TEXT }
    })
    expect(approved.statusCode).toBe(200)
    expect(approved.json().data.orderStatus).toBe('completed')
    expect((await prisma.order.findUniqueOrThrow({ where: { orderNo: ORDER_NO } })).status).toBe('completed')
    expect((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: created.json().data.id } })).status).toBe('succeeded')
  })

  it('exports reconciliation rows for payments, refunds, and wallet transactions', async () => {
    const createRefundResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 88,
        reason: 'export fixture',
        secondConfirmText: REFUND_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(createRefundResponse.statusCode).toBe(200)

    const refundId = createRefundResponse.json().data.id as string
    const approveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'include in export',
        secondConfirmText: REFUND_APPROVE_SECOND_CONFIRM_TEXT
      }
    })

    expect(approveResponse.statusCode).toBe(200)

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        summary: expect.objectContaining({
          paymentCount: expect.any(Number),
          refundCount: expect.any(Number),
          walletTransactionCount: expect.any(Number),
          paymentAmount: expect.any(Number),
          refundAmount: expect.any(Number)
        }),
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'payment',
            paymentNo: 'PMADMIN001',
            orderNo: ORDER_NO
          }),
          expect.objectContaining({
            category: 'refund',
            refundId,
            orderNo: ORDER_NO
          }),
          expect.objectContaining({
            category: 'wallet_transaction',
            source: 'REFUND',
            relatedId: refundId
          })
        ]),
        csvText: expect.stringContaining('PMADMIN001')
      }
    })
  })

  it('exports reconciliation rows even when legacy financial postings contain null posting type', async () => {
    const legacyPostingId = `legacy-finance-${Date.now()}`
    const legacyPostingNo = `FPL-LEGACY-${Date.now()}`

    await prisma.$executeRawUnsafe(
      'ALTER TABLE `FinancialPostingLedger` MODIFY COLUMN `postingType` VARCHAR(191) NULL'
    )

    try {
      await prisma.$executeRawUnsafe(
        "\n          INSERT INTO `FinancialPostingLedger` (\n            `id`, `postingNo`, `postingType`, `direction`, `status`, `amount`,\n            `accountId`, `orderId`, `orderNo`, `relatedType`, `relatedId`,\n            `channel`, `channelTransactionNo`, `idempotencyKey`,\n            `debitAccountCode`, `debitAccountName`, `creditAccountCode`, `creditAccountName`,\n            `description`, `postedAt`, `createdAt`, `updatedAt`\n          ) VALUES (\n            ?, ?, NULL, 'legacy_outbound', 'posted', 1200,\n            ?, ?, ?, 'legacy_fixture', ?,\n            NULL, NULL, ?,\n            NULL, NULL, NULL, NULL,\n            'legacy posting row', NOW(3), NOW(3), NOW(3)\n          )\n        ", legacyPostingId, legacyPostingNo, customerId, orderId, ORDER_NO, legacyPostingId, `legacy-idempotency-${legacyPostingId}`
      )

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31',
        headers: {
          authorization: `Bearer ${adminToken}`
        }
      })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({
        code: 0,
        data: {
          rows: expect.arrayContaining([
            expect.objectContaining({
              category: 'financial_posting',
              postingNo: legacyPostingNo,
              postingType: '',
              direction: 'legacy_outbound',
              orderNo: ORDER_NO,
              accountId: customerId,
              relatedType: 'legacy_fixture',
              relatedId: legacyPostingId,
              description: 'legacy posting row'
            })
          ]),
          csvText: expect.stringContaining(legacyPostingNo)
        }
      })
    } finally {
      await prisma.$executeRawUnsafe(
        "DELETE FROM `FinancialPostingLedger` WHERE `id` = ?", legacyPostingId
      ).catch(() => undefined)
      await prisma.$executeRawUnsafe(
        'ALTER TABLE `FinancialPostingLedger` MODIFY COLUMN `postingType` VARCHAR(191) NOT NULL'
      )
    }
  })

  it('lists wallet transactions globally with account filters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/wallet-transactions?accountId=${encodeURIComponent(customerId)}&type=EXPENSE&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        transactions: expect.arrayContaining([
          expect.objectContaining({
            accountId: customerId,
            type: 'EXPENSE',
            source: 'ORDER_PAYMENT',
            status: 'success',
            amount: 2400,
            relatedType: 'order',
            relatedId: orderId,
            account: expect.objectContaining({
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('creates and lists rental and violation guarantee ledgers with audit trace', async () => {
    const mismatchResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'rental deposit freeze',
        secondConfirmText: '确认冻结'
      }
    })
    expect(mismatchResponse.statusCode).toBe(400)
    expect(mismatchResponse.json().message).toBe('finance guarantee second confirmation mismatch')

    const rentalResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'rental deposit freeze',
        secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(rentalResponse.statusCode).toBe(200)
    const rentalGuaranteeId = rentalResponse.json().data.id as string
    expect(rentalResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        guaranteeNo: expect.any(String),
        orderNo: ORDER_NO,
        orderId,
        accountId: customerId,
        guaranteeType: 'rental_deposit',
        status: 'frozen',
        amount: 3000,
        frozenAmount: 3000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'rental deposit freeze'
      })
    })

    const rentalWalletFreeze = await prisma.walletFreezeLedger.findFirst({
      where: {
        accountId: customerId,
        relatedType: 'order_guarantee_ledger',
        relatedId: rentalGuaranteeId
      }
    })
    expect(rentalWalletFreeze).toMatchObject({
      freezeType: 'rental_deposit',
      status: 'active',
      amount: 300000,
      remainingAmount: 300000,
      reason: 'rental deposit freeze'
    })

    const rentalPostings = await getFinancialPostings('order_guarantee_ledger', rentalGuaranteeId)
    expect(rentalPostings).toEqual([
      expect.objectContaining({
        postingType: 'guarantee_freeze',
        direction: 'freeze',
        status: 'posted',
        amount: 300000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'wallet_freeze',
        channelTransactionNo: rentalWalletFreeze?.freezeNo,
        idempotencyKey: `order_guarantee_ledger:${rentalGuaranteeId}:freeze`
      })
    ])

    const violationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'violation_deposit',
        amount: 1200,
        reason: 'traffic violation guarantee',
        secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(violationResponse.statusCode).toBe(200)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/guarantees?guaranteeType=rental_deposit&orderNo=${encodeURIComponent(ORDER_NO)}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        guarantees: expect.arrayContaining([
          expect.objectContaining({
            id: rentalResponse.json().data.id,
            guaranteeNo: rentalResponse.json().data.guaranteeNo,
            orderNo: ORDER_NO,
            guaranteeType: 'rental_deposit',
            customer: expect.objectContaining({
              phone: '13800000000'
            }),
            order: expect.objectContaining({
              orderNo: ORDER_NO
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const auditRows = await prisma.adminAuditLog.findMany({
      where: {
        module: 'finance',
        action: 'finance.guarantee.create',
        targetType: 'order_guarantee_ledger',
        targetId: rentalResponse.json().data.id
      },
      select: {
        metadata: true
      }
    })

    expect(auditRows).toHaveLength(1)
    expect(auditRows[0]?.metadata).toMatchObject({
      highRiskSecondConfirm: true,
      secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
    })
  })

  it('releases and deducts guarantee balances with audit trace', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'violation_deposit',
        amount: 2000,
        reason: 'violation deposit freeze',
        secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const guaranteeId = createResponse.json().data.id as string
    const accountBeforeDeduct = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    const mismatchDeductResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 300,
        remark: 'traffic ticket',
        secondConfirmText: GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      }
    })
    expect(mismatchDeductResponse.statusCode).toBe(400)
    expect(mismatchDeductResponse.json().message).toBe('finance guarantee second confirmation mismatch')

    const deductResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 300,
        remark: 'traffic ticket',
        secondConfirmText: GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
      }
    })

    expect(deductResponse.statusCode).toBe(200)
    expect(deductResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: guaranteeId,
        action: 'deduct',
        status: 'partially_deducted',
        amount: 2000,
        frozenAmount: 1700,
        deductedAmount: 300,
        releasedAmount: 0,
        operationRemark: 'traffic ticket'
      })
    })

    const accountAfterDeduct = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    expect(accountAfterDeduct.balance).toBe(accountBeforeDeduct.balance - 30000)

    const deductTransaction = await prisma.walletTransaction.findFirst({
      where: {
        accountId: customerId,
        relatedType: 'order_guarantee_ledger',
        relatedId: guaranteeId,
        source: 'GUARANTEE_DEDUCTION'
      }
    })
    expect(deductTransaction).toMatchObject({
      type: 'EXPENSE',
      status: 'success',
      amount: 30000,
      balanceAfter: accountAfterDeduct.balance
    })

    const releaseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'release',
        amount: 1700,
        remark: 'remaining guarantee released',
        secondConfirmText: GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      }
    })

    expect(releaseResponse.statusCode).toBe(200)
    expect(releaseResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: guaranteeId,
        action: 'release',
        status: 'deducted',
        frozenAmount: 0,
        deductedAmount: 300,
        releasedAmount: 1700,
        operationRemark: 'remaining guarantee released'
      })
    })

    const walletFreeze = await prisma.walletFreezeLedger.findFirst({
      where: {
        relatedType: 'order_guarantee_ledger',
        relatedId: guaranteeId
      }
    })
    expect(walletFreeze).toMatchObject({
      status: 'released',
      remainingAmount: 0,
      deductedAmount: 30000,
      releasedAmount: 170000
    })

    const postings = await getFinancialPostings('order_guarantee_ledger', guaranteeId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'guarantee_freeze',
        direction: 'freeze',
        amount: 200000,
        status: 'posted',
        idempotencyKey: `order_guarantee_ledger:${guaranteeId}:freeze`
      }),
      expect.objectContaining({
        postingType: 'guarantee_deduct',
        direction: 'outbound',
        amount: 30000,
        status: 'posted',
        channel: 'wallet',
        channelTransactionNo: deductTransaction?.id,
        idempotencyKey: `order_guarantee_ledger:${guaranteeId}:deduct:30000`
      }),
      expect.objectContaining({
        postingType: 'guarantee_release',
        direction: 'release',
        amount: 170000,
        status: 'posted',
        channel: 'wallet_freeze',
        channelTransactionNo: walletFreeze?.freezeNo,
        idempotencyKey: `order_guarantee_ledger:${guaranteeId}:release:170000`
      })
    ])

    const auditRows = await prisma.adminAuditLog.findMany({
      where: {
        module: 'finance',
        action: {
          in: ['finance.guarantee.deduct', 'finance.guarantee.release']
        },
        targetType: 'order_guarantee_ledger',
        targetId: guaranteeId
      },
      orderBy: {
        createdAt: 'asc'
      },
      select: {
        action: true,
        metadata: true
      }
    })

    expect(auditRows).toHaveLength(2)
    expect(auditRows).toEqual([
      expect.objectContaining({
        action: 'finance.guarantee.deduct',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
        })
      }),
      expect.objectContaining({
        action: 'finance.guarantee.release',
        metadata: expect.objectContaining({
          highRiskSecondConfirm: true,
          secondConfirmText: GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
        })
      })
    ])
  })

  it('rejects guarantee actions above frozen balance and on closed ledgers', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'rental_deposit',
        amount: 500,
        reason: 'small rental deposit',
        secondConfirmText: GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const guaranteeId = createResponse.json().data.id as string

    const excessiveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 501,
        remark: 'too much',
        secondConfirmText: GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
      }
    })

    expect(excessiveResponse.statusCode).toBe(409)
    expect(excessiveResponse.json()).toMatchObject({
      code: 409,
      data: null
    })

    const releaseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'release',
        amount: 500,
        remark: 'release all',
        secondConfirmText: GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      }
    })

    expect(releaseResponse.statusCode).toBe(200)
    expect(releaseResponse.json().data.status).toBe('released')

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 1,
        remark: 'closed',
        secondConfirmText: GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
      }
    })

    expect(closedResponse.statusCode).toBe(409)
    expect(closedResponse.json()).toMatchObject({
      code: 409,
      data: null
    })
  })
})
