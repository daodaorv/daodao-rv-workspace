import { post } from '@/utils/request'

export interface DriverLicenseOcrResult {
  ocrToken: string
  name: string
  maskedNumber: string
  carClass: string
  validTo: string
}

export function recognizeDriverLicense(frontAssetId: string, backAssetId: string) {
  return post<DriverLicenseOcrResult>('/v1/driver-license/ocr', {
    frontAssetId,
    backAssetId
  }).then((response) => response.data)
}
