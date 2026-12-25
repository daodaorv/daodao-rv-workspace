import { issueTestCustomerToken } from './helpers/customer-session.js'
import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createSession } from '../src/services/session-service.js'
import { createApp } from '../src/app.js'

import { acceptanceContentSchema, acceptanceReadiness, emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'

let app: Awaited<ReturnType<typeof createApp>>
async function staffToken(actor: { id: string; phone: string; userType: string }, storeId: string | null = null) {
  return (await createSession(app, { ...actor, roles: [] }, 1, storeId)).token
}
async function createIntakeEmployee() {
  const role = { id: 983, code: 'intake_' + randomUUID(), type: 'admin', name: '门店入场经办人' }
  await app.prisma.adminRolePermission.create({ data: { roleCode: role.code, roleType: role.type, roleName: role.name, permissions: ['vehicles.manage', 'fulfillment.dispatch'] } })
  return app.prisma.account.create({ data: { phone: randomUUID(), nickname: role.name, passwordHash: 'unused', userType: 'staff', staffScope: 'store', roles: [role], staffStores: { create: { storeId: 'store_hz_001' } } } })
}
beforeAll(async () => {
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
  app = await createApp()
  const identity = await app.inject({
    url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN }
  })
  const database = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(database).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(database)
})
afterAll(async () => {
  await app?.close()
  vi.unstubAllEnvs()
})

it('档案仅向授权门店展示本店冻结版本，换车后历史仍属于原实车', async () => {
  const db = app.prisma
  const original = randomUUID(), replacement = randomUUID()
  const local = 'store_hz_001', remote = 'store_hz_002'
  const vehicle = { storeId: local, name: '验收历史测试车', brand: '测试', model: '测试', status: 'offline',
    seats: 2, beds: 1, transmission: '自动', fuelType: '柴油', image: '', images: [], features: [], tags: [] }
  await db.vehicle.createMany({ data: [{ ...vehicle, id: original }, { ...vehicle, id: replacement }] })
  const role = { id: 982, code: 'history_' + randomUUID(), type: 'admin', name: '验收历史测试门店' }
  await db.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, roleType: role.type, permissions: ['vehicles.manage', 'fulfillment.dispatch'] } })
  const operator = await db.account.create({data: {phone: randomUUID(), passwordHash: 'unused', nickname: '档案经办人', userType: 'staff', staffScope: 'store', roles: [role], staffStores: { create: { storeId: local } }}})
  const admin = await db.account.findFirstOrThrow({ where: { phone: '13900000000', userType: 'staff' } })
  const owner = await db.account.findFirstOrThrow({ where: { userType: 'customer', status: 'active' } })
  const order = await db.order.create({data: {orderNo: randomUUID(), accountId: owner.id, vehicleId: original,
    pickupStoreId: local, returnStoreId: remote, pickupTime: new Date(), returnTime: new Date(Date.now()+86400000),
    status: 'in_use', totalAmount: 0, actualAmount: 0, contactName: '测试', contactPhone: '13800000000'}})
  const tasks: string[] = []
  for (const [action, storeId] of [['pickup',local],['return',remote]] as const) {
    const task = await db.fulfillmentTask.create({data: {taskNo: randomUUID(), taskType: action, orderId: order.id}})
    await db.fulfillmentTaskLog.create({data: {taskId: task.id, action: 'acceptance_frozen', metadata: {
      version: 1, snapshot: {context: {vehicleId: original, storeId}}
    }}})
    tasks.push(task.id)
  }
  const history = async (actor: typeof admin, id: string) => app.inject({
    url: `/api/admin/v1/vehicles/${id}/acceptance-history`,
    headers: {authorization: 'Bearer '+await staffToken(actor, actor.id === operator.id ? local : null)}
  })
  const readIds = async (actor: typeof admin, id: string) => {
    const response = await history(actor,id)
    expect(response.statusCode, response.body).toBe(200)
    return response.json().data.items.map((item: {taskId:string}) => item.taskId).sort()
  }
  try {
    expect(await readIds(operator, original)).toEqual([tasks[0]])
    expect(await readIds(admin, original)).toEqual([...tasks].sort())
    await db.order.update({where:{id:order.id},data:{vehicleId:replacement}})
    expect(await readIds(admin, replacement)).toEqual([])
    expect(await readIds(operator, original)).toEqual([tasks[0]])
    await db.adminRolePermission.update({where:{roleCode:role.code},data:{permissions:['vehicles.manage']}})
    expect((await history(operator, original)).statusCode).toBe(403)
  } finally {
    await db.fulfillmentTaskLog.deleteMany({where:{taskId:{in:tasks}}})
    await db.fulfillmentTask.deleteMany({where:{id:{in:tasks}}})
    await db.order.delete({where:{id:order.id}})
    await db.vehicle.deleteMany({where:{id:{in:[original,replacement]}}})
    await db.account.delete({where:{id:operator.id}})
    await db.adminRolePermission.delete({where:{roleCode:role.code}})
  }
})
it('固定物品清点分别核对数量与状态，历史冻结内容不补写状态', () => {
  const content = emptyAcceptanceContent()
  const first = content.inventory[0]!
  first.quantity = 0
  delete first.state
  expect(acceptanceContentSchema.parse(content)).toEqual(content)
  expect(acceptanceReadiness(content)).toContain('请填写启动钥匙状态')
  first.state = '未交付，双方已核对'
  expect(acceptanceReadiness(content)).not.toContain('请填写启动钥匙状态')
})
it('附问题接收允许草稿和旧版本缺少经办信息，新冻结版本须记录保管人和整改跟进人', () => {
  const content = emptyAcceptanceContent()
  content.decision = 'conditional'
  delete content.custodyContact
  delete content.followupContact
  expect(acceptanceContentSchema.parse(content)).toEqual(content)
  const issues = acceptanceReadiness(content, 'vehicle_intake')
  expect(issues).toContain('请填写车辆保管人')
  expect(issues).toContain('请填写整改跟进人')
  content.custodyContact = '当班接车员'
  content.followupContact = '门店维修负责人'
  const saved = acceptanceContentSchema.parse(content)
  expect(saved).toMatchObject({ custodyContact: '当班接车员', followupContact: '门店维修负责人' })
  expect(acceptanceReadiness(saved, 'vehicle_intake')).not.toContain('请填写整改跟进人')
  expect(acceptanceReadiness(saved, 'vehicle_intake')).not.toContain('请填写车辆保管人')
})

