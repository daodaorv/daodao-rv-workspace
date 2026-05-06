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
    roles: input.roles ?? []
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

export async function fetchProfile(): Promise<UserProfile> {
  const data = await request<any>('/v1/users/profile')
  return normalizeProfile(data)
}
