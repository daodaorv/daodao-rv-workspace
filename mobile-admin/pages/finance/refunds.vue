<template>
  <view class="screen direction-b-screen operation-screen finance-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" v-if="error && !capabilities" size="mini" @tap="load">重试</button>
    <view v-if="capabilities?.canCreate" class="card">
      <view class="section-title">创建原渠道退款</view>
      <input v-model="paymentNo" placeholder="支付单号" :disabled="busy || confirmation?.method === 'POST'" />
      <button class="action" size="mini" :disabled="busy || !paymentNo.trim()" @tap="loadRefundPreview">核对原支付单</button>
      <template v-if="preview?.paymentNo === paymentNo.trim()">
        <view>订单 {{ preview.orderNo }} · 剩余可退 ¥{{ (preview.remainingCents / 100).toFixed(2) }}</view>
        <view v-for="item in preview.feeItems" :key="item.id">
          <view>{{ item.name }} · 剩余可退 ¥{{ (item.remainingCents / 100).toFixed(2) }}{{ item.excludeFromCommission ? ' · 不参与分润' : '' }}</view>
          <input v-model="item.refundAmount" type="digit" :placeholder="item.name + '退款金额（元）'" :disabled="busy || confirmation?.method === 'POST'" />
        </view>
        <view v-if="!preview.feeItems.length">该订单暂无可核对的收费项快照，退款按总额登记。</view>
      </template>
      <input v-model="amount" type="digit" placeholder="退款金额（元）" :disabled="busy || confirmation?.method === 'POST'" />
      <textarea v-model="reason" maxlength="300" placeholder="退款原因" :disabled="busy || confirmation?.method === 'POST'" />
      <button class="action action-primary" size="mini" :disabled="busy || preview?.paymentNo !== paymentNo.trim()" @tap="createRefund">创建退款单</button>
    </view>
    <view v-if="capabilities?.canView" class="card">
      <input v-model="orderNo" placeholder="按订单号查找" :disabled="busy" />
      <button class="action action-primary" size="mini" :disabled="busy" @tap="loadList(1, true)">查询</button>
    </view>
    <view v-for="refund in refunds" :key="refund.id" class="card">
      <view>{{ refund.refundNo }} · {{ statuses[refund.status] || '状态待核查' }}</view>
      <view>原支付单：{{ refund.paymentNo }}</view>
      <view>订单 {{ refund.orderNo }} · ¥{{ refund.amount.toFixed(2) }}</view>
      <view v-for="item in refund.feeItems" :key="item.id">{{ item.name }} ¥{{ (item.amountCents / 100).toFixed(2) }}{{ item.excludeFromCommission ? ' · 不参与分润' : '' }}</view>
      <view v-if="refund.reason">{{ refund.reason }}</view>
      <template v-if="capabilities?.canReview && refund.status === 'pending'">
        <button class="action action-success" size="mini" :disabled="busy" @tap="prepareReview(refund, 'approve')">通过审核</button>
        <button class="action action-danger" size="mini" :disabled="busy" @tap="prepareReview(refund, 'reject')">驳回审核</button>
      </template>
      <button class="action" v-if="canQueryChannel(refund)" size="mini" :disabled="busy" @tap="queryRefund(refund)">查询渠道进度</button>
    </view>
    <view v-if="capabilities?.canView && !busy && !refunds.length">暂无退款单</view>
    <view v-if="pagination.pages > 1">
      <button class="action" size="mini" :disabled="busy || pagination.current <= 1" @tap="loadList(pagination.current - 1)">上一页</button>
      <text>第 {{ pagination.current }} / {{ pagination.pages }} 页</text>
      <button class="action" size="mini" :disabled="busy || pagination.current >= pagination.pages" @tap="loadList(pagination.current + 1)">下一页</button>
    </view>
    <view v-if="confirmation" id="refund-confirmation" class="card">
      <view class="section-title">{{ confirmation.text }}</view>
      <view>{{ confirmation.summary }}</view>
      <input v-if="confirmation.needsBankReference" v-model="bankReference" maxlength="100" placeholder="银行退款流水号" :disabled="busy" />
      <textarea v-if="confirmation.method === 'PATCH'" v-model="remark" maxlength="300" placeholder="审核意见（选填）" :disabled="busy" />
      <input v-model="confirmText" placeholder="请输入上方确认文字" :disabled="busy" />
      <button class="action action-primary" size="mini" :disabled="busy || confirmText.trim() !== confirmation.text" @tap="submit">确认提交</button>
      <button class="action" size="mini" :disabled="busy" @tap="confirmation = null">取消</button>
    </view>
  </view>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'

