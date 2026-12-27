<template>
  <view class="ledger">
    <view>已缴 {{ money(pool.paidAmount) }} · 余额 {{ money(pool.remainingAmount) }}</view>
    <view>代付授权：{{ authorizationLabel(pool.authorizationStatus) }}</view>
    <view v-if="pool.manualReview" class="warn">需人工复核或处置，请联系工作人员。</view>
    <view v-if="pool.authorizationStatus === 'pending_review'" class="warn">待复核不扣款，执行前重验。</view>
    <view v-for="(reason, i) in pool.settlementBlockers" :key="i" class="warn">暂不可结清：{{ reason }}</view>
    <view v-if="!owner">仅主单归属账号本人可自付或签发授权。</view>
    <view v-if="can('pay-wallet') || can('authorize')">
      <input v-model="password" :password="true" type="text" :maxlength="6" :disabled="locked" placeholder="请输入六位支付密码" />
    </view>
    <button v-for="action in actions" :key="action" :disabled="locked" :loading="pending === action" @tap="submit(action)">{{ labels[action] }}</button>
    <view v-if="notice" class="warn" role="alert">{{ notice }}</view>
    <button v-if="stale" :disabled="busy" @tap="emit('refresh')">刷新后重新确认</button>
  </view>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { writeEnterpriseGuarantee } from '@/api/enterprise'
import { getCurrentUser } from '@/utils/auth'
import { authorizationLabel, money, permitted, retryKeys, type GuaranteeLedger } from '../../../mobile-admin/utils/enterprise-guarantee'
const props = defineProps<{ pool: GuaranteeLedger; accountId: string; busy: boolean }>()
const emit = defineEmits<{ refresh: []; pending: [boolean] }>()
const labels = { 'pay-wallet': '本人钱包支付', authorize: '授权本单代付', revoke: '撤销代付授权' }
type Action = keyof typeof labels
const password = ref(''), notice = ref(''), pending = ref('')
const keys = retryKeys(), stale = ref(false)
const owner = computed(() => !!props.accountId && props.accountId === getCurrentUser()?.id)
const can = (action: Action) => owner.value && permitted(props.pool, action, 'owner')
const actions = computed(() => (Object.keys(labels) as Action[]).filter(can))
const locked = computed(() => !!pending.value || props.busy || stale.value)
watch(() => props.pool, () => { stale.value = false; password.value = '' })
async function submit(action: Action) {
  if (locked.value || !can(action)) return
  const pool = props.pool
  if (action !== 'revoke' && !/^\d{6}$/.test(password.value)) {
    notice.value = '请输入六位数字支付密码。'
    return
  }
  pending.value = action
  emit('pending', true)
  try {
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: labels[action], content: `确认${labels[action]} ${money(pool.amount)}？${action === 'authorize' ? '授权仅限本主单。' : action === 'pay-wallet' ? '本人自付无需复核，将一次实扣充值本金。' : ''}`,
      success: result => resolve(result.confirm), fail: () => resolve(false)
    }))
    if (!confirmed || props.pool !== pool || getCurrentUser()?.id !== props.accountId || !can(action)) return
    const fields = { version: pool.version, amount: pool.amount, authorizationId: pool.authorizationId }
    const common = { version: pool.version, idempotencyKey: keys.forRequest(pool.id, action, fields) }
    await writeEnterpriseGuarantee(pool.id, action === 'revoke'
      ? { action, data: { ...common, authorizationId: pool.authorizationId! } }
      : { action, data: { ...common, confirmedAmount: pool.amount, paymentPassword: password.value } })
    notice.value = '已提交，请核对最新记录。'
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status !== 409) {
      notice.value = status === 403 ? '仅主单归属账号本人可支付或授权，请核对账号。' : status && status < 500 ? '操作未完成，请核对支付密码和授权状态后重试。' : '结果未确认，原参数重试沿用原请求编号。'
      return
    }
    notice.value = '记录已变化，请核对刷新后的金额，重新确认将使用新请求编号。'
  } finally {
    password.value = ''
    pending.value = ''
    emit('pending', false)
  }
  stale.value = true
  keys.reset(pool.id, action)
  emit('refresh')
}
</script>
<style scoped>
.ledger { font-variant-numeric: tabular-nums; line-height: 1.65; margin-bottom: 24rpx; color: var(--dd-text-secondary); }
.warn { margin-top: 12rpx; padding: 16rpx; border-left: 6rpx solid var(--dd-warning); background: var(--dd-warning-soft); color: var(--dd-ink); }
button, input { margin-top: 16rpx; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); padding: 12rpx 20rpx; font-size: var(--dd-mini-body); min-height: 72rpx; }
button { color: var(--dd-nav); background: var(--dd-teal-50); }
button:not([disabled]):hover, button:not([disabled]):active { background: var(--dd-teal-100); }
button[disabled] { opacity: .55; }
input:focus, button:focus-visible { outline: 2px solid var(--dd-nav); }
</style>
