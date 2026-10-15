<template>
  <view class="page">
    <text class="heading">整备与维修工单</text>
    <button :disabled="busy" @tap="load">刷新</button>
    <text v-if="error" class="error">{{ error }}</text>
    <text v-if="!items.length && !busy">暂无可执行工单</text>
    <view v-for="item in items" :key="item.id" class="card">
      <text class="line">{{ item.workOrderNo }} · {{ labels[item.serviceCode || item.serviceType] || item.serviceCode || item.serviceType }}</text>
      <text class="line">来源：{{ item.sourceType || '人工任务' }} {{ item.sourceNo || '' }}</text>
      <text class="line">状态：{{ statuses[item.status] || item.status }}；执行费：¥{{ (item.executorAmountCents / 100).toFixed(2) }}</text>
      <text v-if="item.requirementSnapshot?.packageSnapshot" class="line">整备套餐：{{ item.requirementSnapshot.packageSnapshot.name }}（固定价 ¥{{ (item.requirementSnapshot.packageSnapshot.fixedAmountCents / 100).toFixed(2) }}）</text>
      <text v-if="item.requirementSnapshot?.packageSnapshot" class="line">服务内容：{{ item.requirementSnapshot.packageSnapshot.items.map(entry => entry.name).join('、') }}</text>
      <text class="line">{{ item.requirementSnapshot?.copy || '请按工单要求完成服务并上传证据' }}</text>
      <view v-if="photos[item.id]?.length" class="photos">
        <image v-for="previewUrl in photos[item.id]" :key="previewUrl" :src="previewUrl" mode="aspectFill" class="photo" />
      </view>
      <button v-if="item.status === 'published'" :disabled="busy" @tap="accept(item.id)">接单</button>
      <button v-if="item.status === 'returned_for_rework'" :disabled="busy" @tap="reworkAccept(item.id)">重新接单整改</button>
      <template v-if="item.status === 'accepted' && item.assigneeId === accountId">
        <button :disabled="busy" @tap="capture(item)">拍照上传</button>
        <button :disabled="busy || !evidenceAssetIds[item.id]?.length" @tap="complete(item)">提交完成</button>
      </template>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { get, post, API_BASE_URL } from '../../utils/request'
import { getAccessToken, getSession } from '../../utils/session'

type WorkOrder = {
  id: string
  workOrderNo: string
  serviceType: string
  serviceCode?: string | null
  sourceType?: string | null
  sourceNo?: string | null
  status: string
  assigneeId?: string | null
  executorAmountCents: number
  requirementSnapshot?: {
    copy?: string
    packageSnapshot?: {
      name: string
      fixedAmountCents: number
      items: Array<{ code: string; name: string; required?: boolean }>
    }
  }
  evidence?: unknown
}

const items = ref<WorkOrder[]>([])
const evidenceAssetIds = ref<Record<string, string[]>>({})
const photos = ref<Record<string, string[]>>({})
const busy = ref(false)
const error = ref('')
const accountId = ref('')

const labels: Record<string, string> = { cleaning: '整备清洁', repair: '维修处理', maintenance: '维修保养', inspection: '巡检' }
const statuses: Record<string, string> = { pending_source: '待生成执行', published: '待接单', accepted: '已接单', pending_acceptance: '待验收', returned_for_rework: '退回整改', completed: '已完成' }

const message = (value: unknown, fallback: string) => value instanceof Error ? value.message : fallback

function normalizeAssetId(value: unknown): string {
  if (typeof value !== 'string') return ''
  const normalized = value.trim()
  if (!normalized || /^(?:https?:|blob:|wxfile:|file:|data:)/iu.test(normalized) || /[\\/]/u.test(normalized)) return ''
  return normalized
}

function normalizeAssetIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(normalizeAssetId).filter(Boolean))]
}

function evidenceIds(item: WorkOrder): string[] {
  return normalizeAssetIds(item.evidence)
}

function downloadPreview(assetId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url: `${API_BASE_URL}/v1/media-assets/${encodeURIComponent(assetId)}/content`,
      header: { Authorization: `Bearer ${getAccessToken()}` },
      success: response => {
        if (response.statusCode !== 200 || !response.tempFilePath) {
          reject(new Error('证据预览读取失败'))
          return
        }
        resolve(response.tempFilePath)
      },
      fail: reject
    })
  })
}

