<template>
  <view class="screen direction-b-screen operation-screen finance-screen"
    ><view v-if="error || identityError" class="error">{{ error || identityError }}</view>
    <view v-if="allowed" class="card"
      ><picker :range="tabs" range-key="label" :value="tab" @change="switchTab"
        ><view>{{ current.label }} ▾</view></picker
      >
      <template v-if="tab === 5"
        ><picker mode="date" :value="from" @change="from = $event.detail.value"
          ><view>开始 {{ from }}</view></picker
        ><picker mode="date" :value="to" @change="to = $event.detail.value"
          ><view>结束 {{ to }}</view></picker
        ><input v-model.trim="cityId" placeholder="城市编号（可选）" /><input
          v-model.trim="storeId"
          placeholder="门店编号（可选）"
      /></template>
      <input v-else-if="tab !== 4" v-model.trim="filter" :placeholder="current.hint" /><button class="action action-primary"
        size="mini"
        :disabled="busy"
        @tap="load(1)"
      >
        查询
      </button>
      <button class="action"
        v-if="tab === 1 && can('finance.wallet.adjust')"
        size="mini"
        :disabled="busy"
        @tap="openRecharge"
      >
        人工充值</button
      ><button class="action" size="mini" @tap="openRefunds">退款办理</button></view
    >
    <view v-if="draft" class="card"
      ><text class="section-title">人工充值</text><input v-model.trim="draft.accountId" placeholder="客户账号编号" /><input
        v-model="draft.amount"
        type="digit"
        placeholder="金额（元）"
      /><input v-model.trim="draft.reason" placeholder="充值原因" /><button class="action action-primary"
        :disabled="busy"
        @tap="submitRecharge"
      >
        核对充值</button
      ><button class="action" :disabled="busy" @tap="draft = null">取消</button></view
    >
    <view v-if="busy">正在办理</view
    ><view v-if="allowed && !busy && !rows.length && !report && !error">暂无记录</view>
    <view v-for="r in rows" :key="r.id" class="card"
      ><text selectable>{{ r.title }}</text
      ><view>{{ r.description }}</view
      ><view>金额 ¥{{ r.displayAmount }} {{ r.state }}</view>
      <button class="action" v-if="tab === 0" size="mini" :disabled="busy" @tap="detail(r)">支付详情</button>
      <button class="action action-warning"
        v-if="tab === 1 && can('finance.wallet.adjust') && r.canReverse"
        size="mini"
        :disabled="busy"
        @tap="act('reverse', r)"
      >
        冲正
      </button>
      <view v-for="f in r.refunds" :key="f.refundNo"
        ><view>{{ f.refundNo }} · {{ f.state }} · ¥{{ f.amount }}</view
        ><template v-if="can('finance.guarantees.manage')"
          ><button class="action action-success" v-if="f.pending" size="mini" :disabled="busy" @tap="act('approve', r, f)">
            同意原路退款</button
          ><button class="action action-danger" v-if="f.pending" size="mini" :disabled="busy" @tap="act('reject', r, f)">拒绝退款</button
          ><button class="action" v-if="f.processing" size="mini" :disabled="busy" @tap="act('refresh', r, f)">
            查询渠道状态
          </button></template
        ></view
      >
      <button class="action"
        v-if="
          tab === 3 &&
          can('finance.invite_rewards.settle') &&
          r.rewardStatus === 'pending' &&
          r.rewardType === 'cash' &&
          r.riskStatus === 'clear'
        "
        size="mini"
        :disabled="busy"
        @tap="act('settle', r)"
      >
        结算奖励
      </button>
      <button class="action"
        v-if="tab === 4 && can('finance.invite_rewards.settle') && r.status !== 'recovered'"
        size="mini"
        :disabled="busy"
        @tap="act('recover', r)"
      >
        重试追回
      </button></view
    >
    <button class="action" v-if="page * 20 < total" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button
    ><view v-if="report" class="card"
      ><view v-for="(d, index) in report" :key="index">{{ d.label }} {{ d.value }}</view></view
    ></view
  >
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { request, getSessionAccountId } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { financeState, confirmFinance, operationKey } from '../../utils/finance-center.js'
const { identity, identityError } = useStaffIdentity(),
  can = (p) => identity.value?.isPlatformStaff && identity.value.permissions.includes(p),
  allowed = computed(() => can('finance.view'))
