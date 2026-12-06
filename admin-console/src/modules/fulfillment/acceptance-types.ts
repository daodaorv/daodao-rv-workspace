export interface Check {
  code: string
  result: string
  remark: string
}
export interface Photo {
  assetId: string
  position: string
  remark: string
  label?: string
}
export interface Damage {
  id: string
  position: string
  description: string
  comparison: string
  disposition?: 'repair'
  overviewAssetId: string | null
  detailAssetId: string | null
  side?: string
  x?: number | null
  y?: number | null
  type?: string
  baselineDamageId?: string | null
}
export interface AcceptanceContent {
  templateVersion: string
  mileage: number | null
  fuelPercent: number | null
  batteryPercent: number | null
  waterPercent: number | null
  checks: Check[]
  photos: Photo[]
  damages: Damage[]
  conclusion: string
  remark: string
  decision?: string | null
  custodyContact?: string
  followupContact?: string
  handoverAt?: string | null
  nextMaintenanceMileage?: number | null
  urea?: string | null
  inventory?: Array<{ code: string; quantity: number | null; state?: string; remark: string }>
  extras?: Array<{ name: string; quantity: number; state: string }>
  acknowledgements?: Record<string, boolean>
}
export interface AcceptancePayload {
  contextToken?: string
  taskNo: string
  action: string
  editable: boolean
  legacyReview?: { version: number; checks: Array<Check & { label: string }>; damages: Damage[]; remark: string; conclusion: string } | null
  draftContent?: AcceptanceContent | null
  template: AcceptanceContent
  readiness: string[]
  fees?: Array<{ id: string; reason: string; amount: number; status: string }>
  disputeReason?: string | null
  record: {
    version: number
    content: AcceptanceContent
    status: string
    contentHash: string
    staffSigned: boolean
    customerSigned?: boolean
  } | null
  definitions?: {
    checks: Array<{ code: string; label: string; group: string; hint: string }>
    inventory: Array<{ code: string; label: string; group: string }>
  }
  baseline?: { taskId: string; version: number; content: AcceptanceContent } | null
  context?: { vehicleId?: string; vehicleName?: string; vehicleImage?: string | null; contractNo?: string | null; licensePlate?: string; vin?: string; storeName?: string; businessNo?: string; sourceId?: string; intakeDetails?: Array<{label:string; value:string}> }
}