async function hydrateEvidence(item: WorkOrder) {
  const ids = evidenceIds(item)
  evidenceAssetIds.value[item.id] = ids
  const previews = await Promise.all(ids.map(async assetId => {
    try {
      return await downloadPreview(assetId)
    } catch {
      return ''
    }
  }))
  photos.value[item.id] = previews.filter(Boolean)
  if (photos.value[item.id].length !== ids.length) error.value = '部分证据预览读取失败，请刷新后重试'
}

async function load() {
  if (!getAccessToken()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  const profile = getSession()?.profile || {}
  accountId.value = String(profile.id || profile.accountId || '').trim()
  busy.value = true
  error.value = ''
  try {
    const data = await get('/ops/v1/service-work-orders/mine', { page: 1, pageSize: 50 })
    items.value = Array.isArray(data.items) ? data.items : []
    evidenceAssetIds.value = {}
    photos.value = {}
    await Promise.all(items.value.map(item => hydrateEvidence(item)))
  } catch (e) {
    error.value = message(e, '工单读取失败')
  } finally {
    busy.value = false
  }
}

async function accept(id: string) {
  busy.value = true
  try {
    const row = await post(`/ops/v1/service-work-orders/${encodeURIComponent(id)}/accept`, {})
    items.value = items.value.map(item => item.id === id ? row : item)
    await hydrateEvidence(row)
  } catch (e) {
    error.value = message(e, '接单失败')
  } finally {
    busy.value = false
  }
}

async function reworkAccept(id: string) {
  busy.value = true
  try {
    const current = items.value.find(item => item.id === id)
    const row = await post(`/ops/v1/service-work-orders/${encodeURIComponent(id)}/rework-accept`, {})
    const next = current ? { ...current, ...row } : row
    items.value = items.value.map(item => item.id === id ? next : item)
    await hydrateEvidence(next)
  } catch (e) {
    error.value = message(e, '重新接单失败')
  } finally {
    busy.value = false
  }
}

async function capture(item: WorkOrder) {
  busy.value = true
  error.value = ''
  try {
    const selected = await new Promise<any>((resolve, reject) => uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['camera', 'album'], success: resolve, fail: reject }))
    const filePath = selected.tempFilePaths?.[0]
    if (!filePath) throw new Error('未选择有效照片')
    const response = await new Promise<any>((resolve, reject) => uni.uploadFile({
      url: `${API_BASE_URL}/ops/v1/service-work-orders/${encodeURIComponent(item.id)}/evidence/upload`,
      filePath,
      name: 'file',
      header: { Authorization: `Bearer ${getAccessToken()}` },
      success: resolve,
      fail: reject
    }))
    const payload = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    const assetId = normalizeAssetId(payload?.data?.assetId ?? payload?.data?.id)
    if (response.statusCode !== 200 || payload?.code !== 0 || !assetId) throw new Error(payload?.message || '证据上传失败')
    const ids = [...new Set([...(evidenceAssetIds.value[item.id] || []), assetId])]
    evidenceAssetIds.value[item.id] = ids
    try {
      const preview = await downloadPreview(assetId)
      photos.value[item.id] = [...new Set([...(photos.value[item.id] || []), preview])]
    } catch {
      error.value = '证据已上传，预览读取失败'
    }
  } catch (e) {
    if (!String((e as any)?.errMsg || '').includes('cancel')) error.value = message(e, '证据上传失败')
  } finally {
    busy.value = false
  }
}

async function complete(item: WorkOrder) {
  const assetIds = normalizeAssetIds(evidenceAssetIds.value[item.id])
  if (!assetIds.length) {
    error.value = '请先上传至少一张现场照片'
    return
  }
  busy.value = true
  try {
    const row = await post(`/ops/v1/service-work-orders/${encodeURIComponent(item.id)}/complete`, { assetIds })
    items.value = items.value.map(current => current.id === item.id ? row : current)
    await hydrateEvidence(row)
  } catch (e) {
    error.value = message(e, '提交失败')
  } finally {
    busy.value = false
  }
}

onShow(() => void load())
</script>

<style scoped>
.page{padding:24rpx;background:#f6f7fb;min-height:100vh;color:#17324d}.heading{display:block;font-size:38rpx;font-weight:600;margin:20rpx 0}.card{background:#fff;border-radius:18rpx;padding:24rpx;margin:24rpx 0}.line{display:block;margin:14rpx 0}.error{display:block;color:#b91c1c;margin:16rpx 0}.photos{display:flex;flex-wrap:wrap;gap:12rpx;margin:12rpx 0}.photo{width:160rpx;height:160rpx;border-radius:8rpx}
</style>
