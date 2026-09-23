import {
  SESSION_STORAGE_KEY,
  clearSessionFromStorage,
  getAccessTokenFromStorage,
  getSessionFromStorage,
  saveSessionToStorage
} from './session-core.mjs'
import { storage } from './storage'

export { SESSION_STORAGE_KEY }

export function getSession() {
  return getSessionFromStorage(storage)
}

export function saveSession(session) {
  saveSessionToStorage(storage, session)
}

export function clearSession() {
  clearSessionFromStorage(storage)
}

export function getAccessToken() {
  return getAccessTokenFromStorage(storage)
}
