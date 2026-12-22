import { randomUUID } from 'node:crypto'
import { Prisma, type VehicleIntake } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError as error } from '../lib/http-error.js'
import { completeCooperationVehicleIntake } from './cooperation-vehicle-intake.js'
import { cooperationExecutionReady, readCooperationVehicleCase } from './cooperation-parking.js'
import { syncVehicleSourceBinding } from '../routes/admin-vehicles.js'

export const intakeScenes = [
  'partner_supply',
  'cooperation_service',
  'hosting_owner',
  'showroom',
  'consignment'
] as const
const id = z.string().trim().min(1).max(100)
export const intakeInput = z
  .object({
    scene: z.enum(intakeScenes),
    sourceId: id.optional(),
    storeId: id,
    signerAccountId: id.optional(),
    partnerId: id.optional(),
    vehicleId: id.optional(),
    brandModelProfileId: id.optional(),
    vin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-HJ-NPR-Z0-9]{17}$/, '请核对17位车辆识别号')
      .optional(),
    licensePlate: z.string().trim().toUpperCase().min(2).max(15).optional(),
    previousIntakeId: id.optional(),
    reference: z.string().trim().min(1).max(150).optional(),
    details: z
      .object({
        handoverName: id.optional(),
        location: id.optional(),
        documents: z.string().trim().max(1000).optional(),
        configuration: z.string().trim().max(1000).optional(),
        disclosure: z.string().trim().max(1500).optional(),
        deliveryList: z.string().trim().max(1000).optional()
      })
      .strict()
      .default({})
  })
  .strict()
type Input = z.infer<typeof intakeInput>
type Tx = Prisma.TransactionClient

async function lockSource(tx: Tx, scene: string, id: string) {
  if (scene === 'hosting_owner')
    await tx.$queryRaw`SELECT id FROM HostingOwnerCarApplication WHERE id=${id} FOR UPDATE`
  else if (scene === 'consignment')
    await tx.$queryRaw`SELECT id FROM ConsignmentMandate WHERE id=${id} FOR UPDATE`
  else if (scene === 'cooperation_service')
    await tx.$queryRaw`SELECT id FROM CooperationServiceOrder WHERE id=${id} FOR UPDATE`
}
async function resolveSource(tx: Tx, b: Input) {
  const sourceId = b.sourceId ?? b.reference
  if (sourceId) await lockSource(tx, b.scene, sourceId)
  let signer = b.signerAccountId,
    partner = b.partnerId,
    linked = b.vehicleId,
    version: number | null = null
  if (b.scene === 'hosting_owner') {
    const a = await tx.hostingOwnerCarApplication.findFirst({
      where: { id: sourceId ?? '', storeId: b.storeId, status: 'verify_pending' }
    })
    if (!a) throw error(409, '托管申请不在本店待核验状态')
    signer = a.accountId
    linked = a.vehicleId ?? linked
  } else if (b.scene === 'consignment') {
    const m = await tx.consignmentMandate.findFirst({
      where: {
        id: sourceId ?? '',
        storeId: b.storeId,
        status: {
          in: ['submitted', 'evaluating', 'pending_authorization', 'authorized', 'vehicle_linked', 'listed']
        }
      }
    })
    if (!m) throw error(409, '寄售委托不在本店可接收状态')
    signer = m.ownerAccountId
    linked = m.vehicleId ?? linked
  } else if (b.scene === 'cooperation_service') {
    const s = await tx.cooperationServiceOrder.findFirst({
      where: { id: sourceId ?? '', storeId: b.storeId, status: 'pending_intake' },
      include: { tasks: true, parking: true }
    })
    if (
      !s ||
      s.vehicleId ||
      readCooperationVehicleCase(s.ruleSnapshot).disposition !== 'intake_to_store' ||
      !cooperationExecutionReady(s)
    )
      throw error(409, '合作服务尚未进入可入库节点')
    if (s.licensePlate !== b.licensePlate) throw error(409, '车牌与合作服务单不一致')
    signer = s.signerAccountId ?? signer
    partner = s.partnerId
    version = s.version
  }
  if (!sourceId || !signer) throw error(400, '请提供来源单号及有授权的交车人')
  if (linked && b.vehicleId && linked !== b.vehicleId) throw error(409, '实车与来源单不一致')
  if (
    b.scene === 'partner_supply' ||
    b.scene === 'showroom' ||
    (b.scene === 'cooperation_service' &&
      !(await tx.cooperationServiceOrder.count({ where: { id: sourceId, signerAccountId: signer } })))
  ) {
    if (
      !partner ||
      !(await tx.cooperationPartnerAccountBinding.findFirst({
        where: {
          accountId: signer,
          partnerId: partner,
          status: 'active',
          partner: {
            status: 'active',
            OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: b.storeId } } }],
            ...(b.scene === 'partner_supply'
              ? { roles: { some: { role: 'vehicle_source', status: 'active' } } }
              : {})
          }
        }
      }))
    )
      throw error(409, '供车方授权签署账号未绑定或已经失效')
  }
  if (!(await tx.account.count({ where: { id: signer, status: 'active', userType: 'customer' } })))
    throw error(409, '交车人账号尚未绑定或不可用')
  return {
    sourceId,
    signerAccountId: signer,
    partnerId: partner ?? null,
    vehicleId: linked ?? null,
    sourceVersion: version
  }
}

