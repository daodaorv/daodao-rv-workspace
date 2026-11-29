import { request, requestBlob } from './http'

export type ParkingMedia = { id: string; url: string; type: 'image' | 'video' }
export type ParkingStoredMedia = { assetId: string; type: ParkingMedia['type'] }
export type ParkingStore = { id: string; name: string; address: string; status: string; staticParkingOutdoor: boolean; staticParkingIndoor: boolean }
export type ParkingVehicle = { id: string; licensePlate: string; vehicleName: string; mileage: number; checkedInAt: string; status: string }
export type ParkingApplication = { id: string; applicationNo: string; status: string; paymentStatus: string; ownerName: string | null; contactPhone: string | null; storeId: string | null; store: ParkingStore | null; licensePlate: string | null; vehicleName: string | null; parkingType: string | null; assigneeId: string | null; endAt: string | null; totalFee: number; plan: { name: string; parkingType: string }; vehicle: ParkingVehicle | null }
export type ParkingRecord = { id: string; kind: string; category: string; description: string; occurredAt: string; status: string; media: ParkingMedia[]; updates: { id: string; status: string; description: string; createdAt: string; media: ParkingMedia[] }[] }
export type ParkingStoredRecord = Omit<ParkingRecord, 'media' | 'updates'> & {
  media: ParkingStoredMedia[]
  updates: (Omit<ParkingRecord['updates'][number], 'media'> & { media: ParkingStoredMedia[] })[]
}
export const parkingBase = '/admin/v1/hosting/static-parking'
export const parkingRead = <T>(path: string) => request<T>(parkingBase + path)
export const parkingWrite = <T>(path: string, body: unknown, method = 'POST') => request<T>(parkingBase + path, { method, body: JSON.stringify(body) })
export async function uploadParkingMedia(applicationId: string, file: File): Promise<ParkingMedia> {
  const data = new FormData()
  data.append('file', file)
  const result = await request<{ id: string; url: string; mimeType: string }>(`${parkingBase}/${applicationId}/media`, { method: 'POST', body: data })
  return { id: result.id, url: result.url, type: result.mimeType.startsWith('video/') ? 'video' : 'image' }
}

export const downloadParkingMedia = (applicationId: string, assetId: string) =>
  requestBlob(`${parkingBase}/${encodeURIComponent(applicationId)}/media/${encodeURIComponent(assetId)}`)
