<template>
  <view class="screen direction-b-screen operation-screen">
    <picker :range="tabs" range-key="label" :value="tab" :disabled="busy" @change="select"
      ><view>{{ current.label }}</view></picker
    >
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="!draft"
      ><input
        v-if="['records', 'rewards', 'logs'].includes(current.key)"
        v-model.trim="keyword"
        :placeholder="current.key === 'logs' ? '按目标编号筛选' : '搜索用户或业务记录'"
      />
      <picker
        v-if="filters.length"
        :range="filters"
        range-key="label"
        :value="filter"
        @change="filter = Number($event.detail.value)"
        ><view>{{ filters[filter].label }}</view></picker
      >
      <button class="action" :class="{ 'action-primary': current.key !== 'rules' }" :disabled="busy" @tap="load(1)">查询</button
      ><button class="action action-primary" v-if="current.key === 'rules'" :disabled="busy" @tap="edit('rule')">新建奖励规则</button>
      <view v-if="current.key === 'summary' && summary" class="card"
        ><view v-for="metric in metrics" :key="metric.key">{{ metric.label }}：{{ summary[metric.key] }}</view
        ><view>归因净收入：¥{{ summary.attributionSummary?.attributedNetRevenue }}</view
        ><view>奖励池：¥{{ summary.attributionSummary?.rewardPoolAmount }}</view
        ><view v-for="inviter in summary.topInviters" :key="inviter.accountId">{{ inviter.account?.nickname || '邀请人' }} · 注册 {{ inviter.registrationCount }} · 完成 {{ inviter.completedOrderCount }} · 净收入 ¥{{ inviter.netRevenue }} · 奖励池 ¥{{ inviter.rewardPoolAmount }}</view><view v-for="item in summary.shareSceneFunnels" :key="item.scene"
          >{{ scenes[item.scene] || '其他场景' }} · 浏览 {{ item.viewCount }} · 转化
          {{ item.conversionCount }}</view
        ></view
      >
      <view v-for="row in rows" :key="row.id" class="card">
        <template v-if="current.key === 'rewards'"
          ><view
            >{{ row.inviter?.nickname }} 邀请 {{ row.invited?.nickname }} ·
            {{ states[row.rewardStatus] || '待核对' }}</view
          ><view>{{ row.rewardType === 'coupon' ? '优惠券' : '现金' }} · ¥{{ row.rewardAmount }}</view
          ><button class="action"
            v-for="state in reviewOptions"
            :key="state.value"
            size="mini"
            :disabled="busy || state.value === row.rewardStatus"
            @tap="edit('reward', row, state.value)"
          >
            {{ state.label }}
          </button></template
        >
        <template v-else-if="current.key === 'records'"
          ><view class="section-title">{{ row.account?.nickname }} · {{ scenes[row.scene] || '其他场景' }}</view
          ><view
            >浏览 {{ row.viewCount }} · 转化 {{ row.conversionCount }} · {{ row.shareTime }}</view
          ></template
        >
        <template v-else-if="current.key === 'logs'"
          ><view>{{ row.actorName || '系统' }} · {{ row.createdAt }}</view
          ><view>{{ row.reason }} · 目标 {{ row.targetId }}</view></template
        >
        <template v-else
          ><view class="section-title">{{ row.name }}</view
          ><view v-if="current.key === 'rules'"
            >{{ row.active ? '已启用' : '已停用' }} ·
            {{ row.rewardType === 'cash' ? '现金奖励' : '优惠券奖励' }}</view
          ><view v-else>{{ row.description }} · 目标 {{ row.target }}</view
          ><button class="action" size="mini" @tap="edit(current.key === 'rules' ? 'rule' : 'achievement', row)">
            编辑
          </button></template
        > </view
      ><view v-if="!busy && !error && current.key !== 'summary' && !rows.length">暂无记录</view
      ><button class="action" v-if="page < pages" :disabled="busy" @tap="load(page + 1)">加载更多</button>
    </template>
    <view v-else class="card"
      ><view class="section-title">{{ heading }}</view>
      <template v-if="draft.kind === 'rule'"
        ><label v-if="!draft.existing">规则编号<input v-model.trim="draft.id" /></label
        ><label>规则名称<input v-model.trim="draft.name" /></label>
        <picker
          :range="triggers"
          range-key="label"
          @change="draft.triggerEvent = triggers[$event.detail.value].value"
          ><view>触发条件：{{ draft.triggerEvent === 'register' ? '完成注册' : '完成首单' }}</view></picker
        >
        <picker
          :range="['现金', '优惠券']"
          @change="draft.rewardType = Number($event.detail.value) === 0 ? 'cash' : 'coupon'"
          ><view>奖励类型：{{ draft.rewardType === 'cash' ? '现金' : '优惠券' }}</view></picker
        >
        <label>奖励金额（元）<input v-model="draft.rewardAmount" type="digit" /></label
        ><label v-if="draft.rewardType === 'coupon'">优惠券编号<input v-model.trim="draft.couponId" /></label>
        <label>受众标识<input v-model.trim="draft.audienceType" /></label
        ><label>渠道参数<textarea v-model="draft.paramsText" /></label
        ><label>生效时间<input v-model.trim="draft.startsAt" placeholder="带时区的日期时间，可留空" /></label
        ><label>结束时间<input v-model.trim="draft.endsAt" placeholder="带时区的日期时间，可留空" /></label
        ><label>每位邀请人上限<input v-model="draft.limitPerInviter" type="number" /></label
        ><label
          >启用<switch :checked="draft.active" @change="draft.active = $event.detail.value"
        /></label> </template
      ><template v-if="draft.kind === 'achievement'"
        ><label>成就名称<input v-model.trim="draft.name" /></label
        ><label>说明<textarea v-model.trim="draft.description" /></label
        ><label>图标<input v-model.trim="draft.icon" /></label
        ><label>目标次数<input v-model="draft.target" type="number" /></label
      ></template>
      <label v-if="draft.kind !== 'reward'">排序<input v-model="draft.sort" type="number" /></label
      ><label>办理原因<input v-model.trim="draft.reason" maxlength="200" /></label
      ><button class="action action-primary" :disabled="busy" @tap="save">确认办理</button
      ><button class="action" :disabled="busy" @tap="draft = null">取消</button>
    </view></view
  >
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
const base = '/ops/v1/marketing/',
  tabs = [
    ['summary', '推广概览', 'share-invite/summary'],
    ['rewards', '邀请奖励台账', 'invite-rewards'],
    ['records', '分享记录', 'share-records'],
    ['rules', '奖励规则', 'invite-reward-rules'],
    ['achievements', '分享成就', 'share-achievements'],
    ['logs', '操作记录', 'share-invite/operation-logs']
  ].map(([key, label, path]) => ({ key, label, path }))
