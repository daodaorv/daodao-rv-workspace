<template>
  <view class="direction-b-screen aftersale-fee-grid">
    <view class="aftersale-fee-title">{{ titles[mode] }} · {{ row.settlementNo || row.expenseNo || row.reportNo }}</view>
    <template v-if="mode === 'expense'">
      <picker class="aftersale-fee-field aftersale-fee-picker" :range="expenseTypes" range-key="label" @change="index = Number($event.detail.value)"
        ><view>费用类型：{{ expenseTypes[index].label }}</view></picker
      >
      <input class="aftersale-fee-field" v-model.trim="vendor" placeholder="供应商名称" maxlength="120" /><input class="aftersale-fee-field"
        v-model.trim="invoice"
        placeholder="发票号码（选填）"
        maxlength="120"
      />
    </template>
    <template v-if="['expense', 'settlement', 'payment'].includes(mode)">
      <input class="aftersale-fee-field"
        v-model="amount"
        type="digit"
        :placeholder="mode === 'payment' ? '已付金额（元）' : '金额（元）'"
      />
      <input class="aftersale-fee-field" v-if="mode !== 'payment'" v-model="tax" type="digit" placeholder="税额（元）" />
    </template>
    <template v-if="mode === 'settlement'">
      <input class="aftersale-fee-field" v-model.trim="payee" placeholder="收款户名（选填）" /><input class="aftersale-fee-field"
        v-model.trim="bank"
        placeholder="开户银行（选填）"
      /><input class="aftersale-fee-field" v-model.trim="accountNo" placeholder="收款账号（选填）" />
      <picker class="aftersale-fee-field aftersale-fee-picker" mode="date" :value="date" @change="date = $event.detail.value"
        ><view>计划付款日期：{{ date || '选填' }}</view></picker
      >
    </template>
    <template v-if="mode === 'payment'">
      <input class="aftersale-fee-field" v-model.trim="method" placeholder="实际付款方式" /><input class="aftersale-fee-field"
        v-model.trim="reference"
        placeholder="实际付款流水号"
      />
    </template>
    <picker class="aftersale-fee-field aftersale-fee-picker"
      v-if="mode === 'review' || mode === 'tax'"
      :range="options"
      range-key="label"
      @change="index = Number($event.detail.value)"
      ><view>{{ options[index].label }} ▾</view></picker
    >
    <button class="action aftersale-fee-secondary aftersale-fee-file" v-if="['invoice', 'tax', 'payment'].includes(mode)" size="mini" :disabled="busy" @tap="pick">
      {{ file ? file.name : mode === 'payment' ? '选择付款凭证' : '选择 PDF 凭证' }}
    </button>
    <textarea class="aftersale-fee-field" v-if="mode !== 'invoice'" v-model.trim="remark" placeholder="办理说明" maxlength="300" />
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action aftersale-fee-secondary" size="mini" :disabled="busy" @tap="emit('close')">返回</button
    ><button class="action" :class="mode === 'cancel' ? 'aftersale-fee-danger' : 'action-primary'" size="mini" :disabled="busy" @tap="save">{{ titles[mode] }}</button>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { request, uploadPhoto, requireSession } from '../utils/api.js'
const props = defineProps({ row: { type: Object, required: true }, mode: { type: String, required: true } })
const emit = defineEmits(['saved', 'close'])
const titles = {
  expense: '登记异常费用',
  invoice: '上传费用票据',
  review: '审核费用',
  tax: '提交税票核验',
  settlement: '生成供应商应付',
  confirm: '确认应付',
  cancel: '取消应付',
  payment: '登记实际付款'
}
const choices = (map) => Object.entries(map).map(([value, label]) => ({ value, label }))
const expenseTypes = choices({
  repair_invoice: '维修发票',
  repair_quote: '维修报价',
  cleaning_invoice: '清洁发票',
  inspection_report: '检测报告',
  other: '其他'
})
const reviews = choices({ approve: '审核通过', reject: '驳回费用' }),
  taxStates = choices({ valid: '税票有效', invalid: '税票异常', not_applicable: '无需税票' })
const options = computed(() => (props.mode === 'review' ? reviews : taxStates))
const amount = ref(String(props.row.payableAmount ?? props.row.amount ?? '')),
  tax = ref(String(props.row.taxAmount ?? '0'))
const index = ref(0),
  vendor = ref(''),
  invoice = ref(''),
  payee = ref(''),
  bank = ref(''),
  accountNo = ref(''),
  date = ref(''),
  method = ref(''),
  reference = ref(''),
  remark = ref('')
