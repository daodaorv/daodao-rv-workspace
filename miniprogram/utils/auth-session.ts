export const AUTH_EXPIRED_EVENT = 'auth-expired'
export const AUTH_SESSION_CLEARED_EVENT = 'auth-session-cleared'

export function clearStoredAuthSession() {
  const hadToken = Boolean(uni.getStorageSync('token'))
  uni.removeStorageSync('token')
  uni.removeStorageSync('refreshToken')
  uni.removeStorageSync('userInfo')
  uni.removeStorageSync('userRoles')
  if (hadToken) uni.$emit(AUTH_SESSION_CLEARED_EVENT)
}

export function emitAuthExpired(reason = 'expired') {
  clearStoredAuthSession()
  uni.$emit(AUTH_EXPIRED_EVENT, { reason })
}
