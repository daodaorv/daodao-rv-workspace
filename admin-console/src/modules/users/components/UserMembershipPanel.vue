<template>
  <section class="membership-panel" aria-label="会员与权益">
    <div class="panel-heading"><h3>会员与权益</h3><div class="entitlement-actions"><el-button v-if="canGrant" type="primary" :disabled="loading || busy" @click="openGrant">后台授予会员</el-button><el-button v-if="canView" :disabled="loading || busy" @click="load(1)">刷新会员信息</el-button></div></div>
    <el-alert v-if="!canView" title="暂无会员权益查看权限" type="info" :closable="false" />
    <div v-else-if="loading" aria-busy="true" aria-label="正在加载会员信息"><el-skeleton :rows="5" animated /></div>
    <div v-else-if="error" role="alert"><el-alert :title="error" type="error" :closable="false" /><el-button @click="load(page)">重试</el-button></div>
    <template v-else-if="summary">
      <div class="membership-overview">
        <div><span>当前套餐</span><strong>{{ summary.membership?.packageName || (summary.membership ? '会员套餐' : '普通用户') }}</strong></div>
        <div><span>有效期</span><strong>{{ summary.membership ? formatDate(summary.membership.endDate) : '暂无会员期限' }}</strong></div>
        <div><span>有效权益</span><strong>{{ summary.summary.activeCount }}</strong></div>
        <div><span>即将过期</span><strong>{{ summary.summary.expiringCount }}</strong></div>
      </div>
      <p v-if="!summary.membership" class="muted">当前用户暂无会员套餐</p>
      <el-alert v-else-if="summary.membership.status === 'EXPIRED'" title="会员已过期，历史权益以各自有效期和状态为准" type="warning" :closable="false" />
      <p class="muted">已过期 {{ summary.summary.expiredCount }} · 冻结或预占 {{ summary.summary.frozenCount }} · 异常 {{ summary.summary.abnormalCount }}</p>
      <p v-if="!summary.entitlements.length" class="empty">暂无会员权益</p>
      <article v-for="right in summary.entitlements" :key="right.id" class="entitlement-card">
        <div class="panel-heading"><strong>{{ right.benefitName }}</strong><el-tag>{{ statusLabel(right.status) }}</el-tag></div>
        <p>{{ typeLabel(right.benefitType) }} · {{ right.sourcePackageName || '人工发放' }}</p>
        <p>剩余 {{ right.remainingQuantity }} / {{ right.totalQuantity }} · 已用 {{ right.usedQuantity }} · 预占 {{ right.reservedQuantity }}</p>
        <p class="muted">有效期：{{ formatDate(right.validFrom) }} 至 {{ formatDate(right.expiresAt) }}</p>
        <div class="entitlement-actions">
          <el-button v-for="action in visibleActions" :key="action.key" :type="action.key === 'revoke' ? 'danger' : 'primary'"
            :disabled="busy || !available(right, action.key)" @click="open(right, action.key)">{{ action.label }}</el-button>
        </div>
      </article>
      <div class="panel-heading"><h4>最近权益事件</h4><span class="muted">共 {{ summary.eventsPagination.total }} 条</span></div>
      <p v-if="!summary.recentEvents.length" class="empty">暂无权益事件</p>
      <ol v-else class="event-list"><li v-for="event in summary.recentEvents" :key="event.id">
        <strong>{{ event.benefitName }} · {{ eventLabel(event.action) }}</strong><span>{{ event.quantity ?? '-' }} 次 · {{ formatDate(event.createdAt) }}</span><p>{{ event.reason }}</p>
      </li></ol>
      <div v-if="summary.eventsPagination.pages > 1" class="entitlement-actions">
        <el-button :disabled="page <= 1 || busy" @click="load(page - 1)">上一页</el-button><span>第 {{ page }} / {{ summary.eventsPagination.pages }} 页</span>
        <el-button :disabled="page >= summary.eventsPagination.pages || busy" @click="load(page + 1)">下一页</el-button>
      </div>
    </template>
    <el-dialog v-model="dialog" append-to-body width="min(440px, calc(100vw - 24px))" :title="`${actionLabel}会员权益`" :close-on-click-modal="!busy" :close-on-press-escape="!busy" :show-close="!busy">
      <template v-if="target">
        <p>{{ target.benefitName }} · {{ statusLabel(target.status) }}</p><p>目标账号：{{ accountId }}</p>
        <p>当前剩余：{{ target.remainingQuantity }}，预占：{{ target.reservedQuantity }}</p>
        <el-form label-position="top">
          <el-form-item v-if="action === 'consume'" label="消耗次数"><el-input-number v-model="quantity" :min="1" :max="target.remainingQuantity" :disabled="busy" /></el-form-item>
          <p v-if="action === 'consume'">消耗后剩余：{{ target.remainingQuantity - quantity }}</p>
          <p v-else-if="action === 'freeze'">冻结后暂停使用此项权益，预占记录保留。</p>
          <p v-else>撤销后剩余次数清零，此操作不能直接恢复。</p>
          <el-form-item label="操作原因"><el-input v-model="reason" type="textarea" aria-label="操作原因" :maxlength="120" :disabled="busy" /></el-form-item>
        </el-form>
        <p class="muted">操作将记录管理员身份、原因和权益事件，请核对影响。</p>
        <el-alert v-if="actionError" :title="actionError" type="error" :closable="false" />
      </template>
      <template #footer><el-button :disabled="busy" @click="dialog = false">取消</el-button><el-button :type="action === 'revoke' ? 'danger' : 'primary'" :loading="busy" @click="submit">确认{{ actionLabel }}</el-button></template>
    </el-dialog>
    <el-dialog v-model="grantDialog" append-to-body width="min(440px, calc(100vw - 24px))" title="后台授予会员" :close-on-click-modal="!busy" :close-on-press-escape="!busy">
      <el-form label-position="top"><el-form-item label="会员套餐"><el-select v-model="grantPackageId" placeholder="选择已配置的会员套餐" style="width: 100%" :disabled="busy"><el-option v-for="item in grantPackages" :key="item.id" :label="`${item.name}（¥${(item.price / 100).toFixed(2)} / ${item.durationMonths}个月）`" :value="item.id" /></el-select></el-form-item><el-form-item label="授予原因"><el-input v-model="grantReason" type="textarea" :maxlength="300" :disabled="busy" /></el-form-item></el-form>
      <el-alert v-if="grantError" :title="grantError" type="error" :closable="false" />
      <template #footer><el-button :disabled="busy" @click="grantDialog = false">取消</el-button><el-button type="primary" :loading="busy" @click="submitGrant">确认授予</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElMessageBox, ElSkeleton, ElTag } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { fetchAdminUserMembershipSummary } from '@/api/users'
