import { normalizeVehicleType, isVehicleType } from './vehicle-types.mjs'
import { getTaskStatusCode } from './api-logic.mjs'

const HOSTING_SELF_USE_PREFIX = 'hosting-self-use:'
const HOSTING_OWNER_CAR_PREFIX = 'hosting-owner-car:'
const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress']

export const HOSTING_VIEW_CHIPS = [
  { code: 'all', name: '全部' },
  { code: 'open', name: '待处理' },
  { code: 'completed', name: '已完成' }
]

export function normalizeHostingViewCode(activeView = 'all') {
  return HOSTING_VIEW_CHIPS.some((item) => item.code === activeView) ? activeView : 'all'
}

export const HOSTING_SCOPE_ITEMS = [
  '当前托管范围覆盖托管自用取车、托管自用还车和自有车现场核验。',
  '自有车托管申请仍由 PC 管理端审核，本页只处理审核后生成的托管现场任务。',
  '现场核验完成时必须采集 VIN、电子签字、合同归档和车辆入库结果。'
]

export const HOSTING_CHECKLIST_ITEMS = [
  {
    code: 'exterior',
    label: '外观证据',
    copy: '拍摄车头、车尾、两侧、里程和油电状态，确保图片清晰可追溯。',
    required: true
  },
  {
    code: 'certificate',
    label: '证件与身份',
    copy: '核对驾驶人、车辆授权材料及必要保险凭证。',
    required: true
  },
  {
    code: 'cabin_equipment',
    label: '车厢与设备',
    copy: '记录车厢状态、电池、水电和缺失配件，异常必须备注。',
    required: true
  },
  {
    code: 'vin',
    label: '正式 VIN',
    copy: '现场核对车架号并录入正式 VIN，提交后由后端资产化节点写入车辆台账。',
    required: true
  },
  {
    code: 'signature',
    label: '电子签字',
    copy: '采集车主或授权人签字凭证，作为合同确认和车辆入库附件。',
    required: true
  },
  {
    code: 'contract_archive',
    label: '合同归档',
    copy: '确认托管合同已归档并填写归档编号。',
    required: true
  },
  {
    code: 'vehicle_entry',
    label: '车辆入库',
    copy: '确认车辆已完成现场入库并记录库位。',
    required: true
  }
]

const HOSTING_ASSET_INTAKE_FIELDS = [
  ['vin', 'VIN'],
  ['licensePlate', '车牌号'],
  ['signerName', '签字人'],
  ['signatureImage', '电子签字凭证'],
  ['contractConfirmed', '合同确认'],
  ['contractArchiveNo', '合同归档号'],
  ['contractFileUrl', '合同归档文件'],
  ['vehicleEntryConfirmed', '车辆入库确认'],
  ['inventoryLocation', '入库库位']
]

function normalizeChecklistString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeVin(value) {
  return normalizeChecklistString(value).toUpperCase()
}

function normalizeBoolean(value) {
  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') {
      return true
    }
    if (normalized === 'false') {
      return false
    }
  }

  return false
}

function formatChineseList(items) {
  if (items.length <= 1) {
    return items[0] || ''
  }

  if (items.length === 2) {
    return `${items[0]} 和${items[1]}`
  }

  return `${items.slice(0, -1).join('、')} 和${items[items.length - 1]}`
}

function normalizeChecklistItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return null
  }

  const code = normalizeChecklistString(item.code)
  const label = normalizeChecklistString(item.label)
  if (!code || !label) {
    return null
  }

  const copy = normalizeChecklistString(item.copy)

  return {
    code,
    label,
    required: item.required === true,
    ...(copy ? { copy } : {})
  }
}

export function formatHostingTime(value) {
  if (!value) {
    return '--'
  }

  const normalized = typeof value === 'number'
    ? new Date(value).toISOString()
    : value instanceof Date
      ? value.toISOString()
      : String(value)

  return normalized.replace('T', ' ').replace('Z', '').slice(0, 16)
}

