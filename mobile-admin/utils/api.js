import { captureLoginReturn, openAfterLogin } from './login-return.mjs'

const sessionKey = 'mobile-admin-session-v2'
let loginReturn = null
let sessionVersion = 0
let renewal
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '')

export function getAccessToken() {
  return uni.getStorageSync(sessionKey)?.token || ''
}

export function getSessionAccountId() {
  return uni.getStorageSync(sessionKey)?.accountId || ''
}

export function replyRating(id, replyContent) {
  return request(`/ops/v1/ratings/${encodeURIComponent(id)}/reply`, {
    method: 'PATCH',
    data: { replyContent }
  })
}

export function clearSession() {
  loginReturn = null
  sessionVersion++
  uni.removeStorageSync(sessionKey)
}

export function requireSession() {
  if (uni.getStorageSync(sessionKey)?.token) return true
  uni.reLaunch({ url: '/pages/login/index' })
  return false
}

function send(path, { method = 'GET', data, idempotencyKey, showPermissionAndNotFoundMessages = false } = {}, token) {
  if (!API_BASE_URL) return Promise.reject(new Error('请配置管理端接口地址'))
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}${path}`, method, data: method === 'POST' && data === undefined ? {} : data,
      header: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300 && response.data?.data !== undefined) {
          resolve(response.data.data)
          return
        }
        const message = response.data?.message
        const showBusinessMessage = path.startsWith('/ops/v1/sales-orders') || [400, 409, 422].includes(response.statusCode)
          || (showPermissionAndNotFoundMessages && [403, 404].includes(response.statusCode))
        const businessMessage = showBusinessMessage && typeof message === 'string' && /[\u3400-\u9fff]/.test(message) ? message : null
        const permissionMessage = message === '当前账号未绑定门店' ? '当前账号未绑定门店，请联系管理员' : '当前账号没有操作权限'
        const error = new Error(businessMessage || (response.statusCode === 403 ? permissionMessage : '请求失败，请核对资料或稍后重试'))
        error.statusCode = response.statusCode
        reject(error)
      },
      fail: () => reject(new Error('连接失败，请重试')),
    })
  })
}

function renewSession(version, refreshToken) {
  if (renewal?.version === version) return renewal.promise
  const promise = (async () => {
    const session = await send('/v1/auth/refresh-token', { method: 'POST', data: { refreshToken } })
    if (version !== sessionVersion) throw new Error('登录会话已切换')
    if (!session?.token || !session?.refreshToken) throw new Error('无法续期，请重新登录')
    uni.setStorageSync(sessionKey, { ...uni.getStorageSync(sessionKey), token: session.token, refreshToken: session.refreshToken })
    return session.token
  })().finally(() => {
    if (renewal?.promise === promise) renewal = undefined
  })
  renewal = { version, promise }
  return promise
}

async function withSession(operation) {
  const version = sessionVersion
  const token = getAccessToken()
  async function run(currentToken) {
    if (version !== sessionVersion) throw new Error('登录会话已切换')
    const result = await operation(currentToken)
    if (version !== sessionVersion) throw new Error('登录会话已切换')
    return result
  }
  try {
    return await run(token)
  } catch (error) {
    if (error.statusCode !== 401 || version !== sessionVersion) throw error
  }

  const current = uni.getStorageSync(sessionKey)
  try {
    if (current?.token && current.token !== token) return await run(current.token)
    if (current?.refreshToken) return await run(await renewSession(version, current.refreshToken))
  } catch (error) {
    if (error.statusCode !== 401 || version !== sessionVersion) throw error
  }
  if (version === sessionVersion) {
    const pages = getCurrentPages()
    const atLogin = pages[pages.length - 1]?.route === 'pages/login/index'
    if (!atLogin) loginReturn = captureLoginReturn(pages, current?.accountId)
    sessionVersion++
    uni.removeStorageSync(sessionKey)
    if (!atLogin) requireSession()
  }
  const error = new Error('登录已失效，请重新登录')
  error.statusCode = 401
  throw error
}

export async function request(path, { authenticated = true, ...options } = {}) {
  if (!authenticated) return send(path, options)
  const version = sessionVersion
  const result = await withSession(token => send(path, options, token))
  if (path === '/v1/users/profile' && result.id && version === sessionVersion) {
    const current = uni.getStorageSync(sessionKey)
    if (current?.token && !current.accountId) uni.setStorageSync(sessionKey, { ...current, accountId: result.id })
  }
  return result
}

function transferPhoto(method, path, options, failureMessage) {
  if (!API_BASE_URL) return Promise.reject(new Error('请配置管理端接口地址'))
  return withSession(token => new Promise((resolve, reject) => {
    uni[method]({
      ...options,
      url: `${API_BASE_URL}${path}`,
      header: { Authorization: `Bearer ${token}` },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response)
          return
        }
        let message = failureMessage
        if (path.startsWith('/ops/v1/sales-orders/')) {
          try {
            const payload = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
            if (typeof payload?.message === 'string' && /[\u3400-\u9fff]/.test(payload.message)) message = payload.message
          } catch { /* 非结构化响应沿用上传失败提示 */ }
        }
        const error = new Error(message)
        error.statusCode = response.statusCode
        reject(error)
      },
      fail: () => reject(new Error(failureMessage)),
    })
  }))
}

export async function uploadPhoto(path, filePath, failureMessage = '照片上传失败，请重试', formData = {}) {
  const response = await transferPhoto('uploadFile', path, { filePath, name: 'file', formData }, failureMessage)
  try {
    const asset = JSON.parse(response.data)?.data
    if (asset?.id) return asset
    if (asset?.assetId) return { ...asset, id: asset.assetId }
  } catch {
    throw new Error(failureMessage)
  }
  throw new Error(failureMessage)
}

export async function importBrandModels(file) {
  const path = '/ops/v1/brand-models/import-csv?filename=' + encodeURIComponent(file.name)
  const response = await transferPhoto('uploadFile', path, { filePath: file.path, name: 'file' }, '表格导入失败，请检查文件格式和必填列')
  const result = JSON.parse(response.data)?.data
  if (!result || !Array.isArray(result.errors)) throw new Error('无法读取导入结果，请先查询品牌库再决定是否重试')
  return result
}

export async function downloadPhoto(path, failureMessage = '照片加载失败，请重试') {
  const response = await transferPhoto('downloadFile', path, {}, failureMessage)
  if (!response.tempFilePath) throw new Error(failureMessage)
  return response.tempFilePath
}

export async function downloadOperationMedia(assetId) {
  const response = await transferPhoto('downloadFile', '/v1/media-assets/' + encodeURIComponent(assetId) + '/content', {}, '附件加载失败，请检查查看权限')
  if (!response.tempFilePath) throw new Error('附件下载失败')
  const isImage = await new Promise(resolve => uni.getImageInfo({ src: response.tempFilePath, success: () => resolve(true), fail: () => resolve(false) }))
  if (isImage) return { path: response.tempFilePath, type: 'image' }
  const isVideo = await new Promise(resolve => wx.getVideoInfo({ src: response.tempFilePath, success: () => resolve(true), fail: () => resolve(false) }))
  if (isVideo) return { path: response.tempFilePath, type: 'video' }
  throw new Error('无法预览此附件')
}

export async function login(phone, password) {
  const result = await request('/v1/auth/login', { method: 'POST', authenticated: false, data: { phone, password } })
  if (!result?.token) throw new Error('登录失败，请检查账号和密码')
  const profile = await send('/v1/users/profile', {}, result.token)
  if (profile?.userType !== 'staff') {
    throw new Error('请使用已授权的员工账号')
  }
  sessionVersion++
  uni.setStorageSync(sessionKey, { token: result.token, refreshToken: result.refreshToken || '', accountId: profile.id })
  const target = loginReturn
  loginReturn = null
  await openAfterLogin(target, profile.id)
}

const cooperationApplicationsPath = '/v1/cooperation/partner-applications'

export function requestPartnerHandoff(path, token, options = {}) {
  if (!token && path !== '/login') return Promise.reject(new Error('请先登录合作商账号'))
  return send('/v1/handoff-services/partner' + path, { ...options, showPermissionAndNotFoundMessages: true }, token)
}

export async function loginCooperationPartner(phone, password) {
  const result = await send('/v1/cooperation/partner-portal/login', { method: 'POST', data: { phone, password }, showPermissionAndNotFoundMessages: true })
  if (!result?.accessToken) throw new Error('登录失败，请检查账号和密码')
  const options = await requestCooperationApplicationOptions(result.accessToken)
  return { token: result.accessToken, options }
}

export function requestCooperationApplications(token, options) {
  if (!token) return Promise.reject(new Error('请先登录合作商账号'))
  return send(cooperationApplicationsPath, { ...options, showPermissionAndNotFoundMessages: true }, token)
}

export function requestCooperationApplicationOptions(token, data) {
  if (!token) return Promise.reject(new Error('请先登录合作商账号'))
  return send(cooperationApplicationsPath + '/options', { data, showPermissionAndNotFoundMessages: true }, token)
}

export function requestCooperationApplication(token, id) {
  if (!token) return Promise.reject(new Error('请先登录合作商账号'))
  return send(cooperationApplicationsPath + '/' + encodeURIComponent(id), { showPermissionAndNotFoundMessages: true }, token)
}

export function setAdminCommunityFeatured(postId,isFeatured) {
  return request('/ops/v1/community/posts/'+encodeURIComponent(postId)+'/featured',{method:'PATCH',data:{isFeatured}})
}
export async function previewCommunityImages(images) {
  const token=getAccessToken()
  if(!token) return []
  const paths=images.filter(path=>/^\/v1\/community\/images\/[\w-]+\/\d+\/[\w-]+$/.test(path))
  return (await Promise.all(paths.map(path=>new Promise(resolve=>uni.downloadFile({
    url:API_BASE_URL+path,header:{Authorization:'Bearer '+token},
    success:r=>resolve(r.statusCode===200 && token===getAccessToken()?r.tempFilePath:''),fail:()=>resolve('')
  }))))).filter(Boolean)
}
