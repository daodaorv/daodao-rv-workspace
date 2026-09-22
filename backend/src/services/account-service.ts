import type { Account, DriverLicense } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { normalizeRoleValues, resolveRolePermissions } from './system-role-service.js'

type RoleRecord = Array<{ id: number; code: string; name: string; type: string }>
export type AccountWithLicense = Account & { driverLicense: DriverLicense | null }

export async function findAccountByPhone(phone: string) {
  return prisma.account.findUnique({
    where: { phone },
    include: { driverLicense: true }
  })
}

export async function findAccountById(id: string) {
  return prisma.account.findUnique({
    where: { id },
    include: { driverLicense: true }
  })
}

export async function findAccountByInviteCode(inviteCode: string) {
  return prisma.account.findFirst({
    where: { inviteCode },
    include: { driverLicense: true }
  })
}

export async function createCustomerAccount(input: {
  phone: string
  passwordHash: string
  nickname: string
  avatar: string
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
      avatar: input.avatar,
      userType: 'customer',
      roles,
      inviteCode: input.inviteCode,
      referredById: input.referredById,
      referredAt: input.referredAt
    },
    include: { driverLicense: true }
  })
}

export async function updateProfile(
  accountId: string,
  input: { nickname?: string; avatar?: string; gender?: number | null }
) {
  return prisma.account.update({
    where: { id: accountId },
    data: {
      nickname: input.nickname,
      avatar: input.avatar,
      gender: input.gender ?? undefined
    },
    include: { driverLicense: true }
  })
}

export async function toUserPayload(account: AccountWithLicense) {
  const roles = normalizeRoleValues(account.roles) as RoleRecord
  const permissions = await resolveRolePermissions(prisma, roles)
  const partner = await prisma.cooperationPartner.findUnique({
    where: { accountId: account.id },
    select: { status: true }
  })
  if (partner?.status === 'active' && !permissions.includes('commission.earnings.self')) {
    permissions.push('commission.earnings.self')
  }

  return {
    id: account.id,
    nickname: account.nickname,
    avatar: account.avatar,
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
