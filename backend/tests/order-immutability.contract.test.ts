import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../src/lib/prisma.js'

const FIXTURE_PREFIX = 'ORDER_IMMUTABILITY_'
const FIELD_ACCOUNT_ID = `${FIXTURE_PREFIX}ACCOUNT_FIELDS`
const ORDER_DELETE_ACCOUNT_ID = `${FIXTURE_PREFIX}ACCOUNT_ORDER_DELETE`
const ACCOUNT_DELETE_ACCOUNT_ID = `${FIXTURE_PREFIX}ACCOUNT_ACCOUNT_DELETE`

const TARGET_FOREIGN_KEYS = [
  { name: 'Order_accountId_fkey', sourceTable: 'Order', sourceColumn: 'accountId', targetTable: 'Account' },
  { name: 'OrderStatusLog_orderId_fkey', sourceTable: 'OrderStatusLog', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderExtensionRequest_orderId_fkey', sourceTable: 'OrderExtensionRequest', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderIncidentReport_orderId_fkey', sourceTable: 'OrderIncidentReport', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderIncidentResolutionLedger_orderId_fkey', sourceTable: 'OrderIncidentResolutionLedger', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'Payment_orderId_fkey', sourceTable: 'Payment', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderIncidentExpenseReview_orderId_fkey', sourceTable: 'OrderIncidentExpenseReview', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderIncidentVendorSettlementLedger_orderId_fkey', sourceTable: 'OrderIncidentVendorSettlementLedger', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'PaymentRefund_orderId_fkey', sourceTable: 'PaymentRefund', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'OrderGuaranteeLedger_orderId_fkey', sourceTable: 'OrderGuaranteeLedger', sourceColumn: 'orderId', targetTable: 'Order' },
  { name: 'FulfillmentTask_orderId_fkey', sourceTable: 'FulfillmentTask', sourceColumn: 'orderId', targetTable: 'Order' }
] as const

const TARGET_INDEXES = new Map([
  ['Order_accountId_customerHiddenAt_createdAt_idx', ['accountId', 'customerHiddenAt', 'createdAt']],
  ['Order_archivedAt_createdAt_idx', ['archivedAt', 'createdAt']]
])

type OrderFixture = {
  id: string
  orderNo: string
}

type ConstraintRow = {
  constraintName: string
  deleteAction: string
  sourceTable: string
  sourceColumns: string[]
  targetTable: string
  targetColumns: string[]
}

type IndexRow = {
  indexName: string
  columns: string
  nonUnique: number
}

async function cleanupFixtures() {
  const orders = await prisma.order.findMany({
    where: {
      orderNo: {
        startsWith: FIXTURE_PREFIX
      }
    },
    select: {
      id: true,
      orderNo: true
    }
  })
  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)

  if (orderIds.length > 0) {
    const tasks = await prisma.fulfillmentTask.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      select: {
        id: true
      }
    })
    const taskIds = tasks.map((task) => task.id)

    await prisma.paymentRefund.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.transferProof.deleteMany({
      where: {
        orderNo: {
          in: orderNos
        }
      }
    })
    await prisma.payment.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    if (taskIds.length > 0) {
      await prisma.fulfillmentTaskLog.deleteMany({
        where: {
          taskId: {
            in: taskIds
          }
        }
      })
      await prisma.fulfillmentTaskCompletionResult.deleteMany({
        where: {
          taskId: {
            in: taskIds
          }
        }
      })
    }
    await prisma.fulfillmentTask.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.orderIncidentVendorSettlementLedger.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderIncidentExpenseReview.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderIncidentResolutionLedger.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderIncidentReport.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderExtensionRequest.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderGuaranteeLedger.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.orderStatusLog.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })
    await prisma.order.deleteMany({
      where: {
        id: {
          in: orderIds
        }
      }
    })
  }

  await prisma.account.deleteMany({
    where: {
      id: {
        startsWith: FIXTURE_PREFIX
      }
    }
  })
}

async function createAccount(id: string) {
  return prisma.account.create({
    data: {
      id,
      phone: `${id}_PHONE`,
      passwordHash: 'not-used-by-contract-test',
      nickname: 'Order immutability fixture',
      userType: 'customer',
      roles: []
    }
  })
}

