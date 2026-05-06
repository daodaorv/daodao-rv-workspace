export const SESSION_STORAGE_KEY = 'mobileAdminSession'

export function normalizeProfilePayload(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return null
  }

  return profile
}

export function requireProfilePayload(profile) {
  const normalizedProfile = normalizeProfilePayload(profile)

  if (!normalizedProfile) {
    throw new Error('profile response malformed')
  }

  return normalizedProfile
}

export function normalizeSession(session) {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    return null
  }

  if (typeof session.token !== 'string') {
    return null
  }

  const token = session.token.trim()

  if (!token) {
    return null
  }

  const normalizedSession = {
    ...session,
    token
  }

  if ('profile' in normalizedSession) {
    const profile = normalizeProfilePayload(session.profile)

    if (profile) {
      normalizedSession.profile = profile
    } else {
      delete normalizedSession.profile
    }
  }

  return normalizedSession
}

export function getSessionFromStorage(storage, storageKey = SESSION_STORAGE_KEY) {
  return normalizeSession(storage.getStorageSync(storageKey))
}

export function saveSessionToStorage(storage, session, storageKey = SESSION_STORAGE_KEY) {
  storage.setStorageSync(storageKey, session)
}

export function clearSessionFromStorage(storage, storageKey = SESSION_STORAGE_KEY) {
  storage.removeStorageSync(storageKey)
}

export function getAccessTokenFromStorage(storage, storageKey = SESSION_STORAGE_KEY) {
  return getSessionFromStorage(storage, storageKey)?.token || ''
}
