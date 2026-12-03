<template>
  <view class="screen direction-b-screen">
    <view v-if="identityError || error" class="error">{{ identityError || error }}</view>
    <view v-if="formMode && selected" class="card aftersale-fee-stack">
      <AftersaleLedgerForm
        :key="selected.id + formMode"
        :row="selected"
        :mode="formMode"
        @close="close"
        @saved="saved"
      />
    </view>
    <template v-else>
      <view class="card aftersale-fee-stack">
        <picker class="aftersale-fee-field aftersale-fee-picker" :range="tabs" range-key="title" :value="tab" @change="switchTab"
          ><view>{{ tabs[tab].title }} ▾</view></picker
        >
        <input class="aftersale-fee-field" v-model.trim="orderNo" placeholder="订单号" /><input class="aftersale-fee-field"
          v-model.trim="vendor"
          placeholder="供应商名称"
        />
        <button class="action action-primary aftersale-fee-query" size="mini" :disabled="busy" @tap="load(1)">查询</button>
      </view>
      <view v-for="r in rows" :key="r.id" class="card aftersale-fee-grid">
        <view class="aftersale-fee-title">{{ r.expenseNo }} {{ r.settlementNo || '' }} · {{ statuses[r.status] || '状态待核对' }}</view>
        <view class="support">{{ r.vendorName }} · 订单 {{ r.orderNo }}</view>
        <button class="action aftersale-fee-secondary" v-for="proof in attachments(r)" :key="proof.id" size="mini" @tap="preview(proof.id)">
          {{ proof.label }}
        </button>
        <view class="aftersale-fee-amount"
          >{{ tab ? '应付' : '费用' }} {{ tab ? r.payableAmount : r.amount }} 元 · 税额
          {{ r.taxAmount }} 元</view
        >
        <template v-if="!tab">
          <view
            >{{ r.invoiceNo || '未登记发票号码' }} · {{ taxStates[r.taxValidationStatus] || '未核验' }}</view
          >
          <view v-if="r.description">{{ r.description }}</view
          ><view v-if="r.reviewRemark">审核说明：{{ r.reviewRemark }}</view>
          <button class="action aftersale-fee-secondary" v-if="allow('expenses.create')" size="mini" @tap="open(r, 'invoice')">上传票据 PDF</button>
          <button
            class="action action-primary"
            v-if="r.status === 'pending' && allow('expenses.review')"
            size="mini"
            @tap="open(r, 'review')"
          >
            审核费用
          </button>
          <button
            class="action aftersale-fee-secondary"
            v-if="r.status === 'approved' && allow('tax_invoices.validate')"
            size="mini"
            @tap="open(r, 'tax')"
          >
            核验税票
          </button>
          <button
            class="action aftersale-fee-secondary"
            v-if="r.status === 'approved' && allow('vendor_settlements.create')"
            size="mini"
            @tap="open(r, 'settlement')"
          >
            生成供应商应付
          </button>
        </template>
        <template v-else>
          <view v-if="r.paymentReferenceNo"
            >付款流水 {{ r.paymentReferenceNo }} · 已付 {{ r.paidAmount }} 元</view
          >
          <button
            class="action action-primary"
            v-if="r.status === 'pending' && allow('vendor_settlements.manage')"
            size="mini"
            @tap="open(r, 'confirm')"
          >
            确认应付
          </button>
          <button
            class="action aftersale-fee-secondary"
            v-if="r.status === 'confirmed' && allow('vendor_payments.proof')"
            size="mini"
            @tap="open(r, 'payment')"
          >
            登记付款凭证
          </button>
          <button
            class="action aftersale-fee-danger"
            v-if="['pending', 'confirmed'].includes(r.status) && allow('vendor_settlements.manage')"
            size="mini"
            @tap="open(r, 'cancel')"
          >
            取消应付
          </button>
        </template>
      </view>
      <view v-if="!busy && !error && !rows.length" class="support aftersale-fee-empty">暂无符合条件的记录</view>
      <button class="action aftersale-fee-secondary" v-if="page < pages" :disabled="busy" @tap="load(page + 1)">加载更多</button>
    </template>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import AftersaleLedgerForm from '../../components/AftersaleLedgerForm.vue'
