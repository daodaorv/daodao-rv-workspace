import { get, post } from '@/utils/request'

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
const path = '/v1/agreements/me'
export const getMyConsents = () => get<MyConsents>(path).then(result => result.data)
export const confirmMyConsent = (input: ConsentInput) => post<MyConsents>(path, input).then(result => result.data)
export const getPublishedAgreements = () => get<PublishedAgreements>('/v1/agreements/published').then(result => result.data)