export function isHostingTask(task) {
  if (task?.taskType === 'hosting_verify') {
    return true
  }

  const remarks = typeof task?.remarks === 'string' ? task.remarks.trim() : ''
  return remarks.startsWith(HOSTING_SELF_USE_PREFIX) || remarks.startsWith(HOSTING_OWNER_CAR_PREFIX)
}

export function getHostingApplicationNo(task) {
  if (!isHostingTask(task)) {
    return ''
  }

  const applicationNo = typeof task?.applicationNo === 'string' ? task.applicationNo.trim() : ''
  if (task?.taskType === 'hosting_verify' && applicationNo) {
    return applicationNo
  }

  const remarks = typeof task?.remarks === 'string' ? task.remarks.trim() : ''
  if (remarks.startsWith(HOSTING_OWNER_CAR_PREFIX)) {
    return remarks.slice(HOSTING_OWNER_CAR_PREFIX.length).trim()
  }

  if (remarks.startsWith(HOSTING_SELF_USE_PREFIX)) {
    return remarks.slice(HOSTING_SELF_USE_PREFIX.length).trim()
  }

  return ''
}

export function filterHostingTasksByView(tasks, activeView = 'all') {
  const normalizedView = normalizeHostingViewCode(activeView)
  const hostingTasks = Array.isArray(tasks) ? tasks.filter(isHostingTask) : []

  if (normalizedView === 'open') {
    return hostingTasks.filter((task) => OPEN_TASK_STATUSES.includes(getTaskStatusCode(task)))
  }

  if (normalizedView === 'completed') {
    return hostingTasks.filter((task) => getTaskStatusCode(task) === 'completed')
  }

  return hostingTasks
}

export function createHostingSummary(tasks) {
  const hostingTasks = filterHostingTasksByView(tasks, 'all')

  return hostingTasks.reduce(
    (summary, task) => {
      const status = getTaskStatusCode(task)

      summary.total += 1

      if (OPEN_TASK_STATUSES.includes(status)) {
        summary.open += 1
      }

      if (status === 'in_progress') {
        summary.inProgress += 1
      }

      if (status === 'completed') {
        summary.completed += 1
      }

      return summary
    },
    {
      total: 0,
      open: 0,
      inProgress: 0,
      completed: 0
    }
  )
}

export function createHostingCards(summary) {
  return [
    {
      label: '托管任务',
      value: summary.total,
      tip: '当前现场人员可见的托管现场记录。'
    },
    {
      label: '待处理',
      value: summary.open,
      tip: '待接单、已接单和处理中记录仍需现场动作。'
    },
    {
      label: '已完成',
      value: summary.completed,
      tip: '已通过标准取还车或核验流程闭环。'
    }
  ]
}

export function createHostingEmptyStateText(activeView, activeViewName) {
  if (activeView === 'all') {
    return '当前暂无托管现场任务，托管自用或自有车核验任务生成后会显示在这里。'
  }

  return `当前没有${activeViewName}托管任务。`
}

export function getHostingTaskScopeLabel(task) {
  if (task?.taskType === 'hosting_verify') {
    return '自有车现场核验'
  }

  if (task?.taskType === 'pickup') {
    return '托管自用取车'
  }

  if (task?.taskType === 'return') {
    return '托管自用还车'
  }

  return '托管现场任务'
}

export function canCompleteHostingTask(task) {
  return task?.taskType === 'hosting_verify' && OPEN_TASK_STATUSES.includes(getTaskStatusCode(task))
}