import { downloadPhoto, getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
const { identity, identityError } = useStaffIdentity()
const allow = (key) =>
  identity.value?.permissions.includes('orders.aftersale.' + key) &&
  (identity.value.isPlatform || (key === 'expenses.create' && identity.value.hasStore))
const tabs = [
  { title: '异常费用凭证', key: 'expenses' },
  { title: '供应商应付', key: 'vendor-settlements' }
]
const statuses = {
  pending: '待办理',
  approved: '已通过',
  rejected: '已驳回',
  confirmed: '已确认',
  paid: '已付款',
  cancelled: '已取消'
}
const taxStates = { unchecked: '未核验', valid: '税票有效', invalid: '税票异常', not_applicable: '无需税票' }
const tab = ref(0),
  orderNo = ref(''),
  vendor = ref(''),
  incidentId = ref('')
const selected = ref(null),
  formMode = ref(''),
  rows = ref([]),
  page = ref(0),
  pages = ref(0),
  busy = ref(false),
  error = ref('')
let revision = 0,
  actor = ''
function attachments(row) {
  const groups = tab.value
    ? [[row.assetIds, '结算附件'], [row.paymentProofAssetIds, '付款凭证']]
    : [[row.assetIds, '费用票据'], [row.taxValidationAssetIds, '税票核验凭证']]
  return groups.flatMap(([ids, label]) => (ids || []).map((id, index) => ({ id, label: `查看${label} ${index + 1}` })))
}
async function preview(id) {
  const account = getSessionAccountId()
  try {
    const filePath = await downloadPhoto('/v1/media-assets/' + encodeURIComponent(id) + '/content', '凭证读取失败，请核对查看权限')
    if (account !== getSessionAccountId()) return
    const image = await new Promise(resolve => uni.getImageInfo({ src: filePath, success: () => resolve(true), fail: () => resolve(false) }))
    if (account !== getSessionAccountId()) return
    await new Promise((resolve, reject) => {
      if (image) uni.previewImage({ urls: [filePath], success: resolve, fail: reject })
      else uni.openDocument({ filePath, fileType: 'pdf', showMenu: false, success: resolve, fail: reject })
    })
  } catch (cause) {
    if (account === getSessionAccountId()) error.value = cause.message || '无法预览该凭证'
  }
}
function open(row, mode) {
  selected.value = row
  formMode.value = mode
}
function close() {
  selected.value = null
  formMode.value = ''
}
function saved() {
  close()
  load(1)
}
function switchTab(event) {
  tab.value = Number(event.detail.value)
  load(1)
}
async function load(next) {
  const version = ++revision,
    account = getSessionAccountId()
  if (next === 1) {
    rows.value = []
    pages.value = 0
  }
  if (!requireSession()) return
  busy.value = true
  error.value = ''
  try {
    const key = tabs[tab.value].key
    const result = await request('/ops/v1/orders/incidents/' + key, {
      data: {
        page: next,
        pageSize: 20,
        incidentId: incidentId.value || undefined,
        orderNo: orderNo.value || undefined,
        vendorName: vendor.value || undefined
      }
    })
    if (version !== revision || account !== getSessionAccountId()) return
    rows.value.push(...result[tab.value ? 'settlements' : 'expenses'])
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (version === revision) error.value = cause.message
  } finally {
    if (version === revision) busy.value = false
  }
}
onLoad((query) => {
  if (query?.incidentId) {
    incidentId.value = query.incidentId
    if (query.create === '1') open({ id: query.incidentId, reportNo: query.reportNo }, 'expense')
  }
})
onShow(() => {
  const account = getSessionAccountId()
  if (actor && actor !== account) {
    close()
    incidentId.value = ''
  }
  actor = account
  load(1)
})
</script>

<style scoped src="../../styles/aftersale-ledger-direction-b.css"></style>
