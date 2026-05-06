export const AUTH_EXPIRED_EVENT = 'auth-expired'

export function clearStoredAuthSession() {
  uni.removeStorageSync('token')
  uni.removeStorageSync('refreshToken')
  uni.removeStorageSync('userInfo')
  uni.removeStorageSync('userRoles')
}

export function emitAuthExpired(reason = 'expired') {
  clearStoredAuthSession()
  uni.$emit(AUTH_EXPIRED_EVENT, { reason })
}