import { consumeAdminMembershipEntitlement, fetchAdminMembershipPackages, freezeAdminMembershipEntitlement, grantAdminMembership, revokeAdminMembershipEntitlement } from '@/api/membership'
import type { AdminUserMembershipSummaryPayload } from '@/api/types/users'
import type { AdminMembershipPackageRecord } from '@/api/types/membership'

const props = defineProps<{ accountId: string }>()
type Right = AdminUserMembershipSummaryPayload['entitlements'][number]
type Action = 'consume' | 'freeze' | 'revoke'
const auth = useAuthStore()
const canView = computed(() => auth.hasPermission('membership.entitlements.view'))
const canGrant = computed(() => auth.hasPermission('membership.packages.manage'))
const can = (action: Action) => canView.value && auth.hasPermission(`membership.entitlements.${action}`)
const actions = [{ key: 'consume', label: '消耗' }, { key: 'freeze', label: '冻结' }, { key: 'revoke', label: '撤销' }] as const
const visibleActions = computed(() => actions.filter(item => can(item.key)))
const summary = ref<AdminUserMembershipSummaryPayload | null>(null)
const loading = ref(false)
const error = ref('')
const page = ref(1)
const busy = ref(false)
const dialog = ref(false)
const target = ref<Right | null>(null)
const action = ref<Action>('consume')
const quantity = ref(1)
const reason = ref('')
const actionError = ref('')
const grantDialog = ref(false)
const grantPackageId = ref('')
const grantPackages = ref<AdminMembershipPackageRecord[]>([])
const grantReason = ref('后台人工授予会员')
const grantError = ref('')
let key = ''
let requestVersion = 0
let disposed = false
const actionLabel = computed(() => actions.find(item => item.key === action.value)!.label)
const statusLabel = (status: string) => ({ active: '可用', reserved: '业务预占', consumed: '已用完', frozen: '已冻结', revoked: '已撤销', expired: '已过期', needs_manual_review: '待人工复核' })[status] || '状态异常'
const eventLabel = (event: string) => ({ issue: '发放', reserve: '预占', consume: '消耗', release: '释放', restore: '返还', freeze: '冻结', revoke: '撤销', expire: '过期' })[event] || '权益变更'
const typeLabel = (type: string) => ({ DISCOUNT: '租金折扣', COUPON: '优惠券', FREE_SERVICE: '免费服务', DEPOSIT_WAIVER: '押金减免', PRIORITY_BOOKING: '优先预约', DEDICATED_SUPPORT: '专属客服' })[type] || '其他权益'
function formatDate(value?: string | null) { return value ? new Date(value).toLocaleDateString('zh-CN') : '长期有效' }
function available(right: Right, operation: Action) {
  if (right.accountId !== props.accountId || !Number.isInteger(right.version)) return false
  if (right.expiresAt && new Date(right.expiresAt).getTime() <= Date.now()) return false
  if (new Date(right.validFrom).getTime() > Date.now()) return false
  if (operation === 'consume') return ['active', 'reserved'].includes(right.status) && right.remainingQuantity > 0
  if (operation === 'freeze') return ['active', 'reserved'].includes(right.status)
  return ['active', 'frozen', 'consumed'].includes(right.status) && right.reservedQuantity === 0
}
async function load(nextPage = 1) {
  if (disposed) return
  const version = ++requestVersion
  if (!canView.value || !props.accountId) { summary.value = null; loading.value = false; return }
  const account = props.accountId
  loading.value = true; error.value = ''; summary.value = null
  try {
    const result = await fetchAdminUserMembershipSummary(account, { eventPage: nextPage })
    if (version !== requestVersion || account !== props.accountId || !canView.value) return
    if (result.account.id !== account) throw new Error('会员信息与当前用户不一致，请重新加载')
    summary.value = result; page.value = nextPage
  } catch (failure) {
    if (version === requestVersion) error.value = failure instanceof Error ? failure.message : '会员信息加载失败，请重试'
  } finally { if (version === requestVersion) loading.value = false }
}
function open(right: Right, operation: Action) {
  if (!can(operation) || busy.value || !available(right, operation)) return
  target.value = right; action.value = operation; quantity.value = 1; reason.value = ''; actionError.value = ''
  key = crypto.randomUUID(); dialog.value = true
}
async function openGrant() { if (!canGrant.value) return; grantError.value = ''; try { const result = await fetchAdminMembershipPackages({ status: 'active' }); grantPackages.value = result.packages ?? []; grantPackageId.value = grantPackages.value[0]?.id ?? ''; grantReason.value = '后台人工授予会员'; grantDialog.value = true } catch (failure) { grantError.value = failure instanceof Error ? failure.message : '会员套餐加载失败' } }
async function submitGrant() {
  if (!grantPackageId.value.trim() || !grantReason.value.trim()) { grantError.value = '请填写套餐 ID 和授予原因'; return }
  busy.value = true; grantError.value = ''
  try { await grantAdminMembership({ accountId: props.accountId, packageId: grantPackageId.value, reason: grantReason.value, idempotencyKey: crypto.randomUUID() }); grantDialog.value = false; ElMessage.success('会员已授予'); await load(1) }
  catch (failure) { grantError.value = failure instanceof Error ? failure.message : '会员授予失败' }
  finally { busy.value = false }
}
async function submit() {
  if (busy.value || !target.value || !can(action.value) || !available(target.value, action.value)) return
  if (!reason.value.trim()) { actionError.value = '请填写操作原因'; return }
  if (action.value === 'consume' && (!Number.isInteger(quantity.value) || quantity.value < 1 || quantity.value > target.value.remainingQuantity)) { actionError.value = '请输入有效的消耗次数'; return }
  busy.value = true; actionError.value = ''
  const account = props.accountId
  try {
    if (action.value === 'revoke') {
      try { await ElMessageBox.confirm(`将撤销「${target.value.benefitName}」并清零剩余次数，请再次确认。`, '确认撤销会员权益', { type: 'warning', confirmButtonText: '确认撤销', cancelButtonText: '保留权益' }) }
      catch { return }
    }
    if (account !== props.accountId || !target.value || !can(action.value)) return
    const input = { accountId: account, expectedVersion: target.value.version, idempotencyKey: key, reason: reason.value.trim() }
    if (action.value === 'consume') await consumeAdminMembershipEntitlement(target.value.id, { ...input, quantity: quantity.value })
    else if (action.value === 'freeze') await freezeAdminMembershipEntitlement(target.value.id, input)
    else await revokeAdminMembershipEntitlement(target.value.id, input)
    if (disposed || account !== props.accountId) return
    dialog.value = false; ElMessage.success('会员权益已更新'); await load(1)
  } catch (failure) { actionError.value = failure instanceof Error ? failure.message : '权益操作失败，请刷新后重试' }
  finally { busy.value = false }
}
watch([() => props.accountId, canView], () => { dialog.value = false; target.value = null; void load(1) }, { immediate: true })
onBeforeUnmount(() => { disposed = true; requestVersion += 1 })
</script>

<style scoped>
.membership-panel { display: grid; gap: 12px; min-width: 0; border: 1px solid var(--dd-line, #ddd); border-radius: 12px; padding: 14px; }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
h3, h4, p { margin: 0; }
.membership-overview { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.membership-overview > div { display: grid; gap: 6px; padding: 10px; background: #f5f7fa; border-radius: 8px; }
.membership-panel p, strong, span { overflow-wrap: anywhere; }
.entitlement-card { display: grid; gap: 8px; padding: 12px; border: 1px solid #e4e7ed; border-radius: 10px; min-width: 0; }
.entitlement-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.entitlement-actions :deep(.el-button) { margin-left: 0; }
.muted, .membership-overview span { color: #606266; font-size: 12px; }
.empty { padding: 16px 0; color: #606266; text-align: center; }
.event-list { margin: 0; padding-left: 20px; display: grid; gap: 12px; }
.event-list li { display: grid; gap: 4px; overflow-wrap: anywhere; }
@media (max-width: 480px) { .membership-panel { padding: 10px; } .membership-overview { grid-template-columns: minmax(0, 1fr); } }
</style>
