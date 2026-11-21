import { getTaskStatusCode } from './api-logic.mjs'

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
  '当前托管范围只覆盖自有车现场核验；普通租赁取还车属于租赁履约任务。',
  '自有车托管申请仍由 PC 管理端审核，本页只处理审核后生成的托管现场任务。',
  '现场核验完成时必须核对已选车辆、电子签字、合同归档和车辆入库结果。'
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
    code: 'vehicle_signature',
    label: '车辆与签字',
    copy: '按任务已选车辆核对车牌、门店和托管业务形态，再采集签字凭证。',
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
  ['vehicleId', '已选车辆'],
  ['licensePlate', '车牌号'],
  ['signerName', '签字人'],
  ['signatureAssetId', '电子签字凭证资产编号'],
  ['contractConfirmed', '合同确认'],
  ['contractArchiveNo', '合同归档号'],
  ['contractFileAssetId', '合同归档文件资产编号'],
  ['vehicleEntryConfirmed', '车辆入库确认'],
  ['inventoryLocation', '入库库位']
]

function normalizeChecklistString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeHostingVehicleCandidates(payload) {
  const vehicles = Array.isArray(payload?.vehicles) ? payload.vehicles : []
  return vehicles
    .filter((vehicle) => normalizeChecklistString(vehicle?.id) && normalizeChecklistString(vehicle?.licensePlate))
    .map((vehicle) => {
      const id = normalizeChecklistString(vehicle.id)
      const name = normalizeChecklistString(vehicle.name)
      const licensePlate = normalizeChecklistString(vehicle.licensePlate)
      const storeName = normalizeChecklistString(vehicle.storeName)
      const status = normalizeChecklistString(vehicle.status)
      return {
        id,
        name,
        licensePlate,
        storeName,
        status,
        label: [licensePlate, name, storeName].filter(Boolean).join(' · ')
      }
    })
}

export function selectHostingVehicleCandidate(draft, candidates, index) {
  const candidate = Array.isArray(candidates) && Number.isInteger(index) ? candidates[index] : null
  if (!normalizeChecklistString(candidate?.id) || !normalizeChecklistString(candidate?.licensePlate)) {
    return null
  }
  return {
    ...(draft && typeof draft === 'object' ? draft : {}),
    vehicleId: candidate.id,
    licensePlate: candidate.licensePlate
  }
}

function normalizeAssetIdList(value) {
  const values = Array.isArray(value) ? value : [value]
  return [...new Set(values
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean))]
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
  return remarks.startsWith(HOSTING_OWNER_CAR_PREFIX)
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
    return '当前暂无托管现场任务，自有车核验任务生成后会显示在这里。'
  }

  return `当前没有${activeViewName}托管任务。`
}

export function getHostingTaskScopeLabel(task) {
  if (task?.taskType === 'hosting_verify') {
    return '自有车现场核验'
  }

  if (task?.taskType === 'pickup') {
    return '托管取车现场任务'
  }

  if (task?.taskType === 'return') {
    return '托管还车现场任务'
  }

  return '托管现场任务'
}

export function canCompleteHostingTask(task) {
  return task?.taskType === 'hosting_verify' && OPEN_TASK_STATUSES.includes(getTaskStatusCode(task))
}

export function createHostingAssetIntakeDraft(task, input = {}) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? /** @type {Record<string, unknown>} */ (input) : {}
  const defaultSignerName = normalizeChecklistString(task?.contactName)
  const defaultInventoryLocation = normalizeChecklistString(task?.storeName)
  const defaultLicensePlate = normalizeChecklistString(task?.licensePlate)

  return {
    vehicleId: normalizeChecklistString(source.vehicleId) || normalizeChecklistString(task?.vehicleId),
    licensePlate: normalizeChecklistString(source.licensePlate) || defaultLicensePlate,
    signerName: normalizeChecklistString(source.signerName) || defaultSignerName,
    signatureAssetId: normalizeChecklistString(source.signatureAssetId),
    contractConfirmed: normalizeBoolean(source.contractConfirmed),
    contractArchiveNo: normalizeChecklistString(source.contractArchiveNo),
    contractFileAssetId: normalizeChecklistString(source.contractFileAssetId),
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
  const summary = `自有车现场核验完成，车辆 ${normalizedDraft.vehicleId}，合同归档 ${normalizedDraft.contractArchiveNo}，车辆已入库`
  const completionAssetIds = normalizeAssetIdList([
    normalizedDraft.signatureAssetId,
    normalizedDraft.contractFileAssetId
  ])

  return {
    nextStatus: 'completed',
    note: `移动管理端已完成自有车现场核验：${identity}；车辆 ${normalizedDraft.vehicleId}；合同归档 ${normalizedDraft.contractArchiveNo}；车辆已入库`,
    title: '确认完成核验',
    content: `确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 ${task.taskNo || task.id}？`,
    completionResult: {
      resultType: 'normal',
      summary,
      assetIds: completionAssetIds,
      ...(normalizedDraft.note ? { note: normalizedDraft.note } : {})
    },
    assetIntake: {
      vehicleId: normalizedDraft.vehicleId,
      licensePlate: normalizedDraft.licensePlate,
      signatureAssetId: normalizedDraft.signatureAssetId,
      contractNo: normalizedDraft.contractArchiveNo,
      contractFileAssetId: normalizedDraft.contractFileAssetId,
      contractSignedAt: signedAt,
    },
    successMessage: '核验已完成'
  }
}