export async function createVehicleIntake(tx: Tx, actorId: string, b: Input) {
  const sourceId = b.sourceId ?? b.reference
  if (!sourceId) throw error(400, '请填写来源单号')
  const store = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM Store WHERE id=${b.storeId} FOR UPDATE`
  if (!store.length) throw error(404, '接车门店不存在')
  const existing = await tx.vehicleIntake.findFirst({
    where: { scene: b.scene, sourceId },
    orderBy: { attempt: 'desc' }
  })
  if (existing?.storeId && existing.storeId !== b.storeId) throw error(404, '本店未找到来源单')
  if (existing && (!b.previousIntakeId || existing.previousIntakeId === b.previousIntakeId)) {
    if (
      (b.vin && b.vin !== existing.vin) ||
      (b.licensePlate && b.licensePlate !== existing.licensePlate) ||
      (b.vehicleId && b.vehicleId !== existing.vehicleId)
    )
      throw error(409, '实车与已有入场验收记录不一致，请重新核对')
    return existing
  }
  const pausedScenes = (process.env.VEHICLE_INTAKE_PAUSED_SCENES ?? '')
    .split(',')
    .map((scene) => scene.trim())
  if (pausedScenes.includes(b.scene)) throw error(503, '当前入场场景已暂停新建验收单')
  if (
    b.previousIntakeId &&
    (!existing ||
      existing.id !== b.previousIntakeId ||
      !['reinspect', 'conditional'].includes(existing.status))
  )
    throw error(409, '当前入场记录不需要复验或版本已变化')
  if (
    b.previousIntakeId &&
    existing &&
    (existing.vin !== (b.vin ?? existing.vin) ||
      (existing.licensePlate && b.licensePlate && existing.licensePlate !== b.licensePlate) ||
      (existing.vehicleId && b.vehicleId && existing.vehicleId !== b.vehicleId))
  )
    throw error(409, '复验必须核对同一实车')
  if (b.previousIntakeId && existing) {
    b = {
      ...b,
      vin: existing.vin ?? b.vin,
      licensePlate: existing.licensePlate ?? b.licensePlate,
      vehicleId: existing.vehicleId ?? b.vehicleId,
      partnerId: existing.partnerId ?? b.partnerId,
      signerAccountId: existing.signerAccountId,
      brandModelProfileId: existing.brandModelProfileId ?? b.brandModelProfileId
    }
  }
  const source =
    existing &&
    b.scene === 'cooperation_service' &&
    (await tx.vehicleIntake.count({ where: { scene: b.scene, sourceId, receivedAt: { not: null } } })) > 0
      ? {
          sourceId,
          signerAccountId: existing.signerAccountId,
          partnerId: existing.partnerId,
          vehicleId: existing.vehicleId,
          sourceVersion: existing.sourceVersion
        }
      : await resolveSource(tx, b)
  const vehicle = source.vehicleId
    ? await tx.vehicle.findFirst({
        where: {
          id: source.vehicleId,
          storeId: b.storeId,
          status: { notIn: ['retired', 'in_use', 'rented'] }
        }
      })
    : null
  if (source.vehicleId && !vehicle) throw error(409, '车辆与接收门店或当前状态不符')
  if (vehicle?.licensePlate && b.licensePlate && vehicle.licensePlate !== b.licensePlate)
    throw error(409, '档案车牌不一致')
  if (!vehicle && !b.brandModelProfileId) throw error(400, '库外车须选择品牌车型')
  if (!vehicle && !b.vin && !b.licensePlate) throw error(400, '库外车须核对车牌或车辆识别号')
  if (b.scene === 'showroom' && !b.vin) throw error(400, '样车接收须核对车辆识别号')
  if (
    b.brandModelProfileId &&
    !(await tx.brandModelProfile.count({ where: { id: b.brandModelProfileId, status: 'active' } }))
  )
    throw error(409, '车型资料不可用')
  const task =
    b.scene === 'hosting_owner' && !existing
      ? await tx.fulfillmentTask.findFirst({
          where: {
            hostingOwnerCarApplicationId: sourceId,
            taskType: 'hosting_verify',
            status: { in: ['pending', 'accepted', 'in_progress'] }
          }
        })
      : await tx.fulfillmentTask.create({
          data: {
            taskNo: 'YS' + randomUUID(),
            taskType: b.scene === 'hosting_owner' ? 'hosting_verify' : 'vehicle_intake',
            hostingOwnerCarApplicationId: b.scene === 'hosting_owner' ? sourceId : undefined,
            createdById: actorId,
            status: 'in_progress',
            startedAt: new Date()
          }
        })
  if (!task) throw error(409, '托管现场核验任务不存在或已结束')
  return tx.vehicleIntake.create({
    data: {
      ...source,
      attempt: (existing?.attempt ?? 0) + 1,
      previousIntakeId: b.previousIntakeId,
      scene: b.scene,
      taskId: task.id,
      storeId: b.storeId,
      vin: b.vin,
      licensePlate: b.licensePlate ?? vehicle?.licensePlate,
      brandModelProfileId: b.brandModelProfileId ?? vehicle?.brandModelProfileId,
      details: { ...b.details, reference: b.reference ?? sourceId }
    }
  })
}

export async function assertVehicleIntakeOpen(tx: Tx, i: VehicleIntake) {
  const [current] = await tx.$queryRaw<
    { status: string }[]
  >`SELECT status FROM VehicleIntake WHERE id=${i.id} FOR UPDATE`
  if (current?.status !== 'pending' || i.status !== 'pending') throw error(409, '入场验收已经处理')
  if (
    i.scene === 'cooperation_service' &&
    i.previousIntakeId &&
    (await tx.vehicleIntake.count({
      where: { scene: i.scene, sourceId: i.sourceId, receivedAt: { not: null } }
    })) > 0
  ) {
    const service = await tx.cooperationServiceOrder.findFirst({
      where: {
        id: i.sourceId,
        storeId: i.storeId,
        vehicleId: i.vehicleId,
        status: 'completed',
        partnerId: i.partnerId ?? undefined
      }
    })
    if (!service || (service.signerAccountId && service.signerAccountId !== i.signerAccountId))
      throw error(409, '合作服务复验来源已改变')
    return
  }
  const source = await resolveSource(tx, {
    scene: z.enum(intakeScenes).parse(i.scene),
    sourceId: i.sourceId,
    storeId: i.storeId,
    signerAccountId: i.signerAccountId,
    partnerId: i.partnerId ?? undefined,
    vehicleId: i.vehicleId ?? undefined,
    licensePlate: i.licensePlate ?? undefined,
    details: {}
  })
  if (
    source.signerAccountId !== i.signerAccountId ||
    source.sourceVersion !== i.sourceVersion ||
    source.vehicleId !== i.vehicleId ||
    source.partnerId !== i.partnerId
  )
    throw error(409, '业务来源、车辆或授权已变更，请重新核对')
}

export async function completeVehicleIntake(
  tx: Tx,
  i: VehicleIntake,
  _actorId: string,
  content: { templateVersion: string; decision?: string | null; handoverAt?: string | null; remark: string }
) {
  await assertVehicleIntakeOpen(tx, i)
  const result = content.decision
  if (
    content.templateVersion !== 'vehicle-acceptance-v2' ||
    !result ||
    !['accepted', 'conditional', 'reinspect', 'rejected'].includes(result)
  )
    throw error(409, '入场签署需要新版验收结论')
  if (result === 'rejected' || result === 'reinspect') {
    await tx.vehicleIntake.update({ where: { id: i.id }, data: { status: result } })
    return
  }
  const [staff] = await tx.vehicleAcceptanceSignature.findMany({
    where: { acceptance: { taskId: i.taskId }, role: 'staff' },
    orderBy: { version: 'desc' },
    take: 1,
    select: { actorId: true }
  })
  if (!staff) throw error(409, '缺少本次经办员工签署记录')
  const receiver = staff.actorId
  const receivedAt = content.handoverAt ? new Date(content.handoverAt) : new Date()
  if (receivedAt.getTime() > Date.now() + 60000) throw error(400, '实际交接时间不能晚于当前时间')
  // Unique VIN and plate constraints protect simultaneous receipts at different stores.
  const vinRecord = i.vin ? await tx.vehicle.findUnique({ where: { intakeVin: i.vin } }) : null
  const plateRecord = i.licensePlate
    ? await tx.vehicle.findUnique({ where: { licensePlate: i.licensePlate } })
    : null
  let vehicle = i.vehicleId
    ? await tx.vehicle.findUniqueOrThrow({ where: { id: i.vehicleId } })
    : (vinRecord ?? plateRecord)
  if (vehicle) {
    await tx.$queryRaw`SELECT id FROM Vehicle WHERE id=${vehicle.id} FOR UPDATE`
    vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })
    if (
      vehicle.storeId !== i.storeId ||
      ['retired', 'in_use', 'rented'].includes(vehicle.status) ||
      (vinRecord && vinRecord.id !== vehicle.id) ||
      (plateRecord && plateRecord.id !== vehicle.id) ||
      (i.vin && vehicle.intakeVin && vehicle.intakeVin !== i.vin) ||
      (i.licensePlate && vehicle.licensePlate && i.licensePlate !== vehicle.licensePlate) ||
      (i.brandModelProfileId &&
        vehicle.brandModelProfileId &&
        vehicle.brandModelProfileId !== i.brandModelProfileId)
    )
      throw error(409, '车辆身份、门店或状态冲突，请核对车辆档案')
    if (
      (i.scene === 'partner_supply' || i.scene === 'cooperation_service') &&
      vehicle.sourceOwnerId &&
      vehicle.sourceOwnerId !== i.partnerId
    )
      throw error(409, '车辆来源主体与当前业务不同')
    if (i.scene === 'hosting_owner' || i.scene === 'consignment') {
      const otherOwnerBinding = await tx.hostingVehicleBinding.count({
        where: { vehicleId: vehicle.id, status: { not: 'terminated' }, accountId: { not: i.signerAccountId } }
      })
      if (otherOwnerBinding || (vehicle.sourceOwnerId && vehicle.sourceOwnerId !== i.signerAccountId))
        throw error(409, '实车已有其他来源主体或车主绑定')
    }
    if (
      i.scene === 'consignment' &&
      (await tx.consignmentMandate.count({
        where: {
          vehicleId: vehicle.id,
          id: { not: i.sourceId },
          status: {
            in: ['submitted', 'evaluating', 'pending_authorization', 'authorized', 'vehicle_linked', 'listed']
          }
        }
      }))
    )
      throw error(409, '该车辆已关联其他在办寄售委托')
    vehicle = await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { intakeAt: receivedAt, intakeVin: i.vin ?? undefined, licensePlate: i.licensePlate ?? undefined }
    })
  } else {
    const profile = await tx.brandModelProfile.findFirst({
      where: { id: i.brandModelProfileId ?? '', status: 'active' }
    })
    if (!profile) throw error(409, '入库前需核对有效车型资料')
    const sourceType =
      i.scene === 'partner_supply' || i.scene === 'cooperation_service'
        ? 'partner'
        : i.scene === 'hosting_owner'
          ? 'hosting'
          : 'self_operated'
    vehicle = await tx.vehicle.create({
      data: {
        id: 'vehicle_' + randomUUID(),
        brandModelProfileId: profile.id,
        brand: profile.brand,
        model: profile.model,
        name: `${profile.brand} ${profile.model}`,
        vehicleType: profile.vehicleType,
        seats: profile.seats,
        beds: profile.beds,
        transmission: profile.transmission,
        fuelType: profile.fuelType,
        features: profile.features ?? [],
        images: profile.images ?? [],
        image: '',
        tags: [],
        sourceType,
        sourceOwnerId:
          sourceType === 'partner' ? i.partnerId : sourceType === 'hosting' ? i.signerAccountId : null,
        storeId: i.storeId,
        status: 'offline',
        businessForms:
          i.scene === 'showroom'
            ? ['new_vehicle_sale']
            : i.scene === 'consignment'
              ? ['consignment_sale']
              : i.scene === 'hosting_owner'
                ? ['hosting']
                : [],
        licensePlate: i.licensePlate,
        intakeVin: i.vin,
        intakeAt: receivedAt
      }
    })
  }
  if (i.scene === 'partner_supply') {
    await syncVehicleSourceBinding(tx, {
      vehicleId: vehicle.id,
      sourceType: 'partner',
      sourceOwnerId: i.partnerId ?? undefined,
      plateNumber: vehicle.licensePlate ?? ''
    })
    await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { sourceType: 'partner', sourceOwnerId: i.partnerId }
    })
  }
  if (
    i.scene === 'cooperation_service' &&
    !(await tx.vehicleIntake.count({
      where: { scene: i.scene, sourceId: i.sourceId, receivedAt: { not: null } }
    }))
  )
    await completeCooperationVehicleIntake(tx, {
      id: i.sourceId,
      version: i.sourceVersion!,
      acceptanceTaskId: i.taskId,
      actorId: receiver,
      vehicle
    })
  if (i.scene === 'hosting_owner') {
    const changed = await tx.hostingOwnerCarApplication.updateMany({
      where: { id: i.sourceId, status: 'verify_pending', assetStatus: 'pending' },
      data: { vehicleId: vehicle.id, status: result === 'accepted' ? 'verified' : 'verify_pending' }
    })
    if (!changed.count) throw error(409, '托管申请已处理，不能继续核验')
  }
  if (i.scene === 'consignment')
    await tx.consignmentMandate.update({ where: { id: i.sourceId }, data: { vehicleId: vehicle.id } })
  await tx.vehicleIntake.update({
    where: { id: i.id },
    data: { status: result, receivedAt, receivedById: receiver, vehicleId: vehicle.id }
  })
  await tx.vehicleOperationRecord.create({
    data: {
      vehicleId: vehicle.id,
      title: result === 'conditional' ? '车辆附问题接收' : '车辆入场接收',
      recordType: 'intake_acceptance',
      occurredAt: receivedAt,
      attachments: [],
      createdById: receiver,
      description: content.remark || i.sourceId
    }
  })
}
