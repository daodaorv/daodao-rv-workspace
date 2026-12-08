import { request, uploadPhoto } from './api.js'

// Keep business authorization, binding and response handling on the original business route.
export function saveMediaSource(path, source, failureMessage) {
  if (source.asset) return request(path, { method: 'POST', data: { assetId: source.asset.id } })
  return uploadPhoto(path, source.file, failureMessage)
}

export function appendRichMedia(document, kind, asset, position = document.nodes.length) {
  if (!document.assets.some(entry => entry.assetId === asset.id)) {
    document.assets.push({ assetId: asset.id, url: asset.url, version: '', hash: '' })
  }
  document.nodes.splice(position, 0, { type: kind, assetId: asset.id })
}

export async function uploadDraftMedia(sessions, domain, purpose, file, stillEditing) {
  if (!sessions[purpose]) {
    const created = await request('/v1/media-upload-sessions', { method: 'POST', data: { domain, purpose, visibility: 'public' } })
    if (!stillEditing()) return null
    sessions[purpose] = created.sessionId
  }
  const asset = await uploadPhoto('/v1/media-upload-sessions/' + encodeURIComponent(sessions[purpose]) + '/assets', file)
  return stillEditing() ? asset : null
}
