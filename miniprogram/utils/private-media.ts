import { API_BASE_URL } from '@/config/api'

export function privateAssetContentUrl(assetId: string) {
  return `${API_BASE_URL}/v1/media-assets/${encodeURIComponent(assetId)}/content`
}

export function downloadPrivateAsset(assetId: string): Promise<string> {
  const normalized = assetId.trim()
  if (!normalized) return Promise.reject(new Error('媒体资产编号为空'))
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url: privateAssetContentUrl(normalized),
      header: { Authorization: `Bearer ${uni.getStorageSync('token')}` },
      success: (result) => {
        if (result.statusCode === 200 && result.tempFilePath) resolve(result.tempFilePath)
        else reject(new Error('私有媒体读取失败'))
      },
      fail: reject
    })
  })
}
