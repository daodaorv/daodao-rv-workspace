<template>
  <view v-if="access.manage" class="operation-panel">
    <view class="section-title">{{ orderId ? '关联预售交付车辆' : '新建销售订单' }}</view>
    <template v-if="!orderId">
      <view class="line">
        <input v-model="phone" type="number" maxlength="11" placeholder="买方完整手机号" @input="buyer = null" />
        <button class="action" size="mini" :disabled="busy" @tap="findBuyer">核对买方</button>
      </view>
      <view v-if="buyer">买方 {{ buyer.nickname || '已注册客户' }} {{ buyer.maskedPhone }}</view>
      <picker :disabled="busy" :range="modes" range-key="label" :value="modeIndex" @change="changeMode"><view>{{ mode.label }} ▾</view></picker>
    </template>
    <view class="line">
      <input v-model="keyword" maxlength="80" :placeholder="mode.placeholder" confirm-type="search" @confirm="loadOptions(1)" />
      <button class="action" size="mini" :disabled="busy" @tap="loadOptions(1)">查找</button>
    </view>
    <view v-if="selected">已选 {{ selected.label }}</view>
    <view v-for="item in items" :key="item.id" class="option">
      <text>{{ item.label }}{{ item.quoteId ? ' · ¥' + (item.amountCents / 100).toFixed(2) : '' }}</text>
      <button class="action" size="mini" :disabled="busy" @tap="pick(item)">{{ selected?.id === item.id ? '已选择' : '选择' }}</button>
    </view>
    <button class="action" v-if="hasMore" size="mini" :disabled="busy" @tap="loadOptions(page + 1)">加载更多</button>
    <template v-if="!orderId">
      <input v-model="amount" type="digit" maxlength="12" placeholder="成交金额（元）" :disabled="mode.kind === 'listing'" />
      <input v-model="channel" maxlength="120" placeholder="分销渠道码（选填）" />
      <view class="preorder-note">车型预售不创建虚构车辆；交付车辆确定后再关联真实车辆。</view>
    </template>
    <textarea v-else v-model="reason" maxlength="300" placeholder="填写关联原因" />
    <view v-if="error" class="error">{{ error }}</view>
    <view class="operation-actions">
      <button class="action" size="mini" :disabled="busy" @tap="$emit('cancel')">返回</button>
      <button class="action action-primary" size="mini" :disabled="busy || !selected || (orderId ? !reason.trim() : !buyer)" @tap="submit">{{ orderId ? '确认关联' : '确认建单' }}</button>
    </view>
  </view>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'

const props = defineProps({ access: { type: Object, required: true }, orderId: { type: String, default: '' } })
const emit = defineEmits(['saved', 'cancel'])
const base = '/ops/v1/sales-orders'
const modes = [
  { label: '已上架车源成交', kind: 'listing', placeholder: '搜索车源标题' },
  { label: '新车现车', kind: 'vehicle', businessType: 'new_vehicle_sale', placeholder: '搜索车辆名或车牌' },
  { label: '二手车现车', kind: 'vehicle', businessType: 'used_vehicle_sale', placeholder: '搜索车辆名或车牌' },
  { label: '新车型预售', kind: 'profile', placeholder: '搜索品牌或车型' },
]
const modeIndex = ref(0)
const mode = computed(() => props.orderId ? modes[1] : modes[modeIndex.value])
const phone = ref('')
const buyer = ref(null)
const keyword = ref('')
const searched = ref('')
const page = ref(1)
const selected = ref(null)
const items = ref([])
const hasMore = ref(false)
const amount = ref('')
const channel = ref('')
const reason = ref('')
const busy = ref(false)
const error = ref('')
const owner = getSessionAccountId()
const originalOrder = props.orderId
let mounted = true
onBeforeUnmount(() => { mounted = false })
const isCurrent = () => props.access.manage && mounted && owner && owner === getSessionAccountId() && props.orderId === originalOrder

async function run(action) {
  if (props.access.checking || busy.value || !isCurrent()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = cause.message || '办理失败，请重试'
  } finally {
    busy.value = false
  }
}

function findBuyer() {
  return run(async () => {
    const searchedPhone = String(phone.value ?? '').trim()
    if (!/^1[3-9]\d{9}$/.test(searchedPhone)) throw new Error('请输入完整的买方手机号')
    const found = await request(`${base}/buyer`, { method: 'POST', data: { phone: searchedPhone } })
    if (isCurrent() && String(phone.value ?? '').trim() === searchedPhone) buyer.value = found
  })
}

function loadOptions(nextPage) {
  return run(async () => {
    if (nextPage === 1) searched.value = keyword.value.trim()
    const data = { kind: mode.value.kind, keyword: searched.value, page: nextPage }
    if (mode.value.businessType) data.businessType = mode.value.businessType
    if (props.orderId) data.orderId = props.orderId
    const result = await request(`${base}/options`, { data })
    if (!isCurrent()) return
    items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
    page.value = nextPage
    hasMore.value = result.hasMore
    if (!items.value.length) error.value = '暂无符合条件的选项'
  })
}

function changeMode(event) {
  modeIndex.value = Number(event.detail.value)
  selected.value = null
  items.value = []
  hasMore.value = false
  keyword.value = ''
  amount.value = ''
  error.value = ''
}

function pick(item) {
  selected.value = item
  if (item.quoteId) amount.value = (item.amountCents / 100).toFixed(2)
}

function submit() {
  return run(async () => {
    if (!selected.value) return
    if (props.orderId) {
      if (!reason.value.trim()) throw new Error('请填写关联原因')
      const order = await request(`${base}/${encodeURIComponent(props.orderId)}/vehicle`, { method: 'POST', data: { vehicleId: selected.value.id, reason: reason.value.trim() } })
      if (isCurrent()) emit('saved', order)
      return
    }
    if (!buyer.value) throw new Error('请先核对买方')
    const amountText = String(amount.value ?? '').trim()
    if (!/^\d+(\.\d{1,2})?$/.test(amountText)) throw new Error('请输入有效的成交金额，最多两位小数')
    const [yuan, decimal = ''] = amountText.split('.')
    const cents = Number(yuan) * 100 + Number(decimal.padEnd(2, '0'))
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 2147483647) throw new Error('成交金额超出可办理范围')
    const data = { kind: mode.value.kind, selectedId: selected.value.id, buyerAccountId: buyer.value.id, amountCents: cents }
    if (mode.value.businessType) data.businessType = mode.value.businessType
    if (selected.value.quoteId) data.quoteId = selected.value.quoteId
    if (channel.value.trim()) data.channelCode = channel.value.trim()
    const order = await request(base, { method: 'POST', data })
    if (isCurrent()) emit('saved', order)
  })
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

<style scoped>
.line,
.option {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.line input,
.option text {
  flex: 1;
  min-width: 0;
}

.option {
  padding-bottom: 12rpx;
  border-bottom: 1px solid var(--dd-line);
}

.preorder-note {
  padding: 16rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  color: var(--dd-nav);
  font-size: var(--dd-mobile-support);
  line-height: var(--dd-leading-support);
}
</style>
