<template>
  <view class="screen direction-b-screen operation-screen">
    <button class="action" v-if="identity?.isPlatform" size="mini" @tap="records = !records">{{ records ? '返回套餐与权益模板' : '查询会员业务记录' }}</button>
    <MembershipRecords v-if="records && identity?.isPlatform" :permissions="identity.permissions" />
    <template v-else>
    <form class="card" @submit="load">
      <picker :range="['会员套餐', '权益模板']" :value="tab" @change="selectTab"><view>{{ tab ? '权益模板' : '会员套餐' }} ▾</view></picker>
      <input v-model.trim="keyword" placeholder="输入名称或编号" />
      <picker :range="statusNames" :value="status" @change="status = Number($event.detail.value)"><view>状态：{{ statusNames[status] }}</view></picker>
      <view class="operation-actions">
        <button class="action" size="mini" form-type="submit">查询</button>
        <button class="action action-primary" v-if="canEdit && !draft" size="mini" @tap="edit()">{{ tab ? '新增权益' : '新增套餐' }}</button>
      </view>
    </form>
    <MembershipEditor v-if="draft" :key="draftKey" :benefit="Boolean(tab)" :record="draft" @cancel="draft = null" @saved="afterSave" />
    <view v-if="error" class="error">{{ error }}</view>
    <view v-else-if="busy">正在查询</view><view v-else-if="!rows.length">暂无符合条件的记录</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.name }} · <text class="status-pill">{{ row.active ? '启用' : '停用' }}</text></view>
      <button class="action" v-if="canEdit && !draft" size="mini" @tap="edit(row)">修改</button>
      <template v-if="!tab">
        <view>售价 ¥{{ row.price }} · 原价 ¥{{ row.originalPrice }} · {{ row.durationMonths }} 个月</view>
        <view v-for="benefit in row.benefits" :key="benefit.id">{{ benefit.name }}：{{ benefit.description }}</view>
        <view>{{ row.autoRenewEnabled ? row.autoRenewDescription : '未开启自动续费' }}</view>
      </template>
      <template v-else><view>{{ row.description }}</view><view>发放数量：{{ row.grantQuantity }}</view><view v-if="row.validityDays">有效期：{{ row.validityDays }} 天</view></template>
    </view>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import MembershipRecords from '../../components/MembershipRecords.vue'
import MembershipEditor from '../../components/MembershipEditor.vue'

const statusNames = ['全部', '启用', '停用']
const tab = ref(0), status = ref(0), keyword = ref('')
const rows = ref([]), busy = ref(false), error = ref('')
let version = 0
const { identity } = useStaffIdentity()
const canEdit = computed(() => identity.value?.isPlatform && identity.value.permissions.includes(tab.value ? 'membership.benefits.manage' : 'membership.packages.manage'))
const records = ref(false)
const draft = ref(null), draftKey = ref(0)
function edit(row = {}) { draft.value = row; draftKey.value++ }
function afterSave() { draft.value = null; load() }
function selectTab(event) {
  tab.value = Number(event.detail.value)
  draft.value = null
  load()
}
async function load() {
  const current = ++version
  rows.value = []
  error.value = ''
  if (!requireSession()) return
  const actor = getSessionAccountId()
  const key = tab.value ? 'benefits' : 'packages'
  busy.value = true
  try {
    const result = await request('/ops/v1/membership/' + key, { data: { keyword: keyword.value || undefined, status: ['', 'active', 'inactive'][status.value] || undefined } })
    if (version === current && actor === getSessionAccountId()) rows.value = result[key]
  } catch (cause) {
    if (version === current) error.value = cause.message
  } finally {
    if (version === current) busy.value = false
  }
}
onShow(load)
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
