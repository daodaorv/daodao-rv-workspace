import { request } from './http'

export type AgreementType = 'user_agreement' | 'privacy_policy'
export type PublishedAgreements = {
  consentRecordingEnabled: boolean
  documents: { businessType: AgreementType; title: string; version: number | null; pdfPath: string | null }[]
}
export type ConsentInput = { businessType: AgreementType; version: number; confirmed: true }
export type MyConsents = {
  documents: { businessType: AgreementType; version: number | null; status: 'unpublished' | 'required' | 'confirmed' | 'updated' | 'reconfirm' }[]
  records: { businessType: AgreementType; version: number; action: 'confirm'; confirmedAt: string; source: 'miniprogram' | 'admin' | 'ops' }[]
}
const path = '/admin/v1/agreements/me'
export const getMyConsents = () => request<MyConsents>(path)
export const confirmMyConsent = (input: ConsentInput) => request<MyConsents>(path, { method: 'POST', body: JSON.stringify(input) })
export const getPublishedAgreements = () => request<PublishedAgreements>('/v1/agreements/published')