const file = ref(null),
  busy = ref(false),
  error = ref('')
const base = '/ops/v1/orders/incidents/'
async function pick() {
  const extension = props.mode === 'payment' ? ['jpg', 'jpeg', 'png', 'pdf'] : ['pdf']
  const chosen = await new Promise((resolve) =>
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension,
      success: (r) => resolve(r.tempFiles[0]),
      fail: () => resolve(null)
    })
  )
  if (!chosen) return
  if (chosen.size > 20 * 1024 * 1024) {
    error.value = '凭证须小于或等于 20 MB'
    return
  }
  file.value = chosen
  error.value = ''
}
function yuan(text, positive) {
  if (!/^\d+(\.\d{1,2})?$/.test(text) || (positive && Number(text) <= 0))
    throw Error('金额须为有效元金额，最多两位小数')
  return Number(text)
}
async function save() {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    const id = encodeURIComponent(props.row.id),
      expense = base + 'expenses/' + id,
      settlement = base + 'vendor-settlements/' + id
    let path = '',
      verb = 'PATCH',
      data = {},
      attachment = ''
    switch (props.mode) {
      case 'expense':
        if (!vendor.value) throw Error('请填写供应商名称')
        path = base + id + '/expenses'
        verb = 'POST'
        data = {
          expenseType: expenseTypes[index.value].value,
          vendorName: vendor.value,
          invoiceNo: invoice.value,
          amount: yuan(amount.value, true),
          taxAmount: yuan(tax.value, false),
          description: remark.value
        }
        break
      case 'invoice':
        if (!file.value) throw Error('请选择费用票据 PDF')
        attachment = expense + '/assets/upload?purpose=invoice'
        break
      case 'review':
        path = expense + '/review'
        data = { action: reviews[index.value].value, remark: remark.value }
        break
      case 'tax':
        if (taxStates[index.value].value === 'valid' && !props.row.invoiceNo)
          throw Error('缺少发票号码，无法核验有效')
        path = expense + '/tax-validation'
        data = {
          status: taxStates[index.value].value,
          remark: remark.value,
          taxValidationAssetIds: [...(props.row.taxValidationAssetIds || [])]
        }
        if (file.value) attachment = expense + '/assets/upload?purpose=evidence'
        break
      case 'settlement':
        path = expense + '/vendor-settlement'
        verb = 'POST'
        data = {
          payableAmount: yuan(amount.value, true),
          taxAmount: yuan(tax.value, false),
          payeeAccountName: payee.value,
          payeeBankName: bank.value,
          payeeAccountNo: accountNo.value,
          plannedPayAt: date.value || undefined,
          settlementRemark: remark.value,
          status: 'pending'
        }
        break
      case 'payment':
        if (!reference.value || !method.value || !file.value)
          throw Error('请填写实际付款方式、流水号并选择凭证')
        path = settlement + '/payment-proof'
        data = {
          paidAmount: yuan(amount.value, true),
          paymentMethod: method.value,
          paymentReferenceNo: reference.value,
          paymentRemark: remark.value
        }
        attachment = settlement + '/assets/upload?purpose=transfer-proof'
        break
      case 'confirm':
      case 'cancel':
        path = settlement + '/status'
        data = { status: props.mode === 'confirm' ? 'confirmed' : 'cancelled', remark: remark.value }
        break
      default:
        throw Error('操作已失效，请重新打开')
    }
    const confirmed = await new Promise((resolve) =>
      uni.showModal({
        title: titles[props.mode],
        content: [
          props.row.settlementNo || props.row.expenseNo || props.row.reportNo,
          props.mode === 'payment' ? `${amount.value} 元 · ${reference.value}` : '请核对本次办理信息'
        ].join('\n'),
        success: (r) => resolve(r.confirm),
        fail: () => resolve(false)
      })
    )
    if (!confirmed) return
    if (attachment) {
      const asset = await uploadPhoto(attachment, file.value.path, '凭证上传失败，请重试')
      if (props.mode === 'tax') data.taxValidationAssetIds.push(asset.id)
      if (props.mode === 'payment') data.paymentProofAssetIds = [asset.id]
    }
    if (path) await request(path, { method: verb, data })
    uni.showToast({ title: '已保存', icon: 'success' })
    emit('saved')
  } catch (cause) {
    error.value = cause.message || '办理失败，请核对当前状态'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped src="../styles/aftersale-ledger-direction-b.css"></style>
