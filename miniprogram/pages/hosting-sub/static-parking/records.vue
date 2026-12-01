<template>
  <view class="records-page">
    <text v-if="error" class="error">{{error}}</text>
    <button size="mini" :disabled="loading" @tap="load">刷新记录</button>
    <text v-if="!loading && !records.length && !error" class="copy">暂无服务记录</text>
    <view v-for="record in records" :key="record.id" class="service-record">
      <text class="title">{{kinds[record.kind] || '服务记录'}} · {{categories[record.category] || '其他'}}</text>
      <text class="copy">{{new Date(record.occurredAt).toLocaleString()}} · {{statuses[record.status]}}</text>
      <text class="description">{{record.description}}</text>
      <view class="media-grid"><template v-for="m in record.media" :key="m.id"><image v-if="m.type==='image'" class="photo" :src="m.url" mode="aspectFit" @tap="preview(m.url,record.media)"/><video v-else class="video" :src="m.url" controls :autoplay="false" /></template></view>
      <view v-for="update in record.updates" :key="update.id" class="update">
        <text class="copy">{{new Date(update.createdAt).toLocaleString()}} · {{statuses[update.status]}}</text><text class="description">{{update.description}}</text>
        <view class="media-grid"><template v-for="m in update.media" :key="m.id"><image v-if="m.type==='image'" class="photo" :src="m.url" mode="aspectFit" @tap="preview(m.url,update.media)"/><video v-else class="video" :src="m.url" controls :autoplay="false" /></template></view>
      </view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { get } from '@/utils/request'
import { downloadPrivateAsset } from '@/utils/private-media'
type StoredMedia={assetId:string;type:'image'|'video'}
type Media={id:string;url:string;type:'image'|'video'}
type RecordItem={id:string;kind:string;category:string;status:string;description:string;occurredAt:string;media:Media[];updates:{id:string;status:string;createdAt:string;description:string;media:Media[]}[]}
type StoredRecord = Omit<RecordItem, 'media' | 'updates'> & { media: StoredMedia[]; updates: (Omit<RecordItem['updates'][number], 'media'> & { media: StoredMedia[] })[] }
const vehicleId=ref(''),records=ref<RecordItem[]>([]),error=ref(''),loading=ref(false)
const kinds:Record<string,string>={intake:'门店验车入场',maintenance:'日常维护',incident:'特殊事件'}
const categories:Record<string,string>={cleaning:'清洁',battery:'电瓶养护',utilities:'水电补给',inspection:'检查',repair:'维修',damage:'损伤',accident:'事故',weather:'天气',theft:'失窃',other:'其他'}
const statuses:Record<string,string>={completed:'已完成',open:'待处理',processing:'处理中',resolved:'已解决'}
function preview(url:string,media:Media[]){uni.previewImage({current:url,urls:media.filter(m=>m.type==='image').map(m=>m.url)})}
async function loadMedia(items: StoredMedia[]): Promise<Media[]> {
  if (!Array.isArray(items)) return []
  const media: Media[] = []
  for (const item of items) {
    if (!item.assetId) continue
    try {
      media.push({ id: item.assetId, type: item.type, url: await downloadPrivateAsset(item.assetId) })
    } catch {
      error.value = '部分服务记录附件暂时无法读取'
    }
  }
  return media
}
async function load() {
  if (!vehicleId.value) { error.value = '车辆编号缺失'; return }
  loading.value = true
  error.value = ''
  try {
    const result = await get<StoredRecord[]>(`/v1/hosting/static-parking/vehicles/${encodeURIComponent(vehicleId.value)}/records`)
    const next: RecordItem[] = []
    for (const record of result.data ?? []) {
      const updates: RecordItem['updates'] = []
      for (const update of record.updates ?? []) updates.push({ ...update, media: await loadMedia(update.media) })
      next.push({ ...record, updates, media: await loadMedia(record.media) })
    }
    records.value = next
  } catch (e) {
    error.value = e instanceof Error ? e.message : '记录加载失败'
    records.value = []
  } finally {
    loading.value = false
  }
}
onLoad(options=>{vehicleId.value=String(options?.vehicleId||'');void load()})
</script>
<style scoped>
.records-page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 32rpx;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.records-page button {
  margin: 0;
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
}

.records-page button::after {
  border: none;
}

.service-record {
  margin-top: 24rpx;
  padding: 24rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.title {
  display: block;
  font-size: var(--dd-mini-title);
  font-weight: 600;
}

.copy {
  display: block;
  color: var(--dd-text-secondary);
  margin: 16rpx 0;
}

.description {
  display: block;
  white-space: pre-wrap;
  word-break: break-all;
}

.media-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 20rpx;
}

.photo {
  width: 200rpx;
  height: 160rpx;
  background: var(--dd-line-soft);
}

.video {
  width: 100%;
  height: 380rpx;
}

.update {
  border-left: 4rpx solid var(--dd-nav);
  padding-left: 20rpx;
  margin-top: 24rpx;
}

.error {
  display: block;
  color: var(--dd-danger);
}
</style>
