import type { PrismaClient } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { seedManualVerificationData } from '../../prisma/manual-verification-seed.js'
import {
  getManualVerificationSummary,
  type ManualVerificationSummary
} from './manual-test-data-summary.js'
import { assertTestDataMutationAllowed } from '../lib/test-data-mutation-guard.js'

const BASE_ACCOUNT_PHONES = {
  customer: '13800000000',
  communityAuthor: '13600000000',
  pcAdmin: '13900000000',
  mobileAdmin: '13700000000'
} as const

const DELETE_MODEL_EXCLUDES = new Set(['ContentPage', 'SystemConfig', 'VehicleMasterDataArchive'])
const STRING_PREFIX_MARKERS = ['test_', 'TEST-', '[TEST]']
const STRING_CONTAINS_MARKERS = ['[TEST]', 'manual_verification_seed']
const JSON_CONTAINS_MARKERS = ['[TEST]', 'manual_verification_seed']

type PrismaDelegate = {
  count(args?: unknown): Promise<number>
}

export interface ClearManualVerificationSummary {
  totalDeleted: number
  modelCounts: Record<string, number>
}

function delegateName(modelName: string) {
  return `${modelName.charAt(0).toLowerCase()}${modelName.slice(1)}`
}

function quoteIdent(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

function escapeSqlLiteral(value: string) {
  return `'${value.replaceAll("'", "''")}'`
}

function escapeLikeFragment(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

function sqlLikePattern(value: string) {
  return escapeSqlLiteral(value)
}

function buildStringFieldConditions(columnName: string) {
  const column = quoteIdent(columnName)
  return [
    ...STRING_PREFIX_MARKERS.map((marker) => `${column} LIKE ${sqlLikePattern(`${escapeLikeFragment(marker)}%`)} ESCAPE '\\'`),
    ...STRING_CONTAINS_MARKERS.map((marker) => `${column} LIKE ${sqlLikePattern(`%${escapeLikeFragment(marker)}%`)} ESCAPE '\\'`)
  ]
}

function buildJsonFieldConditions(columnName: string) {
  const column = quoteIdent(columnName)
  return JSON_CONTAINS_MARKERS.map((marker) => `${column}::text LIKE ${sqlLikePattern(`%${escapeLikeFragment(marker)}%`)} ESCAPE '\\'`)
}

function buildDeleteWhereSql(model: (typeof Prisma.dmmf.datamodel.models)[number]) {
  const conditions: string[] = []

  for (const field of model.fields) {
    if (field.kind !== 'scalar') {
      continue
    }

    const columnName = field.dbName ?? field.name
    if (field.type === 'String') {
      if (field.isList) {
        const elementConditions = buildStringFieldConditions('marked_value').join(' OR ')
        conditions.push(`EXISTS (SELECT 1 FROM unnest(${quoteIdent(columnName)}) AS marked_values(marked_value) WHERE ${elementConditions})`)
      } else {
        conditions.push(...buildStringFieldConditions(columnName))
      }
    } else if (field.type === 'Json') {
      conditions.push(...buildJsonFieldConditions(columnName))
    }
  }

  return conditions.length > 0 ? conditions.join(' OR ') : ''
}

function buildDeletionModelOrder() {
  const models = Prisma.dmmf.datamodel.models.map((model) => model.name)
  const adjacency = new Map(models.map((name) => [name, [] as string[]]))
  const incomingCounts = new Map(models.map((name) => [name, 0]))

  for (const model of Prisma.dmmf.datamodel.models) {
    for (const field of model.fields) {
      if (field.kind !== 'object' || !field.relationFromFields?.length || field.type === model.name) {
        continue
      }

      adjacency.get(model.name)?.push(field.type)
      incomingCounts.set(field.type, (incomingCounts.get(field.type) ?? 0) + 1)
    }
  }

  const queue = models.filter((name) => incomingCounts.get(name) === 0)
  const sorted: string[] = []

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) {
      continue
    }

    sorted.push(current)

    for (const parent of adjacency.get(current) ?? []) {
      const nextCount = (incomingCounts.get(parent) ?? 0) - 1
      incomingCounts.set(parent, nextCount)
      if (nextCount === 0) {
        queue.push(parent)
      }
    }
  }

  const ordered = sorted.length === models.length ? sorted : models
  const scopeIndex = ordered.indexOf('CommissionPlanScope')
  const planIndex = ordered.indexOf('CommissionPlan')
  if (scopeIndex >= 0 && planIndex >= 0 && scopeIndex > planIndex) {
    ordered.splice(scopeIndex, 1)
    ordered.splice(ordered.indexOf('CommissionPlan'), 0, 'CommissionPlanScope')
  }
  for (const child of ['CooperationPartnerRole']) {
    const childIndex = ordered.indexOf(child)
    if (childIndex > ordered.indexOf('CooperationPartner')) {
      ordered.splice(childIndex, 1)
      ordered.splice(ordered.indexOf('CooperationPartner'), 0, child)
    }
  }
  return ordered
}

