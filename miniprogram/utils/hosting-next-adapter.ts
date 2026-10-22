type RecordLike = Record<string, unknown>

const text = (value: unknown) => value == null ? '' : String(value)
const id = (value: unknown) => value == null ? '' : String(value)

export function normalizeNextHostingApplication(input: unknown) {
  const item = input && typeof input === 'object' ? input as RecordLike : {}
  let photoAssetIds: string[] = []
  if (Array.isArray(item.photoAssetIds)) photoAssetIds = item.photoAssetIds.map(id)
  else if (typeof item.photoAssetIdsJson === 'string') {
    try { const parsed = JSON.parse(item.photoAssetIdsJson); if (Array.isArray(parsed)) photoAssetIds = parsed.map(id) } catch { photoAssetIds = [] }
  }
  return {
    id: id(item.id), applicationNo: text(item.applicationNo), source: text(item.applicationType),
    ownerName: text(item.ownerName), phone: text(item.ownerPhone ?? item.phone), cityId: id(item.cityId),
    storeId: id(item.storeId), status: text(item.status), description: text(item.description),
    licenseAssetId: id(item.licenseAssetId), photoAssetIds
  }
}

export function buildNextHostingStructuredApplicationPayload(input: { applicationType: string; ownerName: string; phone: string; cityId: string; storeId: string; licenseAssetId: string; photoAssetIds: string[] }) {
  return {
    applicationType: input.applicationType, ownerName: input.ownerName.trim(), phone: input.phone.trim(),
    cityId: Number(input.cityId), storeId: Number(input.storeId), licenseAssetId: Number(input.licenseAssetId),
    photoAssetIdsJson: JSON.stringify(input.photoAssetIds.map(Number))
  }
}

export function normalizeNextHostingVehicle(input: unknown) {
  const item = input && typeof input === 'object' ? input as RecordLike : {}
  return { id: id(item.vehicleId ?? item.id), name: text(item.vehicleName ?? item.name), operationStatus: text(item.operationStatus), bindingStatus: text(item.bindingStatus) }
}
