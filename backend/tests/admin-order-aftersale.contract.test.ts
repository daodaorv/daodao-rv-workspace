import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { signChannelCallbackPayload } from '../src/services/channel-callback-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''
let mobileAdminId = ''
let orderId = ''
let renewalId = ''
let incidentId = ''

const ORDER_NO = 'ADMIN_AFTERSALE_ORDER'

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

async function cleanupAftersaleFixture() {
  const orders = await prisma.order.findMany({
    where: { orderNo: ORDER_NO },
    select: { id: true, orderNo: true }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const [renewalIds, incidentIds, resolutionIds, guaranteeIds] = await Promise.all([
    prisma.orderExtensionRequest.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      select: { id: true }
    }),
    prisma.orderIncidentReport.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      select: { id: true }
    }),
    prisma.orderIncidentResolutionLedger.findMany({
      where: {
        orderNo: ORDER_NO
      },
      select: { id: true }
    }),
    prisma.orderGuaranteeLedger.findMany({
      where: { orderNo: ORDER_NO },
      select: { id: true }
    })
  ])
  await prisma.$executeRawUnsafe('DELETE FROM "FinancialPostingLedger" WHERE "orderNo" = $1', ORDER_NO).catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "ChannelCallbackJob" WHERE "relatedType" IN ($1, $2)', 'order_incident_resolution_ledger', 'order_incident_vendor_settlement_ledger').catch(() => undefined)
  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: {
        in: ['order_incident_resolution_ledger', 'order_guarantee_ledger']
      },
      relatedId: {
        in: [...resolutionIds.map((resolution) => resolution.id), ...guaranteeIds.map((guarantee) => guarantee.id)]
      }
    }
  }).catch(() => undefined)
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
      module: 'orders',
      targetType: {
        in: [
          'order_incident_vendor_settlement_ledger',
          'order_incident_reconciliation_export'
        ]
      }
    }
  })
  try {
    await prisma.$executeRawUnsafe('DELETE FROM "OrderIncidentVendorSettlementLedger" WHERE "orderNo" = $1', ORDER_NO)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('OrderIncidentVendorSettlementLedger')) {
      throw error
    }
  }
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      targetType: 'order_incident_expense_review'
    }
  })
  try {
    await prisma.$executeRawUnsafe('DELETE FROM "OrderIncidentExpenseReview" WHERE "orderNo" = $1', ORDER_NO)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('OrderIncidentExpenseReview')) {
      throw error
    }
  }
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      targetType: 'order_incident_resolution_ledger',
      targetId: {
        in: resolutionIds.map((resolution) => resolution.id)
      }
    }
  })
  await prisma.orderIncidentResolutionLedger.deleteMany({
    where: { orderNo: ORDER_NO }
  })
  await prisma.orderGuaranteeLedger.deleteMany({
    where: { orderNo: ORDER_NO }
  }).catch(() => undefined)
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      OR: [
        {
          targetType: 'order_extension_request',
          targetId: {
            in: renewalIds.map((renewal) => renewal.id)
          }
        },
        {
          targetType: 'order_incident_report',
          targetId: {
            in: incidentIds.map((incident) => incident.id)
          }
        }
      ]
    }
  })
  await prisma.fulfillmentTaskLog.deleteMany({
    where: {
      task: {
        orderId: {
          in: orderIds
        }
      }
    }
  })
  await prisma.fulfillmentTask.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.vehicleOperationRecord.deleteMany({
    where: {
      vehicleId: 'vehicle_001',
      title: {
        contains: 'Admin aftersale repair'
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
  await prisma.payment.deleteMany({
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
  await prisma.vehicle.updateMany({
    where: { id: 'vehicle_001' },
    data: { status: 'available' }
  })
}

async function getFinancialPostings(relatedType: string, relatedId: string) {
  return prisma.$queryRawUnsafe<FinancialPostingRow[]>(
    'SELECT "postingType", "direction", "status", "amount", "accountId", "orderNo", "relatedType", "relatedId", "channel", "channelTransactionNo", "idempotencyKey", "debitAccountCode", "debitAccountName", "creditAccountCode", "creditAccountName" FROM "FinancialPostingLedger" WHERE "relatedType" = $1 AND "relatedId" = $2 ORDER BY "createdAt" ASC',
    relatedType,
    relatedId
  )
}

function signedChannelPayload<T extends Record<string, unknown>>(payload: T) {
  const timestamp = '2026-05-09T12:00:00.000Z'
  const nonce = `nonce-${payload.channelTransactionNo}`
  const unsignedPayload = {
    paymentProofAttachments: [],
    ...payload,
    timestamp,
    nonce
  }
  return {
    ...unsignedPayload,
    signature: signChannelCallbackPayload(unsignedPayload, 'test_bank_secret')
  }
}

async function createAftersaleFixture() {
  await cleanupAftersaleFixture()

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
      pickupTime: new Date('2026-05-10T10:00:00.000Z'),
      returnTime: new Date('2026-05-12T10:00:00.000Z'),
      status: 'in_use',
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin aftersale fixture',
      contactName: 'Admin Aftersale User',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-AFTERSALE'
    }
  })

  const renewal = await prisma.orderExtensionRequest.create({
    data: {
      orderId: order.id,
      extensionNo: 'RNADMIN001',
      requestedDays: 2,
      originalReturnTime: order.returnTime,
      newReturnTime: new Date('2026-05-14T10:00:00.000Z'),
      dailyPrice: 120000,
      totalAmount: 240000,
      status: 'pending_payment'
    }
  })

  const incident = await prisma.orderIncidentReport.create({
    data: {
      orderId: order.id,
      reportNo: 'IRADMIN001',
      reportType: 'breakdown',
      description: 'Air conditioner failure',
      imageUrls: [
        'https://example.com/uploads/incident-1.jpg',
        'https://example.com/uploads/incident-2.jpg',
        'https://example.com/uploads/incident-3.jpg'
      ],
      contactPhone: '13800000000',
      address: 'Hangzhou West Lake Store',
      status: 'reported'
    }
  })

  orderId = order.id
  renewalId = renewal.id
  incidentId = incident.id
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customer, mobileAdmin] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13700000000' } })
  ])

  if (!customer) {
    throw new Error('seeded customer missing')
  }
  if (!mobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }

  customerId = customer.id
  mobileAdminId = mobileAdmin.id
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await createAftersaleFixture()
})

