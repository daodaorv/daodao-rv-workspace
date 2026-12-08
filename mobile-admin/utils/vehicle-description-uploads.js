import { appendRichMedia } from './media-source.js'
import { getSessionAccountId, request, uploadPhoto } from './api.js'

export function createVehicleDescriptionUploads() {
  const sessions = new Map(), used = new Set()
  async function add(kind, document, actor, picker, folderName, position) {
    if (!actor || getSessionAccountId() !== actor) return
    const purpose = kind === 'video' ? 'video' : 'detail'
    const source = await picker.choose(kind, folderName)
    if (!source || getSessionAccountId() !== actor) return
    if (source.asset) { appendRichMedia(document, kind, source.asset, position); return }
    if (!sessions.has(purpose)) {
      const result = await request('/v1/media-upload-sessions', { method: 'POST', data: { domain: 'vehicles', purpose, visibility: 'public' } })
      sessions.set(purpose, result.sessionId)
    }
    if (getSessionAccountId() !== actor) return
    const sessionId = sessions.get(purpose)
    const asset = await uploadPhoto('/v1/media-upload-sessions/' + encodeURIComponent(sessionId) + '/assets', source.file)
    if (getSessionAccountId() !== actor) return
    appendRichMedia(document, kind, asset, position)
    used.add(sessionId)
  }
  return { add, used }
}
