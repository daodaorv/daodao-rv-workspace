import type { Account, DriverLicense, FileAsset } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { normalizeRoleValues, resolveRolePermissions } from './system-role-service.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { resolveOssConfig } from './oss-config-service.js'
import { createBusinessHttpError } from '../lib/http-error.js'

type RoleRecord = Array<{ id: number; code: string; name: string; type: string }>
export type AccountWithLicense = Account & { driverLicense: DriverLicense | null; avatarAsset: FileAsset | null }

const accountInclude = { driverLicense: true, avatarAsset: true } as const

export async function findAccountByPhone(phone: string) {
  return prisma.account.findUnique({
    where: { phone },
    include: accountInclude
  })
}

export async function findAccountById(id: string) {
  return prisma.account.findUnique({
    where: { id },
    include: accountInclude
  })
}

export async function findAccountByInviteCode(inviteCode: string) {
  return prisma.account.findFirst({
    where: { inviteCode },
    include: accountInclude
  })
}

export async function createCustomerAccount(input: {
  phone: string
  passwordHash: string
  nickname: string
  avatarAssetId?: string
  inviteCode: string
  referredById?: string
  referredAt?: Date
}) {
  const roles: RoleRecord = [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }]

  return prisma.account.create({
    data: {
      phone: input.phone,
      passwordHash: input.passwordHash,
      nickname: input.nickname,
      avatarAssetId: input.avatarAssetId,
      userType: 'customer',
      roles,
      inviteCode: input.inviteCode,
      referredById: input.referredById,
      referredAt: input.referredAt
    },
    include: accountInclude
  })
}

export async function updateProfile(
  accountId: string,
  input: { nickname?: string; avatarAssetId?: string | null; gender?: number | null }
) {
  if (input.avatarAssetId === undefined) {
    return prisma.account.update({
      where: { id: accountId },
      data: { nickname: input.nickname, gender: input.gender ?? undefined },
      include: accountInclude
    })
  }
  const ossConfig = await resolveOssConfig(prisma)
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${accountId} FOR UPDATE`
    const asset = input.avatarAssetId ? await tx.fileAsset.findUnique({ where: { id: input.avatarAssetId } }) : null
    if (input.avatarAssetId && (!asset || asset.uploadedBy !== accountId || asset.storageProvider !== 'oss' || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(asset.mimeType) || !matchesMediaObjectKey(asset.objectKey, { domain: 'users', entityId: accountId, purpose: 'avatar', visibility: 'public' }, ossConfig.pathPrefix))) {
      throw createBusinessHttpError(400, '头像资源不存在或无权使用')
    }
    await tx.fileAssetReference.deleteMany({ where: { ownerType: 'users', ownerId: accountId, field: 'avatarAssetId' } })
    if (asset) await tx.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'users', ownerId: accountId, field: 'avatarAssetId', purpose: 'avatar', visibility: 'public' } })
    return tx.account.update({
      where: { id: accountId },
      data: { nickname: input.nickname, gender: input.gender ?? undefined, avatarAssetId: asset?.id ?? null },
      include: accountInclude
    })
  })
}

export async function toUserPayload(account: AccountWithLicense) {
  const roles = normalizeRoleValues(account.roles) as RoleRecord
  const permissions = await resolveRolePermissions(prisma, roles)
  const partner = await prisma.cooperationPartner.findUnique({
    where: { accountId: account.id },
    select: { status: true }
  })
  if (partner?.status === 'active') {
    for (const action of ['commission.earnings.self', 'cooperation.inquiries.self', 'cooperation.vehicles.self']) {
      if (!permissions.includes(action)) permissions.push(action)
    }
  }

  return {
    id: account.id,
    nickname: account.nickname,
    avatar: account.avatarAsset?.url ?? '',
    avatarAssetId: account.avatarAsset?.id ?? null,
    phone: account.phone,
    gender: account.gender ?? 0,
    userType: account.userType,
    status: account.status,
    balance: Number((account.balance / 100).toFixed(2)),
    roles,
    permissions,
    adminStoreId: account.adminStoreId ?? null,
    adminOrganizationId: account.adminOrganizationId ?? null,
    profile: {
      driverLicenseNo: account.driverLicense?.licenseNo ?? '',
      driverLicenseFront: account.driverLicense?.frontImage ?? '',
      driverLicenseBack: account.driverLicense?.backImage ?? '',
      driverLicenseStatus: account.driverLicense?.status ?? 'pending'
    }
  }
}
