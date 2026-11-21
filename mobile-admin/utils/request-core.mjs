const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3001/api'

export function normalizeApiBaseUrl(value) {
  const rawValue = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_API_BASE_URL
  return rawValue.replace(/\/+$/, '')
}

export function createRequest({ apiBaseUrl, getAccessToken, requestImpl }) {
  if (typeof requestImpl !== 'function') {
    throw new TypeError('requestImpl must be a function')
  }

  const normalizedBaseUrl = normalizeApiBaseUrl(apiBaseUrl)
  const resolveAccessToken = typeof getAccessToken === 'function' ? getAccessToken : () => ''

  /** @param {string} url @param {{method?: string, data?: unknown, header?: Record<string, string>}} [options] */
  return function request(url, { method = 'GET', data, header = {} } = {}) {
    return new Promise((resolve, reject) => {
      const rawToken = resolveAccessToken()
      const token = typeof rawToken === 'string' ? rawToken.trim() : ''
      const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...header
      }

      if (typeof data !== 'undefined') {
        headers['Content-Type'] = 'application/json'
      }

      requestImpl({
        url: `${normalizedBaseUrl}${url}`,
        method,
        data,
        header: headers,
        success: (response) => {
          const payload = response?.data || {}

          if ((response?.statusCode ?? 0) >= 400 || payload.code !== 0) {
            const error = Object.assign(new Error(payload.message || `request failed: ${response?.statusCode ?? 0}`), {
              statusCode: response?.statusCode, code: payload.code
            })
            reject(error)
            return
          }

          resolve(payload.data)
        },
        fail: (error) => {
          reject(error)
        }
      })
    })
  }
}