const basePath = '/ops/v1/finance/refunds'
const capabilities = ref(null)
const refunds = ref([])
const pagination = ref({ current: 0, pages: 0 })
const busy = ref(false)
const error = ref('')
const orderNo = ref('')
const paymentNo = ref('')
const preview = ref(null)
const amount = ref('')
const reason = ref('')
const confirmation = ref(null)
const confirmText = ref('')
const bankReference = ref('')
const remark = ref('')
let appliedOrderNo = ''
let owner = '', revision = 0
function clearPrivateData() {
  capabilities.value = null; refunds.value = []; pagination.value = { current: 0, pages: 0 }
  confirmation.value = null; confirmText.value = bankReference.value = remark.value = ''
  preview.value = null
  paymentNo.value = amount.value = reason.value = orderNo.value = appliedOrderNo = ''
}
const statuses = { pending: '待审核', approved: '已审核', submitting: '渠道提交中', processing: '退款处理中', succeeded: '退款成功', failed: '退款失败', rejected: '已驳回', cancelled: '已取消' }

async function run(operation) {
  if (busy.value || !requireSession() || !owner || owner !== getSessionAccountId()) return
  const version = revision
  const active = () => version === revision && owner === getSessionAccountId()
  busy.value = true
  error.value = ''
  try { await operation(active) } catch (cause) {
    if (!active()) return
    if ([401, 403].includes(cause.statusCode)) clearPrivateData()
    error.value = cause.message
  } finally { if (active()) busy.value = false }
}

async function fetchList(page, active, query = appliedOrderNo) {
  if (!capabilities.value?.canView) return
  const data = await request(basePath, { data: { orderNo: query, page, pageSize: 20 } })
  if (!active()) return
  appliedOrderNo = query
  refunds.value = data.refunds
  pagination.value = data.pagination
}

function loadList(page, search = false) { return run(active => fetchList(page, active, search ? orderNo.value.trim() : appliedOrderNo)) }
function load() {
  revision++; busy.value = false; owner = getSessionAccountId(); clearPrivateData()
  return run(async active => {
    const permissions = await request(`${basePath}/capabilities`)
    if (!active()) return
    capabilities.value = permissions
    if (!capabilities.value.canView && !capabilities.value.canCreate && !capabilities.value.canReview) {
      error.value = '当前账号没有平台退款权限'
      return
    }
    await fetchList(1, active)
  })
}

function startConfirmation(value) {
  confirmText.value = ''
  bankReference.value = ''
  remark.value = ''
  error.value = ''
  confirmation.value = value
  nextTick(() => uni.pageScrollTo({ selector: '#refund-confirmation' }))
}

function loadRefundPreview() {
  return run(async active => {
    if (!capabilities.value?.canCreate || !paymentNo.value.trim()) return
    const number = paymentNo.value.trim()
    preview.value = null; confirmation.value = null
    const data = await request(`${basePath}/preview`, { data: { paymentNo: number } })
    if (!active() || paymentNo.value.trim() !== number) return
    preview.value = { ...data, feeItems: data.feeItems.map(item => ({ ...item, refundAmount: '' })) }
  })
}

function cents(value) {
  const text = String(value).trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN
  const [yuan, fraction = ''] = text.split('.')
  const valueInCents = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(valueInCents) ? valueInCents : NaN
}