it.each(['showroom', 'partner_supply', 'cooperation_service'] as const)(
  '%s 双签后按 VIN 建档，重复发起复用原任务',
  async (scene) => {
    const db = app.prisma,
      ref = randomUUID()
    const staff = await createIntakeEmployee()
    const owner = await db.account.create({
      data: {
        phone: '139' + randomInt(10000000, 99999999),
        userType: 'customer',
        status: 'active',
        nickname: '样车移交方',
        passwordHash: staff.passwordHash,
        roles: []
      }
    })
    const partner = await db.cooperationPartner.create({
      data: {
        partnerNo: ref,
        name: '样车供货方',
        entityType: 'company',
        entityName: '供货公司',
        contactName: '移交人',
        contactPhone: '',
        status: 'active',
        storeScopeMode: 'all_stores',
        createdById: staff.id,
        updatedById: staff.id,
        roles: { create: [{ role: 'vehicle_source' }] },
        accountBindings: { create: { accountId: owner.id, createdById: staff.id, updatedById: staff.id } }
      }
    })
    const store = await db.store.findFirstOrThrow({ where: { status: 'active', staffBindings: { some: { accountId: staff.id } } } })
    const profile = await db.brandModelProfile.create({
      data: { brand: '验收品牌', model: ref, vehicleType: 'rv', images: [], features: [] }
    })
    const vin = ('LYS' + ref.replaceAll('-', '')).slice(0, 17).toUpperCase()
    const body = {
      scene,
      ...(scene !== 'showroom' ? { licensePlate: '测' + ref.slice(0, 6).toUpperCase() } : {}),
      sourceId: ref,
      storeId: store.id,
      brandModelProfileId: profile.id,
      vin,
      signerAccountId: owner.id,
      partnerId: partner.id,
      details: { location: '展位一', deliveryList: '样车及资料' }
    }
    if (scene === 'cooperation_service') {
      await db.cooperationServiceOrder.create({
        data: {
          id: ref,
          serviceNo: ref,
          partnerId: partner.id,
          storeId: store.id,
          source: 'partner',
          orderType: 'external',
          externalOrderNo: ref,
          status: 'pending_intake',
          vehicleName: '',
          licensePlate: body.licensePlate!,
          vehicleType: '',
          contactName: '接车人',
          contactPhone: owner.phone,
          expectedStartAt: new Date(),
          expectedEndAt: new Date(),
          services: ['handover'],
          payer: {},
          partnerSnapshot: {},
          createdById: staff.id,
          updatedById: staff.id,
          ruleSnapshot: {
            serviceBooking: true,
            vehicleCase: 'outside_library',
            disposition: 'intake_to_store',
            id: ref,
            version: 1,
            config: {
              businessType: 'temporary',
              handoverPairCents: 21300,
              parkingDayCents: 700,
              longStayRule: 'calendar_boundary_eight_hours'
            }
          },
          tasks: {
            create: ['cooperation_pickup', 'cooperation_return'].map((taskType) => ({
              taskType,
              taskNo: `${ref}-${taskType}`,
              status: 'completed'
            }))
          }
        }
      })
    }
    const headers = {
      authorization:
        'Bearer ' + await staffToken(staff, store.id)
    }
    const post = (input: object) =>
      app.inject({ url: '/api/admin/v1/vehicle-intakes', method: 'POST', headers, payload: input })
    expect((await post({ ...body, signerAccountId: staff.id })).statusCode).toBe(409)
    const r = await post(body)
    expect(r.statusCode, r.body).toBe(200)
    const intake = await db.vehicleIntake.findUniqueOrThrow({ where: { id: r.json().data.id } })
    expect((await post(body)).json().data.taskId).toBe(intake.taskId)
    const otherVin = (vin.startsWith('A') ? 'B' : 'A') + vin.slice(1)
    expect((await post({ ...body, vin: otherVin })).statusCode).toBe(409)
    expect((await post({ ...body, licensePlate: '测另车牌' })).statusCode).toBe(409)
    expect(await db.vehicleIntake.count({ where: { scene, sourceId: ref } })).toBe(1)
    expect(await db.vehicle.findUnique({ where: { intakeVin: vin } })).toBeNull()
    if (scene === 'showroom') {
      const url = `/api/admin/v1/fulfillment/tasks/${intake.taskId}/acceptance`
      const opened = await app.inject({ url, headers })
      expect(opened.statusCode, opened.body).toBe(200)
      const before = await db.vehicleAcceptance.findUnique({ where: { taskId: intake.taskId } })
      await db.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const denied = await app.inject({ url, method: 'PUT', headers, payload: { expectedVersion: before?.version ?? 0, expectedContextToken: opened.json().data.contextToken, content: emptyAcceptanceContent() } })
      expect(denied.statusCode, denied.body).toBe(403)
      expect(await db.vehicleAcceptance.findUnique({ where: { taskId: intake.taskId } })).toEqual(before)
      await db.account.update({ where: { id: staff.id }, data: { roles: staff.roles! } })
    }
    await signIntake(intake, headers, owner, 'accepted')
    const vehicle = await db.vehicle.findUniqueOrThrow({ where: { intakeVin: vin } })
    const history = await app.inject({ url: `/api/admin/v1/vehicles/${vehicle.id}/acceptance-history`, headers })
    expect(history.statusCode, history.body).toBe(200)
    expect(history.json().data).toMatchObject({ hasMore: false, items: [{taskId: intake.taskId}] })
    expect(history.json().data.items).toHaveLength(1)
    const next = await app.inject({ url: `/api/admin/v1/vehicles/${vehicle.id}/acceptance-history?page=2`, headers })
    expect(next.json().data.items).toEqual([])
    expect(vehicle).toMatchObject({
      status: 'offline',
      businessForms: scene === 'showroom' ? ['new_vehicle_sale'] : [],
      licensePlate: body.licensePlate ?? null,
      storeId: store.id
    })
    if (scene === 'cooperation_service')
      expect(await db.cooperationServiceOrder.findUniqueOrThrow({ where: { id: ref } })).toMatchObject({
        status: 'completed',
        vehicleId: vehicle.id,
        handoverAmountCents: 21300
      })
    expect((await db.vehicleIntake.findUniqueOrThrow({ where: { id: intake.id } })).receivedById).toBe(
      staff.id
    )
  }
)