async function resolveManualSeedBaseContext(prisma: PrismaClient) {
  const accounts = await prisma.account.findMany({
    where: {
      phone: {
        in: Object.values(BASE_ACCOUNT_PHONES)
      }
    },
    select: {
      id: true,
      phone: true
    }
  })

  const idByPhone = new Map(accounts.map((account) => [account.phone, account.id]))
  const customerId = idByPhone.get(BASE_ACCOUNT_PHONES.customer)
  const communityAuthorId = idByPhone.get(BASE_ACCOUNT_PHONES.communityAuthor)
  const pcAdminId = idByPhone.get(BASE_ACCOUNT_PHONES.pcAdmin)
  const mobileAdminId = idByPhone.get(BASE_ACCOUNT_PHONES.mobileAdmin)

  if (!customerId || !communityAuthorId || !pcAdminId || !mobileAdminId) {
    throw new Error('base seed accounts are missing, run backend prisma:seed first')
  }

  return {
    customerId,
    communityAuthorId,
    pcAdminId,
    mobileAdminId
  }
}

export async function seedManualVerificationTestData(prisma: PrismaClient): Promise<ManualVerificationSummary> {
  assertTestDataMutationAllowed()
  const base = await resolveManualSeedBaseContext(prisma)
  await seedManualVerificationData(prisma, base)
  return getManualVerificationSummary(prisma)
}

export async function clearManualVerificationData(prisma: PrismaClient): Promise<ClearManualVerificationSummary> {
  assertTestDataMutationAllowed()
  const modelByName = new Map(Prisma.dmmf.datamodel.models.map((model) => [model.name, model]))
  const modelCounts: Record<string, number> = {}
  let totalDeleted = 0

  let pendingModels = buildDeletionModelOrder()
  while (pendingModels.length) {
    const deferredModels: string[] = []
    let passDeleted = 0
    let dependencyError: unknown
  for (const modelName of pendingModels) {
    if (DELETE_MODEL_EXCLUDES.has(modelName)) {
      continue
    }

    const model = modelByName.get(modelName)
    if (!model) {
      continue
    }

    let whereSql = buildDeleteWhereSql(model)
    if (modelName === 'CommissionPlanScope') {
      const parent = modelByName.get('CommissionPlan')
      const parentCondition = parent ? buildDeleteWhereSql(parent) : ''
      if (parentCondition) {
        whereSql = `(${whereSql}) OR "planId" IN (SELECT "id" FROM "CommissionPlan" WHERE ${parentCondition})`
      }
    }
    if (modelName === 'CooperationPartnerRole') {
      const parent = modelByName.get('CooperationPartner')
      const parentCondition = parent ? buildDeleteWhereSql(parent) : ''
      if (parentCondition) {
        whereSql = `(${whereSql}) OR "partnerId" IN (SELECT "id" FROM "CooperationPartner" WHERE ${parentCondition})`
      }
    }
    if (!whereSql) {
      continue
    }

    let deleted: number
    try {
      deleted = await prisma.$executeRawUnsafe(
        `DELETE FROM ${quoteIdent(model.dbName ?? model.name)} WHERE ${whereSql}`
      )
    } catch (error) {
      // 双向可空关系会让拓扑排序出现环；先删除其他标记子记录，再重试父记录。
      // 只重试外键约束，绝不扩大删除条件或关闭数据库约束。
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2010' || String(error.meta?.code) !== '23503') throw error
      deferredModels.push(modelName)
      dependencyError = error
      continue
    }

    if (deleted > 0) {
      modelCounts[modelName] = deleted
      totalDeleted += deleted
      passDeleted += deleted
    }
  }
    if (deferredModels.length && !passDeleted) throw dependencyError
    pendingModels = deferredModels
  }

  await prisma.$executeRawUnsafe(
    `UPDATE "ContentPage"
     SET "description" = NULL,
         "status" = 'draft',
         "publishedVersionNo" = NULL,
         "publishedAt" = NULL,
         "updatedAt" = CURRENT_TIMESTAMP
     WHERE "description" LIKE '%[TEST]%' OR "title" LIKE '%[TEST]%'`
  )

  return {
    totalDeleted,
    modelCounts
  }
}

export async function countModelRows(prisma: PrismaClient, modelName: string) {
  const delegate = (prisma as unknown as Record<string, PrismaDelegate>)[delegateName(modelName)]
  if (!delegate) {
    return 0
  }
  return delegate.count()
}
