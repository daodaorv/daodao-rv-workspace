export interface UserRole {
  id: number
  code: string
  name: string
  type: 'customer' | 'admin'
}

export interface UserProfile {
  id: string
  nickname: string
  avatar: string
  phone: string
  gender: number
  realName?: string | null
  idCard?: string | null
  driverLicenseNo?: string | null
  driverLicenseFront?: string | null
  driverLicenseBack?: string | null
  roles: UserRole[]
  permissions: string[]
}

export interface LoginPayload {
  token: string
  refreshToken: string
  user: UserProfile
  isNewUser?: boolean
}

export interface LoginParams {
  phone: string
  password: string
}