const options = (o) => Object.entries(o).map(([value, label]) => ({ value, label })),
  states = { pending: '待确认', approved: '已通过', granted: '已发放', frozen: '已冻结', revoked: '已撤销' },
  scenes = {
    invite: '邀请',
    vehicle: '车辆',
    special_offer: '特惠',
    community: '社区',
    campsite: '营地',
    tour: '旅游',
    hosting: '托管'
  }
const triggers = options({ register: '完成注册', first_order_completed: '完成首单' }),
  reviewOptions = options({ approved: '通过', granted: '标记已发放', frozen: '冻结', revoked: '撤销' }),
  metrics = options({
    totalShares: '分享次数',
    totalViews: '浏览次数',
    totalConversions: '转化次数',
    totalRegistrations: '注册人数',
    totalPaidOrders: '已支付订单',
    totalCompletedOrders: '已完成订单',
    pendingRewardCount: '待确认奖励'
  }).map((x) => ({ key: x.value, label: x.label }))
const tab = ref(0),
  current = computed(() => tabs[tab.value]),
  filters = computed(() =>
    current.value.key === 'records'
      ? options({ '': '全部场景', ...scenes })
      : current.value.key === 'rewards'
        ? options({ '': '全部状态', ...states })
        : []
  ),
  filter = ref(0),
  keyword = ref(''),
  rows = ref([]),
  summary = ref(null),
  page = ref(1),
  pages = ref(0),
  busy = ref(false),
  error = ref(''),
  draft = ref(null),
  heading = computed(() =>
    draft.value?.kind === 'reward'
      ? reviewOptions.find((x) => x.value === draft.value.status)?.label
      : draft.value?.kind === 'achievement'
        ? '编辑成就'
        : '维护奖励规则'
  )
