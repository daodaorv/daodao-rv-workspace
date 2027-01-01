import { request } from './http'
import { normalizeRequiredStringParam } from './params'
import type { LoginParams, LoginPayload, UserProfile } from './types/auth'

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
      if (permission.startsWith('sales_orders.') && permission !== item) continue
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
    credentials: 'include',
    headers: { 'x-pc-session': '1' },
    body: JSON.stringify(payload)
  })

  return {
    token: data.token,
    user: normalizeProfile(data.user),
    isNewUser: data.isNewUser
  }
}

export function fetchWorkspace() {
  return request<{ scope: 'store' | 'headquarters'; currentStoreId: string | null; stores: { id: string; name: string }[] }>('/v1/auth/workspace')
}

export function switchWorkspace(storeId: string) {
  return request<{ currentStoreId: string }>('/v1/auth/workspace', {
    method: 'PUT',
    body: JSON.stringify({ storeId })
  })
}

export async function fetchProfile(): Promise<UserProfile> {
  const data = await request<any>('/v1/users/profile')
  return normalizeProfile(data)
}
