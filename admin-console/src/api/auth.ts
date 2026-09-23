import { request } from './http'
import { normalizeRequiredStringParam } from './params'
import type { LoginParams, LoginPayload, UserProfile } from './types'

export function assertProfilePayload(input: any): asserts input is Record<string, any> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('profile response malformed')
  }
}

function normalizeProfile(input: any): UserProfile {
  assertProfilePayload(input)
  const permissions: string[] = []
  const seenPermissions = new Set<string>()

  if (Array.isArray(input.permissions)) {
    for (const item of input.permissions) {
      if (typeof item !== 'string') {
        continue
      }
      const permission = item.trim()
      if (!permission || seenPermissions.has(permission)) {
        continue
      }
      seenPermissions.add(permission)
      permissions.push(permission)
    }
  }

  return {
    id: input.id,
    nickname: input.nickname,
    avatar: input.avatar,
    phone: input.phone,
    gender: input.gender ?? 0,
    realName: input.realName ?? input.nickname ?? null,
    idCard: input.idCard ?? null,
    driverLicenseNo: input.profile?.driverLicenseNo ?? input.driverLicenseNo ?? null,
    driverLicenseFront: input.profile?.driverLicenseFront ?? input.driverLicenseFront ?? null,
    driverLicenseBack: input.profile?.driverLicenseBack ?? input.driverLicenseBack ?? null,
    roles: input.roles ?? [],
    permissions
  }
}

export async function loginWithPassword(params: LoginParams): Promise<LoginPayload> {
  const input = params as Partial<LoginParams> | null | undefined
  const payload: LoginParams = {
    phone: normalizeRequiredStringParam(input?.phone, 'phone'),
    password: normalizeRequiredStringParam(input?.password, 'password')
  }

  const data = await request<any>('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload)
  })

  return {
    token: data.token,
    refreshToken: data.refreshToken,
    user: normalizeProfile(data.user),
    isNewUser: data.isNewUser
  }
}

export async function registerPcAdminApplication(params: {
  phone: string
  password: string
  applicantName: string
  storeId?: string
  reason: string
}) {
  const data = await request<any>('/v1/auth/mobile-admin-register', {
    method: 'POST',
    body: JSON.stringify({ ...params, targetUserType: 'pc_admin' })
  })
  return data as { applicationNo: string; message: string }
}

export async function fetchProfile(): Promise<UserProfile> {
  const data = await request<any>('/v1/users/profile')
  return normalizeProfile(data)
}