afterEach(async () => {
  await cleanupAftersaleFixture()
})

afterAll(async () => {
  await cleanupAftersaleFixture()
  await app.close()
})

describe('admin order aftersale contract', () => {
  it('lists renewal requests and approves one into the order timeline', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/renewals?status=pending_payment&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        renewals: expect.arrayContaining([
          expect.objectContaining({
            id: renewalId,
            orderId,
            orderNo: ORDER_NO,
            status: 'pending_payment',
            requestedDays: 2,
            customer: expect.objectContaining({
              id: customerId
            }),
            vehicle: expect.objectContaining({
              id: 'vehicle_001'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/renewals/${encodeURIComponent(renewalId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'renewal accepted'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: renewalId,
        action: 'approve',
        status: 'approved',
        orderNo: ORDER_NO
      }
    })

    const order = await prisma.order.findUnique({
      where: { id: orderId }
    })
    expect(order?.returnTime.toISOString()).toBe('2026-05-14T10:00:00.000Z')

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.renewal.review',
        targetType: 'order_extension_request',
        targetId: renewalId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'renewal accepted'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'pending_payment'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'approved'
    })
  })

  it('lets pc admin create an incident report for an existing order', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/orders/incidents',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderIdOrOrderNo: ORDER_NO,
        reportType: 'rescue',
        description: '运营接到客户道路救援电话，需要安排救援跟进。',
        images: [
          'https://example.com/admin/rescue-1.jpg',
          ' https://example.com/admin/rescue-2.jpg '
        ],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 200 号',
          latitude: 30.2085,
          longitude: 120.2122
        }
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        reportNo: expect.stringMatching(/^IR\d{8}[A-Z0-9]{6}$/),
        orderId,
        orderNo: ORDER_NO,
        reportType: 'rescue',
        description: '运营接到客户道路救援电话，需要安排救援跟进。',
        imageUrls: [
          'https://example.com/admin/rescue-1.jpg',
          'https://example.com/admin/rescue-2.jpg'
        ],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 200 号',
          latitude: 30.2085,
          longitude: 120.2122
        },
        status: 'reported',
        handlingTemplates: expect.arrayContaining([
          expect.objectContaining({
            code: 'rescue_followup',
            label: '救援跟进处理'
          })
        ])
      }
    })

    const created = await prisma.orderIncidentReport.findUnique({
      where: { reportNo: response.json().data.reportNo }
    })
    expect(created).toMatchObject({
      orderId,
      reportType: 'rescue',
      description: '运营接到客户道路救援电话，需要安排救援跟进。',
      contactPhone: '13800000000',
      address: '杭州市滨江区江南大道 200 号',
      status: 'reported'
    })

    const statusLog = await prisma.orderStatusLog.findFirst({
      where: {
        orderId,
        message: { contains: '运营新建救援异常单' }
      }
    })
    expect(statusLog).not.toBeNull()

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.create',
        targetType: 'order_incident_report',
        targetId: created?.id
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: '运营接到客户道路救援电话，需要安排救援跟进。'
    })
    expect(auditLog?.after).toMatchObject({
      reportType: 'rescue',
      orderNo: ORDER_NO
    })
  })

  it('lists incident reports and creates a mobile fulfillment follow-up task', async () => {
    const violationIncident = await prisma.orderIncidentReport.create({
      data: {
        orderId,
        reportNo: 'IRADMINVIOLATION001',
        reportType: 'violation',
        description: 'Customer reported a traffic violation notice',
        imageUrls: [],
        contactPhone: '13800000000',
        address: 'Hangzhou West Lake Store',
        status: 'reported'
      }
    })
    await prisma.orderIncidentResolutionLedger.create({
      data: {
        resolutionNo: 'RSADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        responsibility: 'platform',
        claimStatus: 'approved',
        claimAmount: 150000,
        approvedClaimAmount: 120000,
        compensationType: 'wallet_credit',
        compensationAmount: 30000,
        deductGuaranteeAmount: 5000,
        resolution: 'Insurance approved part of the repair cost',
        negotiationSummary: 'Admin list summary fixture',
        attachments: [],
        status: 'confirmed'
      }
    })
    const summaryExpense = await prisma.orderIncidentExpenseReview.create({
      data: {
        expenseNo: 'EXADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor summary',
        invoiceNo: 'INV-ADMIN-SUMMARY-001',
        amount: 128000,
        taxAmount: 7680,
        description: 'Incident list summary expense fixture',
        attachments: [],
        status: 'approved',
        reviewRemark: 'approved for incident summary',
        reviewedAt: new Date('2026-05-11T08:30:00.000Z')
      }
    })
    await prisma.orderIncidentVendorSettlementLedger.create({
      data: {
        settlementNo: 'VSADMINLIST001',
        expenseId: summaryExpense.id,
        expenseNo: 'EXADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor summary',
        invoiceNo: 'INV-ADMIN-SUMMARY-001',
        payableAmount: 128000,
        taxAmount: 7680,
        payeeAccountName: 'Repair vendor summary Co.',
        payeeAccountNo: '6222000011113333',
        payeeBankName: 'Hangzhou Bank',
        settlementRemark: 'confirmed payable for incident summary',
        attachments: [],
        status: 'confirmed',
        operatedAt: new Date('2026-05-11T09:00:00.000Z')
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/incidents?status=reported&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: expect.arrayContaining([
          expect.objectContaining({
            id: incidentId,
            orderId,
            orderNo: ORDER_NO,
            reportType: 'breakdown',
            status: 'reported',
            customer: expect.objectContaining({
              id: customerId
            }),
            vehicle: expect.objectContaining({
              id: 'vehicle_001'
            }),
            resolutionSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                confirmed: 1
              }),
              claimStatusCounts: expect.objectContaining({
                approved: 1
              }),
              claimAmount: 1500,
              approvedClaimAmount: 1200,
              compensationAmount: 300,
              deductGuaranteeAmount: 50
            }),
            expenseSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                approved: 1
              }),
              amount: 1280,
              approvedAmount: 1280,
              taxAmount: 76.8
            }),
            vendorSettlementSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                confirmed: 1
              }),
              payableAmount: 1280,
              paidAmount: 0,
              taxAmount: 76.8
            }),
            handlingTemplates: expect.arrayContaining([
              expect.objectContaining({
                code: 'breakdown_repair',
                label: '故障维修处理',
                taskType: 'repair',
                vehicleStatus: 'maintenance',
                operationRecord: expect.objectContaining({
                  recordType: 'maintenance',
                  title: 'IRADMIN001 故障维修处理'
                })
              })
            ])
          }),
          expect.objectContaining({
            id: violationIncident.id,
            reportNo: 'IRADMINVIOLATION001',
            reportType: 'violation',
            handlingTemplates: expect.arrayContaining([
              expect.objectContaining({
                code: 'violation_followup',
                label: '违章核查处理',
                taskType: 'incident_followup',
                vehicleStatus: 'locked',
                operationRecord: expect.objectContaining({
                  recordType: 'inspection',
                  title: 'IRADMINVIOLATION001 违章核查处理'
                })
              })
            ])
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const focusedListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents?incidentId=${encodeURIComponent(incidentId)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(focusedListResponse.statusCode).toBe(200)
    expect(focusedListResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: [
          expect.objectContaining({
            id: incidentId,
            reportNo: 'IRADMIN001'
          })
        ],
        pagination: expect.objectContaining({
          total: 1
        })
      }
    })

    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'dispatch field verification',
        createTask: true,
        assigneeId: mobileAdminId,
        dueAt: '2026-05-11T09:00:00.000Z'
      }
    })

    expect(statusResponse.statusCode).toBe(200)
    expect(statusResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: incidentId,
        status: 'processing',
        followUpTask: expect.objectContaining({
          orderId,
          taskType: 'incident_followup',
          assigneeId: mobileAdminId
        })
      }
    })

    const task = await prisma.fulfillmentTask.findFirst({
      where: {
        orderId,
        taskType: 'incident_followup',
        assigneeId: mobileAdminId
      }
    })
    expect(task).toBeTruthy()

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.status.update',
        targetType: 'order_incident_report',
        targetId: incidentId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'dispatch field verification'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'reported'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'processing'
    })
    expect(auditLog?.metadata).toMatchObject({
      createdTaskId: expect.any(String),
      assigneeId: mobileAdminId
    })
  })

  it('links incident repair work orders with vehicle operation cost records', async () => {
    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'repair and cost follow-up',
        createTask: true,
        taskType: 'repair',
        assigneeId: mobileAdminId,
        dueAt: '2026-05-11T09:00:00.000Z',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          title: 'Admin aftersale repair - air conditioner',
          status: 'pending',
          occurredAt: '2026-05-11T08:00:00.000Z',
          cost: 860,
          mileage: 32000,
          handlerName: 'Repair vendor A',
          description: 'Created from incident IRADMIN001',
          attachments: [
            ' https://example.com/uploads/repair-quote.jpg ',
            ''
          ]
        }
      }
    })

    expect(statusResponse.statusCode).toBe(200)
    const responsePayload = statusResponse.json()
    expect(responsePayload).toMatchObject({
      code: 0,
      data: {
        id: incidentId,
        status: 'processing',
        followUpTask: expect.objectContaining({
          orderId,
          taskType: 'repair',
          assigneeId: mobileAdminId
        }),
        operationRecord: expect.objectContaining({
          vehicleId: 'vehicle_001',
          recordType: 'maintenance',
          title: 'Admin aftersale repair - air conditioner',
          status: 'pending',
          cost: 860,
          mileage: 32000,
          handlerName: 'Repair vendor A',
          attachments: ['https://example.com/uploads/repair-quote.jpg']
        })
      }
    })

    const linkedRows = await prisma.$queryRawUnsafe<Array<{
      followUpTaskId: string | null
      operationRecordId: string | null
    }>>(`SELECT "followUpTaskId", "operationRecordId" FROM "OrderIncidentReport" WHERE "id" = '${incidentId}'`)
    expect(linkedRows[0]?.followUpTaskId).toBe(responsePayload.data.followUpTask.id)
    expect(linkedRows[0]?.operationRecordId).toBe(responsePayload.data.operationRecord.id)

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: 'vehicle_001' }
    })
    expect(vehicle?.status).toBe('maintenance')

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/incidents?status=processing&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: expect.arrayContaining([
          expect.objectContaining({
            id: incidentId,
            followUpTask: expect.objectContaining({
              taskType: 'repair'
            }),
            operationRecord: expect.objectContaining({
              recordType: 'maintenance',
              cost: 860
            })
          })
        ])
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.status.update',
        targetType: 'order_incident_report',
        targetId: incidentId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog?.metadata).toMatchObject({
      createdTaskId: responsePayload.data.followUpTask.id,
      taskType: 'repair',
      operationRecordId: responsePayload.data.operationRecord.id,
      vehicleStatus: 'maintenance'
    })
  })

  it('settles incident resolution ledgers with wallet compensation and guarantee deduction postings', async () => {
    const refundCountBefore = await prisma.paymentRefund.count({
      where: { orderNo: ORDER_NO }
    })
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    const guarantee = await prisma.orderGuaranteeLedger.create({
      data: {
        guaranteeNo: 'GDADMINAFTERSALE001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        guaranteeType: 'violation_deposit',
        status: 'frozen',
        amount: 50000,
        frozenAmount: 50000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'aftersale resolution deposit fixture',
        operatedAt: new Date('2026-05-10T12:00:00.000Z')
      }
    })
    await prisma.walletFreezeLedger.create({
      data: {
        freezeNo: 'WFADMINAFTERSALE001',
        accountId: customerId,
        freezeType: 'violation_deposit',
        status: 'active',
        amount: 50000,
        remainingAmount: 50000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'aftersale resolution deposit fixture',
        relatedType: 'order_guarantee_ledger',
        relatedId: guarantee.id,
        operatedAt: new Date('2026-05-10T12:00:00.000Z')
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'Customer covers the repair gap after insurance approval',
        negotiationSummary: 'Customer agreed by phone, pending offline signature',
        attachments: [
          ' https://example.com/uploads/claim-form.jpg ',
          '',
          'https://example.com/uploads/settlement.pdf'
        ],
        status: 'confirmed'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        resolutionNo: expect.stringMatching(/^RS/),
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'Customer covers the repair gap after insurance approval',
        negotiationSummary: 'Customer agreed by phone, pending offline signature',
        attachments: [
          'https://example.com/uploads/claim-form.jpg',
          'https://example.com/uploads/settlement.pdf'
        ],
        status: 'confirmed',
        customer: expect.objectContaining({
          id: customerId
        }),
        incident: expect.objectContaining({
          id: incidentId,
          reportNo: 'IRADMIN001'
        })
      }
    })

    const resolutionId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      claimAmount: number
      approvedClaimAmount: number
      compensationAmount: number
      deductGuaranteeAmount: number
      status: string
    }>>(`SELECT "claimAmount", "approvedClaimAmount", "compensationAmount", "deductGuaranteeAmount", "status" FROM "OrderIncidentResolutionLedger" WHERE "id" = '${resolutionId}'`)
    expect(storedRows[0]).toMatchObject({
      claimAmount: 150000,
      approvedClaimAmount: 120000,
      compensationAmount: 30000,
      deductGuaranteeAmount: 20000,
      status: 'confirmed'
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/resolutions?incidentId=${encodeURIComponent(incidentId)}&status=confirmed&responsibility=customer&claimStatus=submitted&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        resolutions: expect.arrayContaining([
          expect.objectContaining({
            id: resolutionId,
            incidentId,
            orderNo: ORDER_NO,
            responsibility: 'customer',
            claimStatus: 'submitted',
            status: 'confirmed'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const settleResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'settled',
        remark: 'offline settlement complete'
      }
    })

    expect(settleResponse.statusCode).toBe(200)
    expect(settleResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: resolutionId,
        status: 'settled',
        settledAt: expect.any(String),
        remark: 'offline settlement complete'
      }
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    expect(accountAfter.balance).toBe(accountBefore.balance + 30000 - 20000)

    const walletTransactions = await prisma.walletTransaction.findMany({
      where: {
        relatedId: {
          in: [resolutionId, guarantee.id]
        }
      },
      orderBy: { createdAt: 'asc' }
    })
    expect(walletTransactions).toEqual([
      expect.objectContaining({
        accountId: customerId,
        type: 'INCOME',
        source: 'INCIDENT_COMPENSATION',
        status: 'success',
        amount: 30000,
        relatedType: 'order_incident_resolution_ledger',
        relatedId: resolutionId
      }),
      expect.objectContaining({
        accountId: customerId,
        type: 'EXPENSE',
        source: 'GUARANTEE_DEDUCTION',
        status: 'success',
        amount: 20000,
        relatedType: 'order_guarantee_ledger',
        relatedId: guarantee.id
      })
    ])

    const updatedGuarantee = await prisma.orderGuaranteeLedger.findUniqueOrThrow({
      where: { id: guarantee.id }
    })
    expect(updatedGuarantee).toMatchObject({
      status: 'partially_deducted',
      frozenAmount: 30000,
      deductedAmount: 20000,
      releasedAmount: 0
    })

    const resolutionPostings = await getFinancialPostings('order_incident_resolution_ledger', resolutionId)
    expect(resolutionPostings).toEqual([
      expect.objectContaining({
        postingType: 'incident_wallet_compensation',
        direction: 'outbound',
        status: 'posted',
        amount: 30000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'wallet',
        channelTransactionNo: walletTransactions[0].id,
        idempotencyKey: `order_incident_resolution_ledger:${resolutionId}:wallet_compensation`
      })
    ])
    const guaranteePostings = await getFinancialPostings('order_guarantee_ledger', guarantee.id)
    expect(guaranteePostings).toEqual([
      expect.objectContaining({
        postingType: 'guarantee_deduct',
        direction: 'outbound',
        status: 'posted',
        amount: 20000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'wallet',
        channelTransactionNo: walletTransactions[1].id,
        idempotencyKey: `order_incident_resolution_ledger:${resolutionId}:guarantee_deduct:${guarantee.id}`
      })
    ])

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'cancelled',
        remark: 'should not reopen'
      }
    })

    expect(closedResponse.statusCode).toBe(409)
    await expect(getFinancialPostings('order_incident_resolution_ledger', resolutionId)).resolves.toHaveLength(1)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.resolution.create',
        targetType: 'order_incident_resolution_ledger',
        targetId: resolutionId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      responsibility: 'customer',
      claimStatus: 'submitted'
    })

    const statusAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.resolution.status.update',
        targetType: 'order_incident_resolution_ledger',
        targetId: resolutionId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(statusAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline settlement complete'
    })
    expect(statusAuditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(statusAuditLog?.after).toMatchObject({
      status: 'settled'
    })
  })

  it('records insurer claim callbacks as inbound financial postings and rejects duplicate callback numbers', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'platform',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 0,
        compensationType: 'none',
        compensationAmount: 0,
        deductGuaranteeAmount: 0,
        resolution: 'Insurance claim submitted to carrier',
        attachments: ['https://example.com/uploads/insurer-claim.pdf'],
        status: 'confirmed'
      }
    })
    expect(createResponse.statusCode).toBe(200)
    const resolutionId = createResponse.json().data.id as string

    const excessiveResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-OVERPAY-001',
        claimStatus: 'approved',
        approvedClaimAmount: 1500.01,
        providerClaimNo: 'INS-CLAIM-OVERPAY-001'
      }
    })
    expect(excessiveResponse.statusCode).toBe(409)

    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        claimStatus: 'approved',
        approvedClaimAmount: 1180,
        providerClaimNo: 'INS-CLAIM-20260508001',
        remark: 'insurer approved partial claim',
        callbackPayload: {
          rawStatus: 'APPROVED',
          settledAt: '2026-05-08T10:00:00.000Z'
        }
      }
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: resolutionId,
        claimStatus: 'approved',
        approvedClaimAmount: 1180,
        remark: 'insurer approved partial claim'
      })
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        claimStatus: 'settled',
        approvedClaimAmount: 1180,
        providerClaimNo: 'INS-CLAIM-20260508001'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const postings = await getFinancialPostings('order_incident_resolution_ledger', resolutionId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'insurance_claim',
        direction: 'inbound',
        status: 'posted',
        amount: 118000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        idempotencyKey: 'insurance_claim:mock_insurer:INS-CB-20260508001'
      })
    ])
  })

  it('verifies signed production insurer callbacks and exposes callback status in the resolution list', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'platform',
        claimStatus: 'submitted',
        claimAmount: 1680,
        approvedClaimAmount: 0,
        compensationType: 'none',
        compensationAmount: 0,
        deductGuaranteeAmount: 0,
        resolution: 'Production insurance callback resolution fixture',
        attachments: ['https://example.com/uploads/production-insurer-claim.pdf'],
        status: 'confirmed'
      }
    })
    expect(createResponse.statusCode).toBe(200)
    const resolutionId = createResponse.json().data.id as string

    const timestamp = '2026-05-09T15:00:00.000Z'
    const nonce = 'nonce-production-claim-001'
    const unsignedPayload = {
      channel: 'prod_insurer',
      channelTransactionNo: 'PROD-INS-20260509001',
      providerClaimNo: 'PROD-CLAIM-20260509001',
      claimStatus: 'approved',
      approvedClaimAmount: 1360,
      remark: 'signed production insurer callback',
      callbackPayload: {
        rawStatus: 'APPROVED',
        settledAt: '2026-05-09T15:00:00.000Z'
      },
      timestamp,
      nonce
    }
    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/production-claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        ...unsignedPayload,
        signature: signChannelCallbackPayload(unsignedPayload, 'test_insurer_secret')
      }
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: resolutionId,
        claimStatus: 'approved',
        approvedClaimAmount: 1360,
        channelCallback: expect.objectContaining({
          jobId: expect.any(String),
          processingStatus: 'processed',
          signatureStatus: 'verified',
          idempotentReplay: false
        })
      })
    })

    const resolutionListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/resolutions?incidentId=${encodeURIComponent(incidentId)}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(resolutionListResponse.statusCode).toBe(200)
    expect(resolutionListResponse.json()).toMatchObject({
      code: 0,
      data: {
        resolutions: expect.arrayContaining([
          expect.objectContaining({
            id: resolutionId,
            channelCallback: expect.objectContaining({
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_insurer',
              channelTransactionNo: 'PROD-INS-20260509001',
              idempotentReplay: false
            })
          })
        ])
      }
    })
  })

  it('creates and reviews incident expense invoices without payment side effects', async () => {
    const workOrderResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'repair invoice follow-up',
        createTask: true,
        taskType: 'repair',
        assigneeId: mobileAdminId,
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          title: 'Admin aftersale repair - invoice review',
          status: 'pending',
          cost: 980,
          handlerName: 'Repair vendor B',
          description: 'invoice review fixture',
          attachments: ['https://example.com/uploads/quote.jpg']
        }
      }
    })
    expect(workOrderResponse.statusCode).toBe(200)
    const operationRecordId = workOrderResponse.json().data.operationRecord.id as string
    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        operationRecordId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-ADMIN-001',
        amount: 980,
        taxAmount: 58.8,
        description: 'Air conditioner repair invoice',
        attachments: [
          ' https://example.com/uploads/invoice.jpg ',
          '',
          'https://example.com/uploads/payment-proof.jpg'
        ]
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        expenseNo: expect.stringMatching(/^EX/),
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        operationRecordId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-ADMIN-001',
        amount: 980,
        taxAmount: 58.8,
        status: 'pending',
        attachments: [
          'https://example.com/uploads/invoice.jpg',
          'https://example.com/uploads/payment-proof.jpg'
        ]
      }
    })

    const expenseId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      amount: number
      taxAmount: number
      status: string
    }>>(`SELECT "amount", "taxAmount", "status" FROM "OrderIncidentExpenseReview" WHERE "id" = '${expenseId}'`)
    expect(storedRows[0]).toMatchObject({
      amount: 98000,
      taxAmount: 5880,
      status: 'pending'
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/expenses?incidentId=${encodeURIComponent(incidentId)}&status=pending&expenseType=repair_invoice&vendorName=Repair%20vendor%20B&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        expenses: expect.arrayContaining([
          expect.objectContaining({
            id: expenseId,
            incidentId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor B',
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'invoice verified'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        action: 'approve',
        status: 'approved',
        reviewedAt: expect.any(String),
        reviewRemark: 'invoice verified'
      }
    })

    const repeatResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: 'repeat review'
      }
    })

    expect(repeatResponse.statusCode).toBe(409)
    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.create',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      expenseType: 'repair_invoice',
      vendorName: 'Repair vendor B'
    })

    const reviewAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.review',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(reviewAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'invoice verified'
    })
    expect(reviewAuditLog?.before).toMatchObject({
      status: 'pending'
    })
    expect(reviewAuditLog?.after).toMatchObject({
      status: 'approved'
    })
  })

  it('updates incident expense tax invoice validation without finance side effects', async () => {
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Tax',
        invoiceNo: 'INV-TAX-001',
        amount: 620,
        taxAmount: 37.2,
        description: 'Tax invoice validation fixture',
        attachments: ['https://example.com/uploads/tax-invoice.jpg']
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const pendingValidationResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'valid',
        remark: 'should require approved expense'
      }
    })
    expect(pendingValidationResponse.statusCode).toBe(409)

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for tax validation'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const validResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'valid',
        remark: ' Invoice manually verified ',
        attachments: [
          ' https://example.com/uploads/tax-validation.pdf ',
          '',
          'https://example.com/uploads/tax-screen.png'
        ]
      }
    })
    expect(validResponse.statusCode).toBe(200)
    const validPayload = validResponse.json()
    expect(validPayload).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        invoiceNo: 'INV-TAX-001',
        taxValidationStatus: 'valid',
        taxValidationRemark: 'Invoice manually verified',
        taxValidationAttachments: [
          'https://example.com/uploads/tax-validation.pdf',
          'https://example.com/uploads/tax-screen.png'
        ],
        taxValidatedAt: expect.any(String),
        taxValidatedById: expect.any(String)
      }
    })

    const invalidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'invalid',
        remark: 'tax amount mismatch'
      }
    })
    expect(invalidResponse.statusCode).toBe(200)
    expect(invalidResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        taxValidationStatus: 'invalid',
        taxValidationRemark: 'tax amount mismatch'
      }
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.tax_validation.update',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'tax amount mismatch'
    })
    expect(auditLog?.before).toMatchObject({
      taxValidationStatus: 'valid'
    })
    expect(auditLog?.after).toMatchObject({
      taxValidationStatus: 'invalid'
    })
    expect(auditLog?.metadata).toMatchObject({
      expenseNo: validPayload.data.expenseNo,
      invoiceNo: 'INV-TAX-001',
      taxValidationStatus: 'invalid'
    })
  })

  it('creates and marks vendor payable settlements without payment side effects', async () => {
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor C',
        invoiceNo: 'INV-ADMIN-SETTLE-001',
        amount: 1280,
        taxAmount: 76.8,
        description: 'Repair invoice payable settlement',
        attachments: ['https://example.com/uploads/vendor-invoice.jpg']
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for vendor settlement'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const createSettlementResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: ' Repair vendor C Co. ',
        payeeAccountNo: ' 6222000011112222 ',
        payeeBankName: ' Hangzhou Bank ',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: ' Pay after finance confirmation ',
        attachments: [
          ' https://example.com/uploads/vendor-invoice.jpg ',
          '',
          'https://example.com/uploads/vendor-contract.pdf'
        ],
        status: 'pending'
      }
    })

    expect(createSettlementResponse.statusCode).toBe(200)
    const createdPayload = createSettlementResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        settlementNo: expect.stringMatching(/^VS/),
        expenseId,
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor C',
        invoiceNo: 'INV-ADMIN-SETTLE-001',
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor C Co.',
        payeeAccountNo: '6222000011112222',
        payeeBankName: 'Hangzhou Bank',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: 'Pay after finance confirmation',
        attachments: [
          'https://example.com/uploads/vendor-invoice.jpg',
          'https://example.com/uploads/vendor-contract.pdf'
        ],
        status: 'pending',
        expense: expect.objectContaining({
          id: expenseId,
          status: 'approved'
        }),
        customer: expect.objectContaining({
          id: customerId
        })
      }
    })

    const settlementId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      payableAmount: number
      taxAmount: number
      status: string
    }>>(`SELECT "payableAmount", "taxAmount", "status" FROM "OrderIncidentVendorSettlementLedger" WHERE "id" = '${settlementId}'`)
    expect(storedRows[0]).toMatchObject({
      payableAmount: 128000,
      taxAmount: 7680,
      status: 'pending'
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        settlementRemark: 'duplicate should be rejected'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?expenseId=${encodeURIComponent(expenseId)}&status=pending&vendorName=Repair%20vendor%20C&orderNo=${ORDER_NO}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: settlementId,
            expenseId,
            vendorName: 'Repair vendor C',
            orderNo: ORDER_NO,
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const confirmResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'confirmed',
        remark: 'finance confirmed payable'
      }
    })
    expect(confirmResponse.statusCode).toBe(200)
    expect(confirmResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: settlementId,
        status: 'confirmed',
        remark: 'finance confirmed payable'
      }
    })

    const paidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'paid',
        remark: 'offline payment completed'
      }
    })
    expect(paidResponse.statusCode).toBe(200)
    expect(paidResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: settlementId,
        status: 'paid',
        settledAt: expect.any(String),
        remark: 'offline payment completed'
      }
    })

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'cancelled',
        remark: 'cannot update closed settlement'
      }
    })
    expect(closedResponse.statusCode).toBe(409)

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.create',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: settlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      expenseId,
      vendorName: 'Repair vendor C'
    })

    const statusAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.status.update',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: settlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(statusAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline payment completed'
    })
    expect(statusAuditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(statusAuditLog?.after).toMatchObject({
      status: 'paid'
    })
  })

  it('registers vendor settlement payment proof without finance side effects', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Payment proof vendor ${suffix}`,
          invoiceNo: `INV-PROOF-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Payment proof invoice ${suffix}`,
          attachments: [`https://example.com/uploads/proof-${suffix}.jpg`]
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved for payment proof ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)

      return expenseId
    }

    const createVendorSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Payment proof vendor ${status}`,
          payeeAccountNo: `62220000${Math.round(payableAmount)}`,
          payeeBankName: 'Hangzhou Bank',
          plannedPayAt: '2026-05-20T10:00:00.000Z',
          settlementRemark: `payment proof ${status}`,
          attachments: [`https://example.com/uploads/settlement-${status}.pdf`],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const confirmedExpenseId = await createApprovedExpense('CONFIRMED', 1280)
    const confirmedSettlementId = await createVendorSettlement(confirmedExpenseId, 'confirmed', 1280)
    const pendingExpenseId = await createApprovedExpense('PENDING', 640)
    const pendingSettlementId = await createVendorSettlement(pendingExpenseId, 'pending', 640)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const pendingProofResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 640,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-PENDING-001'
      }
    })
    expect(pendingProofResponse.statusCode).toBe(409)

    const overpayResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 1280.01,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-OVERPAY-001'
      }
    })
    expect(overpayResponse.statusCode).toBe(409)

    const paymentProofResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 1280,
        paymentMethod: ' bank_transfer ',
        paymentReferenceNo: ' PAY-20260506001 ',
        paymentProofAttachments: [
          ' https://example.com/uploads/payment-proof.jpg ',
          '',
          'https://example.com/uploads/payment-bank-receipt.pdf'
        ],
        paymentRemark: ' offline bank payment completed '
      }
    })
    expect(paymentProofResponse.statusCode).toBe(200)
    expect(paymentProofResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-20260506001',
        paymentProofAttachments: [
          'https://example.com/uploads/payment-proof.jpg',
          'https://example.com/uploads/payment-bank-receipt.pdf'
        ],
        paymentRemark: 'offline bank payment completed',
        paidAt: expect.any(String),
        paidById: expect.any(String),
        settledAt: expect.any(String),
        operatedAt: expect.any(String),
        operatedById: expect.any(String)
      }
    })

    const listPaidResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?status=paid&orderNo=${ORDER_NO}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(listPaidResponse.statusCode).toBe(200)
    expect(listPaidResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: confirmedSettlementId,
            status: 'paid',
            paidAmount: 1280,
            paymentReferenceNo: 'PAY-20260506001'
          })
        ])
      }
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.payment_proof.update',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: confirmedSettlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline bank payment completed'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'paid',
      paidAmount: 1280,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PAY-20260506001'
    })
    expect(auditLog?.metadata).toMatchObject({
      orderNo: ORDER_NO,
      expenseId: confirmedExpenseId,
      paidAmount: 1280,
      paymentReferenceNo: 'PAY-20260506001'
    })
  })

  it('records supplier bank payment callbacks as outbound financial postings', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Callback vendor ${suffix}`,
          invoiceNo: `INV-CALLBACK-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Payment callback invoice ${suffix}`,
          attachments: [`https://example.com/uploads/callback-${suffix}.jpg`]
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved for callback ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)
      return expenseId
    }

    const createSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Callback vendor ${status}`,
          payeeAccountNo: `62220000${Math.round(payableAmount)}`,
          payeeBankName: 'Hangzhou Bank',
          plannedPayAt: '2026-05-22T10:00:00.000Z',
          settlementRemark: `callback settlement ${status}`,
          attachments: [`https://example.com/uploads/callback-settlement-${status}.pdf`],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const pendingExpenseId = await createApprovedExpense('PENDING', 680)
    const pendingSettlementId = await createSettlement(pendingExpenseId, 'pending', 680)
    const confirmedExpenseId = await createApprovedExpense('CONFIRMED', 1280)
    const confirmedSettlementId = await createSettlement(confirmedExpenseId, 'confirmed', 1280)

    const pendingCallbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PENDING-001',
        paidAmount: 680,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-PENDING-REF-001'
      }
    })
    expect(pendingCallbackResponse.statusCode).toBe(409)

    const overpayResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-OVERPAY-001',
        paidAmount: 1280.01,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-OVERPAY-REF-001'
      }
    })
    expect(overpayResponse.statusCode).toBe(409)

    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001',
        paymentProofAttachments: ['https://example.com/uploads/bank-callback.pdf'],
        paymentRemark: 'bank callback paid supplier',
        callbackPayload: {
          rawStatus: 'SUCCESS',
          bankSerialNo: 'BANK-PAY-20260508001'
        }
      }
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001',
        paymentRemark: 'bank callback paid supplier'
      })
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const postings = await getFinancialPostings('order_incident_vendor_settlement_ledger', confirmedSettlementId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'vendor_payment',
        direction: 'outbound',
        status: 'posted',
        amount: 128000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        idempotencyKey: 'vendor_payment:mock_bank:BANK-PAY-20260508001'
      })
    ])
  })

  it('verifies signed production vendor callbacks, records retry jobs and replays idempotently', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Production bank vendor ${suffix}`,
          invoiceNo: `INV-PROD-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Production callback expense ${suffix}`,
          attachments: [`https://example.com/uploads/prod-expense-${suffix}.jpg`]
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved production expense ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)
      return expenseId
    }

    const createSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Production callback vendor ${status}`,
          payeeAccountNo: `62228888${Math.round(payableAmount)}`,
          payeeBankName: 'Production Bank',
          settlementRemark: `production callback ${status}`,
          attachments: [`https://example.com/uploads/prod-settlement-${status}.pdf`],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const pendingExpenseId = await createApprovedExpense('RETRY', 860)
    const pendingSettlementId = await createSettlement(pendingExpenseId, 'pending', 860)
    const confirmedExpenseId = await createApprovedExpense('SIGNED', 980)
    const confirmedSettlementId = await createSettlement(confirmedExpenseId, 'confirmed', 980)

    const badSignaturePayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-BAD-SIGN-001',
      paidAmount: 980,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-BAD',
      callbackPayload: {
        rawStatus: 'SUCCESS'
      }
    })
    const badSignatureResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        ...badSignaturePayload,
        signature: 'bad-signature'
      }
    })
    expect(badSignatureResponse.statusCode).toBe(401)

    const retryPayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-RETRY-001',
      paidAmount: 860,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-RETRY',
      paymentRemark: 'first attempt should enter retry queue',
      callbackPayload: {
        rawStatus: 'SUCCESS'
      }
    })
    const retryQueuedResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: retryPayload
    })
    expect(retryQueuedResponse.statusCode).toBe(409)

    const retryJob = await prisma.channelCallbackJob.findFirstOrThrow({
      where: {
        businessType: 'vendor_payment',
        channelTransactionNo: 'PROD-BANK-RETRY-001'
      }
    })
    expect(retryJob).toMatchObject({
      processingStatus: 'retry_scheduled',
      retryCount: 1,
      signatureStatus: 'verified',
      relatedId: pendingSettlementId
    })
    expect(retryJob.nextRetryAt).toBeInstanceOf(Date)

    const validPayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-PAY-20260509001',
      paidAmount: 980,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-20260509001',
      paymentProofAttachments: ['https://example.com/uploads/prod-bank-callback.pdf'],
      paymentRemark: 'signed production bank callback',
      callbackPayload: {
        rawStatus: 'SUCCESS',
        bankSerialNo: 'PROD-BANK-PAY-20260509001'
      }
    })
    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: validPayload
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 980,
        channelCallback: expect.objectContaining({
          processingStatus: 'processed',
          idempotentReplay: false
        })
      })
    })

    const replayResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: validPayload
    })
    expect(replayResponse.statusCode).toBe(200)
    expect(replayResponse.json()).toMatchObject({
      data: expect.objectContaining({
        id: confirmedSettlementId,
        channelCallback: expect.objectContaining({
          processingStatus: 'processed',
          idempotentReplay: true
        })
      })
    })

    const postings = await getFinancialPostings('order_incident_vendor_settlement_ledger', confirmedSettlementId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'vendor_payment',
        direction: 'outbound',
        channel: 'prod_bank',
        channelTransactionNo: 'PROD-BANK-PAY-20260509001',
        debitAccountCode: '6602.03',
        debitAccountName: '维修供应商成本',
        creditAccountCode: '1002.01',
        creditAccountName: '银行存款'
      })
    ])

    const confirmPendingResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'confirmed',
        remark: 'confirm before retry'
      }
    })
    expect(confirmPendingResponse.statusCode).toBe(200)

    const manualRetryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/channel-callback-jobs/${retryJob.id}/retry`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(manualRetryResponse.statusCode).toBe(200)
    expect(manualRetryResponse.json()).toMatchObject({
      data: expect.objectContaining({
        id: pendingSettlementId,
        status: 'paid',
        channelCallback: expect.objectContaining({
          jobId: retryJob.id,
          processingStatus: 'processed'
        })
      })
    })

    const settlementListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?orderNo=${ORDER_NO}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(settlementListResponse.statusCode).toBe(200)
    expect(settlementListResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: confirmedSettlementId,
            channelCallback: expect.objectContaining({
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_bank',
              channelTransactionNo: 'PROD-BANK-PAY-20260509001',
              idempotentReplay: false
            })
          }),
          expect.objectContaining({
            id: pendingSettlementId,
            channelCallback: expect.objectContaining({
              jobId: retryJob.id,
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_bank',
              channelTransactionNo: 'PROD-BANK-RETRY-001',
              idempotentReplay: false
            })
          })
        ])
      }
    })
  })

  it('exports incident expense and vendor settlement reconciliation rows', async () => {
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Export, C',
        invoiceNo: 'INV-ADMIN-EXPORT-001',
        amount: 1330,
        taxAmount: 79.8,
        description: 'Repair invoice export, includes comma\nand newline',
        attachments: ['https://example.com/uploads/export-invoice.jpg']
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for reconciliation export'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const createSettlementResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor Export Co.',
        settlementRemark: 'CSV export should include this payable row',
        status: 'confirmed'
      }
    })
    expect(createSettlementResponse.statusCode).toBe(200)
    const settlementId = createSettlementResponse.json().data.id as string

    const exportResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/reconciliation/export?from=2026-01-01&to=2026-12-31&expenseType=repair_invoice&vendorName=${encodeURIComponent('Repair vendor Export')}&orderNo=${ORDER_NO}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(exportResponse.statusCode).toBe(200)
    const payload = exportResponse.json()
    expect(payload).toMatchObject({
      code: 0,
      data: {
        exportBatchNo: expect.stringMatching(/^ASX/),
        summary: {
          expenseCount: 1,
          expenseAmount: 1330,
          settlementCount: 1,
          payableAmount: 1280,
          taxAmount: 156.6
        },
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'incident_expense',
            recordId: expenseId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor Export, C',
            amount: 1330,
            taxAmount: 79.8,
            status: 'approved'
          }),
          expect.objectContaining({
            category: 'vendor_settlement',
            recordId: settlementId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor Export, C',
            payableAmount: 1280,
            taxAmount: 76.8,
            status: 'confirmed'
          })
        ]),
        csvText: expect.stringContaining('category,recordId,recordNo,expenseNo,settlementNo,orderNo')
      }
    })
    expect(payload.data.csvText).toContain('"Repair vendor Export, C"')
    expect(payload.data.csvText).toContain('"Repair invoice export, includes comma\nand newline"')

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.reconciliation.export',
        targetType: 'order_incident_reconciliation_export',
        targetId: payload.data.exportBatchNo
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String)
    })
    expect(auditLog?.metadata).toMatchObject({
      query: {
        from: '2026-01-01',
        to: '2026-12-31',
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Export',
        orderNo: ORDER_NO
      },
      summary: {
        expenseCount: 1,
        settlementCount: 1
      }
    })
  })
})