let applied = {}
async function run(fn) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = e.message || '操作失败'
  } finally {
    busy.value = false
  }
}
async function read(n) {
  const t = current.value
  if (n === 1) {
    const value = filters.value[filter.value]?.value
    applied =
      t.key === 'logs'
        ? { targetId: keyword.value || undefined }
        : {
            keyword: keyword.value || undefined,
            ...(value ? { [t.key === 'rewards' ? 'status' : 'scene']: value } : {})
          }
  }
  const r = await request(base + t.path, { data: { ...applied, page: n, pageSize: 20 } })
  if (t.key === 'summary') summary.value = r
  else rows.value = n === 1 ? r[t.key] : [...rows.value, ...r[t.key]]
  page.value = n
  pages.value = r.pagination?.pages || 0
}
function load(n) {
  return run(() => read(n))
}
function select(e) {
  tab.value = Number(e.detail.value)
  keyword.value = ''
  filter.value = 0
  rows.value = []
  summary.value = null
  pages.value = 0
  draft.value = null
  load(1)
}
function edit(kind, row = {}, status = '') {
  draft.value = {
    kind,
    existing: !!row.id,
    id: '',
    name: '',
    active: true,
    sort: 0,
    triggerEvent: 'register',
    rewardType: 'cash',
    rewardAmount: 0,
    audienceType: 'all',
    ...row,
    paramsText: JSON.stringify(row.channelParams || {}),
    status,
    reason: ''
  }
}
function save() {
  return run(async () => {
    const d = draft.value
    if (!d.reason) throw new Error('请填写办理原因')
    let data,
      path = current.value.path,
      method = 'PATCH'
    if (d.kind === 'reward') {
      path += '/' + encodeURIComponent(d.id) + '/status'
      data = { status: d.status, reason: d.reason }
    } else if (d.kind === 'achievement') {
      path += '/' + encodeURIComponent(d.id)
      data = {
        name: d.name,
        description: d.description,
        icon: d.icon,
        target: Number(d.target),
        sort: Number(d.sort),
        reason: d.reason
      }
    } else {
      let params
      try {
        params = JSON.parse(d.paramsText)
      } catch {
        throw new Error('渠道参数须为有效的对象')
      }
      if (!params || Array.isArray(params) || typeof params !== 'object') throw new Error('渠道参数须为对象')
      data = {
        name: d.name,
        active: d.active,
        triggerEvent: d.triggerEvent,
        rewardType: d.rewardType,
        rewardAmount: Number(d.rewardAmount),
        couponId: d.rewardType === 'coupon' ? d.couponId : undefined,
        sort: Number(d.sort),
        audienceType: d.audienceType,
        channelParams: params,
        reason: d.reason,
        limitPerInviter: d.limitPerInviter ? Number(d.limitPerInviter) : d.existing ? null : undefined,
        startsAt: d.startsAt || (d.existing ? null : undefined),
        endsAt: d.endsAt || (d.existing ? null : undefined)
      }
      if (d.existing) path += '/' + encodeURIComponent(d.id)
      else {
        data.id = d.id
        method = 'POST'
      }
    }
    const confirm = await new Promise((resolve) =>
      uni.showModal({
        title: heading.value,
        content: d.reason,
        success: (r) => resolve(r.confirm),
        fail: () => resolve(false)
      })
    )
    if (!confirm) return
    await request(base + path, { method, data })
    draft.value = null
    await read(1)
  })
}
onShow(() => {
  if (!draft.value) load(1)
})
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