async function createOrder(accountId: string, suffix: string): Promise<OrderFixture> {
  return prisma.order.create({
    data: {
      orderNo: `${FIXTURE_PREFIX}${suffix}`,
      accountId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-08-01T08:00:00.000Z'),
      returnTime: new Date('2026-08-03T08:00:00.000Z'),
      status: 'paid',
      totalAmount: 12000,
      actualAmount: 12000,
      contactName: 'Order immutability fixture',
      contactPhone: '13900000000'
    },
    select: {
      id: true,
      orderNo: true
    }
  })
}

async function createOrderFacts(order: OrderFixture, accountId: string, suffix: string) {
  const payment = await prisma.payment.create({
    data: {
      paymentNo: `${FIXTURE_PREFIX}PAYMENT_${suffix}`,
      orderId: order.id,
      orderNo: order.orderNo,
      paymentMethod: 'wechat',
      amount: 12000,
      status: 'success'
    }
  })
  await prisma.paymentRefund.create({
    data: {
      refundNo: `${FIXTURE_PREFIX}REFUND_${suffix}`,
      paymentId: payment.id,
      paymentNo: payment.paymentNo,
      orderId: order.id,
      orderNo: order.orderNo,
      accountId,
      amount: 1000,
      reason: 'immutability contract fixture',
      status: 'pending'
    }
  })
  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: 'paid',
      message: 'immutability contract fixture'
    }
  })
  const task = await prisma.fulfillmentTask.create({
    data: {
      taskNo: `${FIXTURE_PREFIX}TASK_${suffix}`,
      orderId: order.id,
      taskType: 'pickup',
      status: 'pending'
    }
  })
  await prisma.fulfillmentTaskLog.create({
    data: {
      taskId: task.id,
      action: 'created',
      status: 'pending',
      operatorSource: 'contract_test'
    }
  })
  await prisma.fulfillmentTaskCompletionResult.create({
    data: {
      taskId: task.id,
      taskType: task.taskType,
      checklist: [],
      metrics: {},
      attachments: [],
      issueReports: []
    }
  })
}

async function snapshotFixture(accountId: string, orderId: string) {
  const [
    accountCount,
    orderCount,
    paymentCount,
    refundCount,
    statusLogCount,
    taskCount,
    taskLogCount,
    taskResultCount
  ] = await Promise.all([
    prisma.account.count({ where: { id: accountId } }),
    prisma.order.count({ where: { id: orderId } }),
    prisma.payment.count({ where: { orderId } }),
    prisma.paymentRefund.count({ where: { orderId } }),
    prisma.orderStatusLog.count({ where: { orderId } }),
    prisma.fulfillmentTask.count({ where: { orderId } }),
    prisma.fulfillmentTaskLog.count({ where: { task: { orderId } } }),
    prisma.fulfillmentTaskCompletionResult.count({ where: { task: { orderId } } })
  ])

  return {
    accountCount,
    orderCount,
    paymentCount,
    refundCount,
    statusLogCount,
    taskCount,
    taskLogCount,
    taskResultCount
  }
}

async function captureDeleteError(operation: Promise<unknown>) {
  try {
    await operation
    return null
  } catch (error) {
    return error
  }
}

const INTACT_FIXTURE_COUNTS = {
  accountCount: 1,
  orderCount: 1,
  paymentCount: 1,
  refundCount: 1,
  statusLogCount: 1,
  taskCount: 1,
  taskLogCount: 1,
  taskResultCount: 1
}