it.each(['accepted', 'rejected'] as const)('寄售委托绑定本车主，双签后按结论处理入场 %s', async decision => {
  const db = app.prisma
  const owner = await db.account.findFirstOrThrow({ where: { userType: 'customer', status: 'active' } })
  const staff = await createIntakeEmployee()
  const store = await db.store.findFirstOrThrow({ where: { status: 'active', staffBindings: { some: { accountId: staff.id } } } })
  const mandate = await db.consignmentMandate.create({
    data: {
      storeId: store.id,
      ownerAccountId: owner.id,
      evaluation: { conditionGrade: 'B' },
      authorization: {},
      settlement: {}
    }
  })
  const profile = await db.brandModelProfile.findFirstOrThrow({ where: { status: 'active' } })
  expect(await db.vehicleIntake.count({ where: { scene: 'consignment', sourceId: mandate.id } })).toBe(0)
  const headers = {
    authorization:
      'Bearer ' + await staffToken(staff, store.id)
  }
  const r = await app.inject({
    method: 'POST',
    url: '/api/admin/v1/vehicle-intakes',
    headers,
    payload: {
      scene: 'consignment',
      sourceId: mandate.id,
      storeId: store.id,
      licensePlate: '测' + randomUUID().slice(0, 6),
      brandModelProfileId: profile.id
    }
  })
  expect(r.statusCode, r.body).toBe(200)
  const intake = await db.vehicleIntake.findUniqueOrThrow({ where: { id: r.json().data.id } })
  expect(intake.signerAccountId).toBe(owner.id)
  await signIntake(intake, headers, owner, decision)
  const current = await db.vehicleIntake.findUniqueOrThrow({ where: { id: intake.id } })
  if (decision === 'accepted') {
    expect(current).toMatchObject({ status: 'accepted', receivedAt: expect.any(Date), receivedById: staff.id, vehicleId: expect.any(String) })
    expect((await db.consignmentMandate.findUniqueOrThrow({ where: { id: mandate.id } })).vehicleId).toBe(current.vehicleId)
    return
  }
  expect(current).toMatchObject({ status: 'rejected', receivedAt: null, vehicleId: null })
  expect((await db.consignmentMandate.findUniqueOrThrow({ where: { id: mandate.id } })).vehicleId).toBeNull()
})

