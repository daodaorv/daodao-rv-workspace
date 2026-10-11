import { normalizeApiBaseUrl } from './request-core.mjs'

const OFFLINE_DRAFT_STORAGE_PREFIX = 'mobileAdminOnsiteCompletionDraft:'

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeTaskId(task) {
  const taskId = normalizeString(task?.id)
  if (!taskId) {
    throw new Error('任务编号缺失')
  }
  return taskId
}

function normalizeStringList(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeString).filter(Boolean)
  }

  return normalizeString(value)
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function appendDelimitedValue(currentValue, nextValue) {
  const values = [...new Set([...normalizeStringList(currentValue), normalizeString(nextValue)].filter(Boolean))]
  return values.join(', ')
}

function callUniMethod(uniApi, method, options, fallbackMessage) {
  return new Promise((resolve, reject) => {
    const fn = uniApi?.[method]
    if (typeof fn !== 'function') {
      reject(new Error(fallbackMessage))
      return
    }

    fn.call(uniApi, {
      ...options,
      success: resolve,
      fail: (error) => {
        reject(new Error(normalizeString(error?.errMsg) || fallbackMessage))
      }
    })
  })
}

function extractSelectedFilePath(result) {
  if (Array.isArray(result?.tempFilePaths)) {
    const filePath = result.tempFilePaths.map(normalizeString).find(Boolean)
    if (filePath) {
      return filePath
    }
  }

  if (Array.isArray(result?.tempFiles)) {
    for (const item of result.tempFiles) {
      const filePath = normalizeString(item?.path || item?.tempFilePath || item?.url)
      if (filePath) {
        return filePath
      }
    }
  }

  return ''
}

function parseUploadResponse(response) {
  const statusCode = response?.statusCode ?? 0
  const rawPayload = response?.data
  const payload = typeof rawPayload === 'string' && rawPayload.trim()
    ? JSON.parse(rawPayload)
    : rawPayload || {}

  if (statusCode >= 400 || payload.code !== 0) {
    throw new Error(payload.message || `证据上传失败：${statusCode}`)
  }

  const assetId = normalizeString(payload.data?.assetId || payload.data?.id)
  if (!assetId) {
    throw new Error('证据上传结果缺少媒体资产编号')
  }

  return assetId
}

function buildDraftStorageKey(task) {
  return `${OFFLINE_DRAFT_STORAGE_PREFIX}${encodeURIComponent(normalizeTaskId(task))}`
}

function buildPhotoWatermarkText(task, nowValue) {
  const parts = ['叨叨房车现场验车']
  const taskNo = normalizeString(task?.taskNo)
  const storeName = normalizeString(task?.storeName)

  if (taskNo) {
    parts.push(`任务 ${taskNo}`)
  }
  if (storeName) {
    parts.push(`门店 ${storeName}`)
  }
  parts.push(`时间 ${nowValue}`)

  return parts.join(' / ')
}

function normalizeScanCodeResult(result) {
  return normalizeString(result?.result || result?.scanResult || result?.code)
}

function normalizeLocationAddress(result) {
  return normalizeString(result?.address || result?.name || result?.poiName || result?.street)
}

function normalizeLocationNumber(value) {
  const normalized = Number(value)
  return Number.isFinite(normalized) ? String(normalized) : ''
}

export function buildOpsTaskEvidenceUploadPath(taskId) {
  const normalizedTaskId = normalizeString(taskId)
  if (!normalizedTaskId) {
    throw new Error('任务编号缺失')
  }

  return `/ops/v1/tasks/${encodeURIComponent(normalizedTaskId)}/evidence/upload`
}

export function createOnsiteTooling({
  uniApi,
  apiBaseUrl,
  getAccessToken,
  now = () => new Date().toISOString()
} = {}) {
  const normalizedBaseUrl = normalizeApiBaseUrl(apiBaseUrl)
  const resolveAccessToken = typeof getAccessToken === 'function' ? getAccessToken : () => ''

  async function uploadEvidenceFile(task, filePath) {
    const token = normalizeString(resolveAccessToken())
    if (!token) {
      throw new Error('登录已过期，请重新登录')
    }

    const response = await callUniMethod(
      uniApi,
      'uploadFile',
      {
        url: `${normalizedBaseUrl}${buildOpsTaskEvidenceUploadPath(normalizeTaskId(task))}`,
        filePath,
        name: 'file',
        header: {
          Authorization: `Bearer ${token}`
        }
      },
      '证据上传不可用'
    )

    return parseUploadResponse(response)
  }

  async function captureEvidencePhoto(task, draft = {}) {
    const selected = await callUniMethod(
      uniApi,
      'chooseImage',
      {
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['camera', 'album']
      },
      '拍照不可用'
    )
    const filePath = extractSelectedFilePath(selected)
    if (!filePath) {
      throw new Error('未选择有效照片')
    }

    const uploadedAssetId = await uploadEvidenceFile(task, filePath)
    const nowValue = now()

    return {
      ...draft,
      assetIds: appendDelimitedValue(draft.assetIds, uploadedAssetId),
      photoWatermarkText: buildPhotoWatermarkText(task, nowValue)
    }
  }

  async function scanVehicleCode(task, draft = {}) {
    normalizeTaskId(task)
    const result = await callUniMethod(
      uniApi,
      'scanCode',
      {},
      '扫码不可用'
    )
    const scanCode = normalizeScanCodeResult(result)
    if (!scanCode) {
      throw new Error('扫码结果为空')
    }

    return {
      ...draft,
      scanCode,
      scanSource: 'vehicle_vin'
    }
  }

  async function collectCurrentLocation(task, draft = {}) {
    normalizeTaskId(task)
    const result = await callUniMethod(
      uniApi,
      'getLocation',
      {
        type: 'gcj02',
        geocode: true
      },
      '定位不可用'
    )
    const latitude = normalizeLocationNumber(result?.latitude)
    const longitude = normalizeLocationNumber(result?.longitude)
    const locationAddress = normalizeLocationAddress(result)

    if (!latitude && !longitude && !locationAddress) {
      throw new Error('定位结果为空')
    }

    return {
      ...draft,
      ...(latitude ? { latitude } : {}),
      ...(longitude ? { longitude } : {}),
      ...(locationAddress ? { locationAddress } : {})
    }
  }

  async function saveOfflineDraft(task, draft = {}) {
    const taskId = normalizeTaskId(task)
    const nextDraft = {
      ...draft,
      offlineDraftId: taskId,
      offlineSavedAt: now()
    }
    uniApi?.setStorageSync?.(buildDraftStorageKey(task), nextDraft)
    return nextDraft
  }

  async function loadOfflineDraft(task) {
    const stored = uniApi?.getStorageSync?.(buildDraftStorageKey(task))
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  }

  async function clearOfflineDraft(task) {
    uniApi?.removeStorageSync?.(buildDraftStorageKey(task))
    return {}
  }

  return {
    captureEvidencePhoto,
    scanVehicleCode,
    collectCurrentLocation,
    saveOfflineDraft,
    loadOfflineDraft,
    clearOfflineDraft
  }
}