describe('order immutability database contract', () => {
  beforeAll(cleanupFixtures)
  afterEach(cleanupFixtures)
  afterAll(async () => {
    await cleanupFixtures()
    await prisma.$disconnect()
  })

  it('persists customer visibility and archive snapshot fields without an archivedBy foreign key', async () => {
    await createAccount(FIELD_ACCOUNT_ID)
    const customerHiddenAt = new Date('2026-07-13T01:00:00.000Z')
    const archivedAt = new Date('2026-07-13T02:00:00.000Z')
    const archivedById = `${FIXTURE_PREFIX}NONEXISTENT_ARCHIVER`

    const created = await prisma.order.create({
      data: {
        orderNo: `${FIXTURE_PREFIX}FIELDS`,
        accountId: FIELD_ACCOUNT_ID,
        vehicleId: 'vehicle_001',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        pickupTime: new Date('2026-08-01T08:00:00.000Z'),
        returnTime: new Date('2026-08-03T08:00:00.000Z'),
        status: 'completed',
        totalAmount: 12000,
        actualAmount: 12000,
        contactName: 'Order archive field fixture',
        contactPhone: '13900000000',
        customerHiddenAt,
        archivedAt,
        archivedById,
        archiveReason: 'retention policy snapshot'
      },
      select: {
        id: true
      }
    })

    await expect(
      prisma.order.findUniqueOrThrow({
        where: {
          id: created.id
        },
        select: {
          customerHiddenAt: true,
          archivedAt: true,
          archivedById: true,
          archiveReason: true
        }
      })
    ).resolves.toEqual({
      customerHiddenAt,
      archivedAt,
      archivedById,
      archiveReason: 'retention policy snapshot'
    })
  })

  it('defines all order-protecting foreign keys as ON DELETE RESTRICT', async () => {
    const rows = await prisma.$queryRaw<ConstraintRow[]>`
      SELECT k.CONSTRAINT_NAME AS constraintName, r.DELETE_RULE AS deleteAction,
        k.TABLE_NAME AS sourceTable, k.REFERENCED_TABLE_NAME AS targetTable,
        JSON_ARRAYAGG(k.COLUMN_NAME) AS sourceColumns,
        JSON_ARRAYAGG(k.REFERENCED_COLUMN_NAME) AS targetColumns
      FROM information_schema.KEY_COLUMN_USAGE k
      JOIN information_schema.REFERENTIAL_CONSTRAINTS r
        ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
      WHERE k.CONSTRAINT_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL
      GROUP BY k.CONSTRAINT_NAME, r.DELETE_RULE, k.TABLE_NAME, k.REFERENCED_TABLE_NAME
    `
    const constraintsByName = new Map(rows.map((row) => [row.constraintName, { ...row, sourceTable: row.sourceTable.toLowerCase(), targetTable: row.targetTable.toLowerCase() }]))

    for (const expected of TARGET_FOREIGN_KEYS) {
      expect.soft(constraintsByName.get(expected.name), expected.name).toMatchObject({
        deleteAction: 'RESTRICT',
        sourceTable: expected.sourceTable.toLowerCase(),
        sourceColumns: [expected.sourceColumn],
        targetTable: expected.targetTable.toLowerCase(),
        targetColumns: ['id']
      })
    }
  })

  it('defines indexes for customer-hidden and archived order scans', async () => {
    const rows = await prisma.$queryRaw<IndexRow[]>`
      SELECT INDEX_NAME AS indexName,
        GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS columns,
        MAX(NON_UNIQUE) AS nonUnique
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Order'
      GROUP BY INDEX_NAME
    `
    const indexesByName = new Map(rows.map((row) => [row.indexName, { ...row, nonUnique: Number(row.nonUnique) }]))

    for (const [indexName, columns] of TARGET_INDEXES) {
      expect.soft(indexesByName.get(indexName), indexName).toMatchObject({
        columns: columns.join(','),
        nonUnique: 1
      })
    }
  })

  it('rejects deleting an order with financial, status, and fulfillment facts and preserves every record', async () => {
    await createAccount(ORDER_DELETE_ACCOUNT_ID)
    const order = await createOrder(ORDER_DELETE_ACCOUNT_ID, 'ORDER_DELETE')
    await createOrderFacts(order, ORDER_DELETE_ACCOUNT_ID, 'ORDER_DELETE')

    const error = await captureDeleteError(
      prisma.order.delete({
        where: {
          id: order.id
        }
      })
    )

    expect.soft(error).toMatchObject({ code: 'P2003' })
    expect(await snapshotFixture(ORDER_DELETE_ACCOUNT_ID, order.id)).toEqual(
      INTACT_FIXTURE_COUNTS
    )
  })

  it('rejects deleting an account with an order and preserves the complete order history', async () => {
    await createAccount(ACCOUNT_DELETE_ACCOUNT_ID)
    const order = await createOrder(ACCOUNT_DELETE_ACCOUNT_ID, 'ACCOUNT_DELETE')
    await createOrderFacts(order, ACCOUNT_DELETE_ACCOUNT_ID, 'ACCOUNT_DELETE')

    const error = await captureDeleteError(
      prisma.account.delete({
        where: {
          id: ACCOUNT_DELETE_ACCOUNT_ID
        }
      })
    )

    expect.soft(error).toMatchObject({ code: 'P2003' })
    expect(await snapshotFixture(ACCOUNT_DELETE_ACCOUNT_ID, order.id)).toEqual(
      INTACT_FIXTURE_COUNTS
    )
  })
})
