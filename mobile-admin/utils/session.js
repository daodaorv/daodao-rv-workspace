import {
  SESSION_STORAGE_KEY,
  clearSessionFromStorage,
  getAccessTokenFromStorage,
  getSessionFromStorage,
  saveSessionToStorage
} from './session-core.mjs'

export { SESSION_STORAGE_KEY }

export function getSession() {
  return getSessionFromStorage(uni)
}

export function saveSession(session) {
  saveSessionToStorage(uni, session)
}

export function clearSession() {
  clearSessionFromStorage(uni)
}

export function getAccessToken() {
  return getAccessTokenFromStorage(uni)
}