function createRefund() {
  if (!capabilities.value?.canCreate || owner !== getSessionAccountId()) return
  const value = cents(amount.value)
  if (!paymentNo.value.trim() || !reason.value.trim() || !(value > 0)) {
    error.value = '请填写支付单号、有效退款金额和退款原因'
    return
  }
  if (preview.value?.paymentNo !== paymentNo.value.trim()) { error.value = '请先核对原支付单'; return }
  if (value > preview.value.remainingCents) { error.value = '退款金额超过该支付单剩余可退款金额'; return }
  const feeItems = []
  for (const item of preview.value.feeItems) {
    const refundCents = item.refundAmount === '' ? 0 : cents(item.refundAmount)
    if (!Number.isSafeInteger(refundCents) || refundCents < 0 || refundCents > item.remainingCents) {
      error.value = `请核对${item.name}退款金额`; return
    }
    if (refundCents > 0) feeItems.push({ id: item.id, name: item.name, feeType: item.feeType,
      amountCents: refundCents, excludeFromCommission: item.excludeFromCommission })
  }
  if (preview.value.feeItems.length && feeItems.reduce((sum, item) => sum + item.amountCents, 0) !== value) {
    error.value = '收费项退款合计必须等于退款金额'; return
  }
  const yuan = (value / 100).toFixed(2)
  const feeSummary = feeItems.map(item => `${item.name} ¥${(item.amountCents / 100).toFixed(2)}`).join('、')
  startConfirmation({ method: 'POST', path: basePath, text: capabilities.value.confirmationText.create,
    summary: `支付单 ${paymentNo.value.trim()} · ¥${yuan}${feeSummary ? ` · ${feeSummary}` : ''}`,
    data: { paymentNo: paymentNo.value.trim(), amount: value / 100, reason: reason.value.trim(), ...(feeItems.length ? { feeItems } : {}) } })
}

function prepareReview(refund, action) {
  if (!capabilities.value?.canReview || owner !== getSessionAccountId()) return
  startConfirmation({ method: 'PATCH', path: `${basePath}/${encodeURIComponent(refund.id)}/review`,
    text: capabilities.value.confirmationText[action], summary: `退款单 ${refund.refundNo} · ¥${refund.amount.toFixed(2)}`,
    needsBankReference: action === 'approve' && refund.paymentMethod === 'bank_transfer', data: { action } })
}

function submit() {
  return run(async active => {
    const pending = confirmation.value
    if (!pending || confirmText.value.trim() !== pending.text || !(pending.method === 'POST' ? capabilities.value?.canCreate : capabilities.value?.canReview)) return
    if (pending.needsBankReference && !bankReference.value.trim()) {
      error.value = '请填写银行退款流水号'
      return
    }
    if (pending.method === 'POST' && paymentNo.value.trim() !== pending.data.paymentNo) {
      confirmation.value = null
      error.value = '支付单号已更改，请重新核对和确认'
      return
    }
    await request(pending.path, { method: pending.method, data: { ...pending.data,
      secondConfirmText: confirmText.value.trim(),
      ...(remark.value.trim() ? { remark: remark.value.trim() } : {}),
      ...(bankReference.value.trim() ? { bankRefundReference: bankReference.value.trim() } : {}),
    } })
    if (!active()) return
    confirmation.value = null
    if (pending.method === 'POST') { paymentNo.value = amount.value = reason.value = ''; preview.value = null }
    uni.showToast({ title: '操作已提交', icon: 'success' })
    await fetchList(1, active)
  })
}

function canQueryChannel(refund) {
  return !!(capabilities.value?.canReview && refund.id && ['wechat', 'alipay'].includes(refund.provider) && ['processing', 'failed'].includes(refund.status))
}
function queryRefund(refund) {
  if (!canQueryChannel(refund)) return
  return run(async active => {
    await request(`${basePath}/${encodeURIComponent(refund.id)}/query`, { method: 'POST' })
    if (active()) await fetchList(pagination.value.current || 1, active)
  })
}

onShow(load)
onUnload(() => { revision++; clearPrivateData() })
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./finance-direction-b.css"></style>