it('托管使用原核验任务并保留车主和申请的合同准入边界', async () => {
  const db = app.prisma
  const staff = await createIntakeEmployee()
  const owner = await db.account.findFirstOrThrow({ where: { userType: 'customer', status: 'active' } })
  const store = await db.store.findFirstOrThrow({ where: { status: 'active', staffBindings: { some: { accountId: staff.id } } } })
  const profile = await db.brandModelProfile.findFirstOrThrow({ where: { status: 'active' } })
  const source = await db.hostingOwnerCarApplication.create({
    data: {
      applicationNo: randomUUID(),
      accountId: owner.id,
      ownerName: '现场车主',
      phone: owner.phone,
      cityId: store.cityId,
      storeId: store.id,
      licenseAssetId: 'test',
      photoAssetIds: [],
      status: 'verify_pending',
      fulfillmentTasks: { create: { taskNo: randomUUID(), taskType: 'hosting_verify', status: 'pending' } }
    },
    include: { fulfillmentTasks: true }
  })
  const headers = {
    authorization:
      'Bearer ' + await staffToken(staff, store.id)
  }
  const response = await app.inject({
    method: 'POST',
    url: '/api/admin/v1/vehicle-intakes',
    headers,
    payload: {
      scene: 'hosting_owner',
      storeId: store.id,
      sourceId: source.id,
      brandModelProfileId: profile.id,
      licensePlate: '测' + randomUUID().slice(0, 6)
    }
  })
  expect(response.statusCode, response.body).toBe(200)
  expect(response.json().data).toMatchObject({
    taskId: source.fulfillmentTasks[0].id,
    signerAccountId: owner.id,
    scene: 'hosting_owner'
  })
  expect(await db.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({
    status: 'verify_pending',
    vehicleId: null,
    bindingId: null,
    contractNo: null
  })
  await signIntake(response.json().data, headers, owner, 'accepted')
  expect(await db.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({
    status: 'verified',
    contractNo: null,
    bindingId: null
  })
})

async function signIntake(
  intake: { taskId: string },
  headers: { authorization: string },
  owner: { id: string; phone: string },
  decision: 'accepted' | 'rejected'
) {
  const db = app.prisma
  const url = `/api/admin/v1/fulfillment/tasks/${intake.taskId}/acceptance`
  const draft = await app.inject({ url, headers })
  expect(draft.statusCode, draft.body).toBe(200)
  const content = emptyAcceptanceContent()
  Object.assign(content, {
    mileage: 12,
    fuelPercent: 60,
    urea: 'full',
    handoverAt: new Date().toISOString(),
    decision,
    remark: '现场双方核对记录'
  })
  content.acknowledgements.inspection = content.acknowledgements.terms = true
  for (const item of content.inventory) {
    item.quantity = 1
    item.state = '完好'
  }
  for (const check of content.checks) check.result = 'normal'
  for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard'] as const) {
    const asset = await db.fileAsset.create({
      data: {
        kind: `vehicle-acceptance:${intake.taskId}`,
        url: '',
        path: 'fixture',
        filename: '车况.png',
        mimeType: 'image/png',
        size: 1
      }
    })
    content.photos.push({ position, assetId: asset.id, label: '车况', remark: '' })
  }
  const read = await app.inject({ url, method: 'GET', headers })
  const save = await app.inject({ url, method: 'PUT', headers, payload: { expectedVersion: 0, expectedContextToken: read.json().data.contextToken, content } })
  expect(save.statusCode, save.body).toBe(200)
  const frozen = await app.inject({
    url: url + '/freeze',
    method: 'POST',
    headers,
    payload: { expectedVersion: 1 }
  })
  expect(frozen.statusCode, frozen.body).toBe(200)
  const ownerHeaders = {
    authorization:
      'Bearer ' + await issueTestCustomerToken(app, owner.id)
  }
  const customerView = await app.inject({ url: `/api/v1/vehicle-acceptances/${intake.taskId}`, headers: ownerHeaders })
  expect(customerView.statusCode, customerView.body).toBe(200)
  const staffDetails = draft.json().data.context.intakeDetails
  expect(customerView.json().data.context.intakeDetails).toEqual(
    staffDetails.filter((item: { label: string }) => item.label !== '接收位置／库位')
  )
  expect(customerView.body).not.toContain('展位一')
  const sign = {
    expectedVersion: 1,
    contentHash: frozen.json().data.contentHash,
    confirmed: true,
    strokes: [Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: (i % 3) / 3 }))]
  }
  const ownerSign = await app.inject({
    url: `/api/v1/vehicle-acceptances/${intake.taskId}/sign`,
    method: 'POST',
    headers: ownerHeaders,
    payload: sign
  })
  expect(ownerSign.statusCode, ownerSign.body).toBe(200)
  expect(ownerSign.json().data.status).toBe('awaiting_signatures')
  const list = await app.inject({ url: '/api/v1/vehicle-intakes', headers: ownerHeaders })
  expect(list.statusCode, list.body).toBe(200)
  expect(list.json().data.items).toContainEqual(
    expect.objectContaining({ taskId: intake.taskId, signed: true })
  )
  expect(
    (await db.vehicleIntake.findUniqueOrThrow({ where: { taskId: intake.taskId } })).receivedAt
  ).toBeNull()
  const staffSign = await app.inject({ url: url + '/sign', method: 'POST', headers, payload: sign })
  expect(staffSign.statusCode, staffSign.body).toBe(200)
  expect(staffSign.json().data.status).toBe('completed')
}
