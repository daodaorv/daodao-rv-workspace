import { getSessionAccountId, request, uploadPhoto } from './api.js'

export function createVehicleDescriptionUploads() {
  const sessions = new Map(), used = new Set()
  async function add(kind, document, actor) {
    if (!actor || getSessionAccountId() !== actor) return
    const purpose = kind === 'video' ? 'video' : 'detail'
    const file = await new Promise((resolve, reject) => uni.chooseMedia({ count: 1, mediaType: [kind], success: result => resolve(result.tempFiles[0]?.tempFilePath), fail: reject }))
    if (!file || getSessionAccountId() !== actor) return
    if (!sessions.has(purpose)) {
      const result = await request('/v1/media-upload-sessions', { method: 'POST', data: { domain: 'vehicles', purpose, visibility: 'public' } })
      sessions.set(purpose, result.sessionId)
    }
    if (getSessionAccountId() !== actor) return
    const sessionId = sessions.get(purpose)
    const asset = await uploadPhoto('/v1/media-upload-sessions/' + encodeURIComponent(sessionId) + '/assets', file)
    if (getSessionAccountId() !== actor) return
    document.nodes.push({ type: kind, assetId: asset.id })
    document.assets.push({ assetId: asset.id, url: asset.url, version: '', hash: '' })
    used.add(sessionId)
  }
  return { add, used }
}
