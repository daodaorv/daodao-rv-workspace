function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function mediaType(value) {
  const declaredType = typeof value === 'string' ? value : value?.type
  if (declaredType === 'video' || asTrimmedString(value?.mimeType).startsWith('video/')) return 'video'
  return 'image'
}

export function normalizeStaticParkingMedia(value, options = {}) {
  const assetId = asTrimmedString(value?.assetId)
  const localPath = asTrimmedString(options.localPath || value?.localPath)
  if (!assetId && !localPath) return null

  return {
    assetId,
    type: mediaType(value),
    localPath,
    previewUrl: localPath,
    pending: !assetId
  }
}

export function createPendingStaticParkingMedia(localPath, type = 'image') {
  return normalizeStaticParkingMedia({ type }, { localPath })
}

async function hydrateMediaList(items, readPrivateMedia) {
  const normalized = (Array.isArray(items) ? items : [])
    .map((item) => normalizeStaticParkingMedia(item))
    .filter(Boolean)

  return Promise.all(
    normalized.map(async (item) => {
      if (!item.assetId) return item
      try {
        const previewUrl = await readPrivateMedia(item)
        return { ...item, previewUrl: asTrimmedString(previewUrl), pending: false }
      } catch (error) {
        return {
          ...item,
          previewUrl: '',
          pending: false,
          previewError: error instanceof Error ? error.message : '私有媒体读取失败'
        }
      }
    })
  )
}

export async function hydrateStaticParkingRecords(records, readPrivateMedia) {
  if (typeof readPrivateMedia !== 'function') throw new TypeError('readPrivateMedia must be a function')
  return Promise.all(
    (Array.isArray(records) ? records : []).map(async (record) => {
      const updates = await Promise.all(
        (Array.isArray(record?.updates) ? record.updates : []).map(async (update) => ({
          ...update,
          media: await hydrateMediaList(update?.media, readPrivateMedia)
        }))
      )
      return {
        ...record,
        media: await hydrateMediaList(record?.media, readPrivateMedia),
        updates
      }
    })
  )
}

export function staticParkingMediaAssetIds(items) {
  return (Array.isArray(items) ? items : []).map((item) => asTrimmedString(item?.assetId)).filter(Boolean)
}

function responseMessage(response) {
  const payload = response?.data
  if (payload && typeof payload === 'object') return asTrimmedString(payload.message)
  if (typeof payload === 'string') {
    try {
      return asTrimmedString(JSON.parse(payload)?.message)
    } catch {
      return ''
    }
  }
  return ''
}

export function requestPrivateMediaPreview({ url, token, requestImpl, createObjectUrl }) {
  if (typeof requestImpl !== 'function')
    return Promise.reject(new TypeError('requestImpl must be a function'))
  const accessToken = asTrimmedString(token)
  if (!accessToken) {
    const error = new Error('登录状态已失效，请重新登录')
    error.statusCode = 401
    return Promise.reject(error)
  }

  return new Promise((resolve, reject) => {
    requestImpl({
      url,
      method: 'GET',
      responseType: 'arraybuffer',
      header: { Authorization: `Bearer ${accessToken}` },
      success: (response) => {
        const statusCode = Number(response?.statusCode || 0)
        if (statusCode < 200 || statusCode >= 300) {
          const error = new Error(
            responseMessage(response) || `私有媒体读取失败（${statusCode || '未知状态'}）`
          )
          error.statusCode = statusCode
          reject(error)
          return
        }

        if (typeof createObjectUrl !== 'function') {
          resolve(response?.data)
          return
        }

        const headers = response?.header || {}
        const mimeType = headers['content-type'] || headers['Content-Type'] || 'application/octet-stream'
        Promise.resolve(createObjectUrl(response?.data, mimeType)).then(resolve, reject)
      },
      fail: reject
    })
  })
}
