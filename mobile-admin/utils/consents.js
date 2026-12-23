import { request } from './api.js'

const path = '/ops/v1/agreements/me'
export const getMyConsents = () => request(path)
export const confirmMyConsent = data => request(path, { method: 'POST', data })
/** @returns {Promise<{consentRecordingEnabled: boolean, documents: Array<{businessType: string, title: string, version: number|null, pdfPath: string|null}>}>} */
export const getPublishedAgreements = () => request('/v1/agreements/published', { authenticated: false })