export function createHostingAssetIntakeDraft(task, input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const defaultSignerName = normalizeChecklistString(task?.contactName)
  const defaultInventoryLocation = normalizeChecklistString(task?.storeName)
  const defaultLicensePlate = normalizeChecklistString(task?.licensePlate)

  return {
    vehicleType: normalizeVehicleType(source.vehicleType),
    vin: normalizeVin(source.vin),
    licensePlate: normalizeChecklistString(source.licensePlate) || defaultLicensePlate,
    signerName: normalizeChecklistString(source.signerName) || defaultSignerName,
    signatureImage: normalizeChecklistString(source.signatureImage),
    contractConfirmed: normalizeBoolean(source.contractConfirmed),
    contractArchiveNo: normalizeChecklistString(source.contractArchiveNo),
    contractFileUrl: normalizeChecklistString(source.contractFileUrl),
    vehicleEntryConfirmed: normalizeBoolean(source.vehicleEntryConfirmed),
    inventoryLocation: normalizeChecklistString(source.inventoryLocation) || defaultInventoryLocation,
    note: normalizeChecklistString(source.note)
  }
}

export function validateHostingAssetIntakeDraft(draft) {
  const source = draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {}
  const missingFields = HOSTING_ASSET_INTAKE_FIELDS
    .filter(([key]) => {
      if (key === 'contractConfirmed' || key === 'vehicleEntryConfirmed') {
        return source[key] !== true
      }

      return !normalizeChecklistString(source[key])
    })
    .map(([key]) => key)

  if (missingFields.length === 0) {
    return {
      valid: true,
      missingFields: [],
      message: ''
    }
  }

  const labels = missingFields.map((key) => HOSTING_ASSET_INTAKE_FIELDS.find(([fieldKey]) => fieldKey === key)?.[1] || key)

  return {
    valid: false,
    missingFields,
    message: `请补全 ${formatChineseList(labels)}后再完成核验`
  }
}

export function getHostingVerificationChecklist(task) {
  const backendChecklist = Array.isArray(task?.checklist)
    ? task.checklist.map((item) => normalizeChecklistItem(item)).filter(Boolean)
    : []

  if (backendChecklist.length > 0) {
    return backendChecklist
  }

  return task?.taskType === 'hosting_verify' ? HOSTING_CHECKLIST_ITEMS : []
}

export function buildHostingVerifyCompleteAction(task, intakeDraft, options = {}) {
  if (!canCompleteHostingTask(task)) {
    return null
  }

  const applicationNo = getHostingApplicationNo(task)
  const identity = applicationNo || task.taskNo || task.id
  const normalizedDraft = createHostingAssetIntakeDraft(task, intakeDraft)
  const validation = validateHostingAssetIntakeDraft(normalizedDraft)
  if (!validation.valid) {
    return null
  }

  const signedAt = typeof options.now === 'function'
    ? new Date(options.now()).toISOString()
    : new Date().toISOString()
  const summary = `自有车现场核验完成，VIN ${normalizedDraft.vin}，合同归档 ${normalizedDraft.contractArchiveNo}，车辆已入库`

  return {
    nextStatus: 'completed',
    note: `移动管理端已完成自有车现场核验：${identity}；VIN ${normalizedDraft.vin}；合同归档 ${normalizedDraft.contractArchiveNo}；车辆已入库`,
    title: '确认完成核验',
    content: `确认提交 VIN、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 ${task.taskNo || task.id}？`,
    completionResult: {
      resultType: 'normal',
      summary,
      ...(normalizedDraft.note ? { note: normalizedDraft.note } : {})
    },
    assetIntake: {
      ...(isVehicleType(normalizedDraft.vehicleType) ? { vehicleType: normalizedDraft.vehicleType } : {}),
      vin: normalizedDraft.vin,
      licensePlate: normalizedDraft.licensePlate,
      ...(normalizeChecklistString(task?.vehicleName) ? { vehicleName: normalizeChecklistString(task.vehicleName) } : {}),
      signatureAssetUrl: normalizedDraft.signatureImage,
      contractNo: normalizedDraft.contractArchiveNo,
      contractFileUrl: normalizedDraft.contractFileUrl,
      contractSignedAt: signedAt,
      photos: [normalizedDraft.signatureImage]
    },
    successMessage: '核验已完成'
  }
}