const tabs = [
  { label: '支付单', path: 'payments', key: 'payments', field: 'orderNo', hint: '订单号' },
  {
    label: '钱包流水',
    path: 'wallet-transactions',
    key: 'transactions',
    field: 'accountId',
    hint: '客户账号编号'
  },
  { label: '保证金台账', path: 'guarantees', key: 'guarantees', field: 'orderNo', hint: '订单号' },
  { label: '邀请奖励', path: 'invite-rewards', key: 'rewards', field: 'keyword', hint: '搜索邀请奖励' },
  { label: '奖励追回', path: 'invite-reward-recoveries', key: 'items' },
  { label: '经营报表', path: 'operating-report' }
]
const tab = ref(0),
  current = computed(() => tabs[tab.value]),
  rows = ref([]),
  page = ref(0),
  total = ref(0),
  busy = ref(false),
  error = ref(''),
  filter = ref(''),
  draft = ref(null),
  report = ref(null),
  cityId = ref(''),
  storeId = ref('')
const today = new Date(),
  localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  from = ref(localDate.slice(0, 8) + '01'),
  to = ref(localDate)
const base = '/ops/v1/finance/'
let revision = 0,
  applied = {},
  previousRecharge = '',
  reverseKey = ''
function switchTab(e) {
  tab.value = Number(e.detail.value)
  filter.value = ''
  draft.value = null
  load(1)
}
function display(r) {
  let status = r.rewardStatus || r.status
  return {
    ...r,
    title: r.paymentNo || r.guaranteeNo || r.orderNo || r.id,
    description: r.description || r.reason || r.customer?.nickname || r.inviter?.nickname || '',
    displayAmount: r.rewardAmount ?? r.amount ?? (r.recoverableAmountCents ?? 0) / 100,
    state: financeState(status),
    canReverse: r.source === 'RECHARGE_ADMIN' && r.status === 'success',
    refunds: r.refunds?.map((f) => ({
      ...f,
      state: financeState(f.status),
      pending: f.status === 'PENDING_REVIEW',
      processing: ['PROCESSING', 'SUBMITTING', 'ABNORMAL'].includes(f.status)
    }))
  }
}
async function load(next) {
  const v = ++revision,
    actor = getSessionAccountId(),
    t = current.value
  busy.value = true
  error.value = ''
  if (next === 1) {
    rows.value = []
    page.value = 0
    total.value = 0
    report.value = null
    applied = t.field ? { [t.field]: filter.value || undefined } : {}
  }
  try {
    const result = await request(base + t.path, {
      data:
        tab.value === 5
          ? {
              from: from.value,
              to: to.value,
              cityId: cityId.value || undefined,
              storeId: storeId.value || undefined
            }
          : { ...applied, page: next, pageSize: 20 }
    })
    if (v !== revision || actor !== getSessionAccountId()) return
    if (tab.value === 5) {
      const s = result.summary
      report.value = [
        ['门店数', s.storeCount],
        ['订单数', s.orderCount],
        ['收入（元）', s.grossRevenue],
        ['退款（元）', s.refundAmount],
        ['净收入（元）', s.netRevenue],
        ['车主收益（元）', s.ownerIncome],
        ['平台毛利（元）', s.platformGrossMargin],
        ['事故订单数', s.accidentOrderCount],
        ...result.cityRecords.map((r) => ['城市 · ' + r.cityName, '净收入 ¥' + r.netRevenue]),
        ...result.stores.map((r) => ['门店 · ' + r.storeName, '净收入 ¥' + r.netRevenue]),
        ...result.channelSettlementRecords.map((r) => [
          '支付渠道 · ' +
            ({ wechat: '微信', alipay: '支付宝', balance: '余额', offline: '线下' }[r.channel] || '其他渠道'),
          '净收入 ¥' + r.netRevenue
        ]),
        ...result.incidentTypeRecords.map((r) => [
          '异常 · ' +
            ({ accident: '事故', breakdown: '故障', violation: '违章', damage: '车损' }[r.reportType] ||
              '其他类型'),
          r.incidentCount + ' 起'
        ]),
        ['税票核验', result.taxReadiness.ready ? '资料齐全' : result.taxReadiness.missingItems.join('，')],
        ...result.ownerIncomeRecords.map((r) => [
          '车主收益 · ' + r.orderNo,
          r.ownerNickname + ' ¥' + r.ownerIncome
        ])
      ].map(([label, value]) => ({ label, value }))
    } else {
      rows.value.push(...result[t.key].map(display))
      page.value = next
      total.value = result.pagination?.total ?? result.total
    }
  } catch (e) {
    if (v === revision) error.value = e.message
  } finally {
    if (v === revision) busy.value = false
  }
}
watch(identity, () => {
  revision++
  rows.value = []
  report.value = null
  draft.value = null
  page.value = 0
  total.value = 0
  busy.value = false
  if (allowed.value) load(1)
})
function openRefunds() {
  uni.navigateTo({ url: '/pages/finance/refunds' })
}
async function detail(r) {
  const v = revision
  busy.value = true
  try {
    const d = await request(base + 'payments/' + encodeURIComponent(r.id))
    if (v === revision)
      uni.showModal({
        title: '支付详情',
        content: `支付单 ${r.paymentNo}\n订单 ${d.order.orderNo}\n实付 ¥${d.order.actualAmount}\n退款记录 ${d.refunds?.length || 0} 笔`,
        showCancel: false
      })
  } catch (e) {
    error.value = e.message
  } finally {
    if (v === revision) busy.value = false
  }
}
function openRecharge() {
  draft.value = { accountId: '', amount: '', reason: '', idempotencyKey: operationKey() }
}
async function submitRecharge() {
  const d = draft.value
  if (!d?.accountId || !d.reason || !/^\d+(\.\d{1,2})?$/.test(d.amount) || Number(d.amount) <= 0) {
    error.value = '请核对客户、金额和原因'
    return
  }
  const signature = JSON.stringify([d.accountId, Number(d.amount), d.reason])
  if (signature !== previousRecharge) d.idempotencyKey = operationKey()
  previousRecharge = signature
  await change(`为客户 ${d.accountId} 充值 ¥${d.amount}，原因：${d.reason}`, 'wallet/recharges', 'POST', {
    ...d,
    amount: Number(d.amount)
  })
}
async function change(title, path, method, data, remarkKey) {
  if (busy.value) return
  const v = revision,
    actor = getSessionAccountId()
  busy.value = true
  try {
    const answer = await confirmFinance(title, !!remarkKey)
    if (!answer || v !== revision || actor !== getSessionAccountId()) return
    if (remarkKey) {
      if (!answer.remark) {
        error.value = '请填写办理原因'
        return
      }
      data[remarkKey] = answer.remark
    }
    await request(base + path, { method, data })
    if (v === revision) {
      draft.value = null
      reverseKey = ''
      await load(1)
    }
  } catch (e) {
    if (v === revision) error.value = e.message
  } finally {
    if (v === revision) busy.value = false
  }
}
function act(action, r, f) {
  const id = encodeURIComponent(r.id),
    fp = f ? 'guarantees/' + id + '/refunds/' + encodeURIComponent(f.refundNo) : ''
  if (action === 'reverse') {
    if (!reverseKey.startsWith(id + ':')) reverseKey = id + ':' + operationKey()
    return change(
      '确认冲正原充值 ¥' + r.displayAmount,
      'wallet/reversals',
      'POST',
      { transactionId: r.id, idempotencyKey: reverseKey },
      'reason'
    )
  }
  if (action === 'settle')
    return change(
      '确认结算邀请奖励 ¥' + r.displayAmount,
      'invite-rewards/' + id + '/settle',
      'POST',
      {},
      'reason'
    )
  if (action === 'recover')
    return change('确认重试追回邀请奖励', 'invite-reward-recoveries/' + id + '/recover', 'POST', {})
  if (action === 'refresh') return change('确认查询退款渠道状态', fp + '/refresh', 'POST', {})
  return change(
    (action === 'approve' ? '同意' : '拒绝') + '保证金退款 ¥' + f.amount,
    fp + '/review',
    'PATCH',
    { action },
    'remark'
  )
}
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./finance-direction-b.css"></style>
