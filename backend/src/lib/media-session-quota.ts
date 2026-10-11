import type { MediaDomain, MediaPurpose } from './media-contract.js'

/**
 * Media upload-session limits are shared by the upload endpoint and the
 * business-save promotion path. Keep the policy in one place so a session
 * cannot pass upload-time validation and then fail during save (or vice
 * versa).
 */
export const DEFAULT_MEDIA_SESSION_MAX_ASSETS = 9
export const VEHICLE_DETAIL_MEDIA_SESSION_MAX_ASSETS = 50
export const MEDIA_SESSION_TOTAL_BYTES = 100 * 1024 * 1024

export type MediaSessionQuota = {
  maxAssets: number
  maxBytes: number
  assetCountMessage: string
  totalBytesMessage: string
}

export function getMediaSessionQuota(input: { domain: string | MediaDomain; purpose: string | MediaPurpose }): MediaSessionQuota {
  const isVehicleDetail = (input.domain === 'vehicles' || input.domain === 'vehicle-models') && input.purpose === 'detail'
  return {
    maxAssets: isVehicleDetail ? VEHICLE_DETAIL_MEDIA_SESSION_MAX_ASSETS : DEFAULT_MEDIA_SESSION_MAX_ASSETS,
    maxBytes: MEDIA_SESSION_TOTAL_BYTES,
    assetCountMessage: isVehicleDetail ? '车辆详情图片每个上传会话最多 50 张' : '媒体资产数量超过会话额度',
    totalBytesMessage: '媒体资产总大小超过会话额度'
  }
}

export function getMediaSessionAssetCountError(count: number, quota: MediaSessionQuota): string | null {
  return count > quota.maxAssets ? quota.assetCountMessage : null
}

export function getMediaSessionBytesError(totalBytes: number, quota: MediaSessionQuota): string | null {
  return totalBytes > quota.maxBytes ? quota.totalBytesMessage : null
}
