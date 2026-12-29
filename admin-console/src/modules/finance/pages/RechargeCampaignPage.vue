<template>
  <div class="page recharge-campaign-page">
    <section class="toolbar"><div><p class="eyebrow">钱包运营</p><h2>充值奖励与资金台账</h2><p class="muted">奖励方案只影响发布后的新充值；已成功充值的方案快照不可修改。</p></div><div class="toolbar__actions"><el-button v-if="activeTab === 'campaigns' && canManage" type="primary" @click="openCreate">新增方案</el-button><el-button type="primary" plain :loading="loading" @click="loadActive">刷新</el-button></div></section>
    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" class="mb-12" />
    <el-tabs v-model="activeTab" @tab-change="loadActive">
      <el-tab-pane label="充值奖励方案" name="campaigns">
        <p v-if="!canManage" class="muted">当前为只读模式，仅可查看充值奖励方案。</p>
        <el-table :scrollbar-tabindex="0" v-loading="loading" :data="rows" border empty-text="暂无充值奖励方案"><el-table-column prop="name" label="方案" min-width="180" /><el-table-column label="门槛" align="right" width="120"><template #default="{ row }">{{ money(row.thresholdAmount) }}</template></el-table-column><el-table-column label="奖励" width="120"><template #default="{ row }">{{ row.rewardType === 'percentage' ? `${row.rewardAmount}%` : money(row.rewardAmount) }}</template></el-table-column><el-table-column label="生效时间" min-width="180"><template #default="{ row }">{{ formatDate(row.startsAt) }}<span v-if="row.endsAt"> 至 {{ formatDate(row.endsAt) }}</span></template></el-table-column><el-table-column label="状态" width="110"><template #default="{ row }"><el-tag :type="statusType(row.status)">{{ statusText(row.status) }}</el-tag></template></el-table-column><el-table-column label="操作" width="220" fixed="right"><template #default="{ row }"><el-button v-if="canManage && ['draft','paused'].includes(row.status)" link @click="setStatus(row, 'published')">发布</el-button><el-button v-if="canManage && row.status === 'published'" link type="warning" @click="setStatus(row, 'paused')">暂停</el-button><el-button v-if="canManage && ['published','paused'].includes(row.status)" link type="info" @click="setStatus(row, 'ended')">结束</el-button><span v-if="row.status === 'published'" class="muted">已锁定快照</span></template></el-table-column></el-table></el-tab-pane>
      <el-tab-pane label="钱包资金台账" name="ledger"><el-form inline class="filters"><el-select v-model="ledgerFilter" clearable placeholder="资金分类" @change="loadLedger"><el-option label="充值本金" value="recharge_principal" /><el-option label="充值奖励" value="recharge_bonus" /><el-option label="分润" value="commission" /></el-select><el-input v-model="accountFilter" clearable placeholder="用户账号 ID" @keyup.enter="loadLedger" /><el-button @click="loadLedger">查询</el-button></el-form><el-table :scrollbar-tabindex="0" v-loading="loading" :data="ledgerRows" border empty-text="暂无钱包资金流水"><el-table-column prop="createdAt" label="时间" min-width="170" /><el-table-column label="流水类型" width="120"><template #default="{ row }">{{ transactionTypeText(row.type) }}</template></el-table-column><el-table-column label="资金分类" width="130"><template #default="{ row }">{{ fundingText(row) }}</template></el-table-column><el-table-column label="来源" min-width="150"><template #default="{ row }">{{ sourceText(row.source) }}</template></el-table-column><el-table-column label="金额" align="right" width="120"><template #default="{ row }">{{ money(row.amount) }}</template></el-table-column><el-table-column label="余额" align="right" width="120"><template #default="{ row }">{{ money(row.balanceAfter) }}</template></el-table-column><el-table-column prop="relatedId" label="关联业务" min-width="180" /><el-table-column prop="description" label="说明" min-width="220" /></el-table></el-tab-pane>
      <el-tab-pane label="充值退款台账" name="refunds"><el-alert title="用户中心审核通过后会自动提交原路退款；此处仅用于查看充值退款记录，不能重复创建订单退款单。" type="info" :closable="false" class="mb-12" /><el-form inline class="filters"><el-select v-model="refundStatus" clearable placeholder="退款状态" @change="loadRefunds"><el-option label="待审核" value="pending" /><el-option label="处理中" value="processing" /><el-option label="已成功" value="succeeded" /><el-option label="已驳回" value="rejected" /></el-select><el-input v-model="refundPaymentNo" clearable placeholder="原充值支付单号" @keyup.enter="loadRefunds" /><el-button @click="loadRefunds">查询</el-button></el-form><el-table :scrollbar-tabindex="0" v-loading="loading" :data="refundRows" border empty-text="暂无充值退款记录"><el-table-column prop="refundNo" label="退款单号" min-width="170" /><el-table-column prop="paymentNo" label="原充值支付单" min-width="170" /><el-table-column label="原路退款本金" align="right" width="130"><template #default="{ row }">{{ money(row.amount) }}</template></el-table-column><el-table-column label="类型" width="130"><template #default>充值退款</template></el-table-column><el-table-column label="状态" width="110"><template #default="{ row }">{{ refundStatusText(row.status) }}</template></el-table-column><el-table-column prop="reason" label="原因" min-width="220" /><el-table-column prop="createdAt" label="申请时间" min-width="170" /></el-table></el-tab-pane>
    </el-tabs>
    <el-dialog v-if="canManage" v-model="visible" title="新增充值奖励方案" width="min(520px, calc(100vw - 24px))" :close-on-click-modal="false"><el-form label-position="top"><el-form-item label="方案名称" required><el-input v-model="form.name" maxlength="80" /></el-form-item><el-form-item label="充值门槛（元）" required><el-input-number v-model="form.threshold" :min="0.01" :precision="2" /></el-form-item><el-form-item label="奖励类型" required><el-select v-model="form.rewardType"><el-option label="固定金额" value="fixed" /><el-option label="百分比" value="percentage" /></el-select></el-form-item><el-form-item :label="form.rewardType === 'percentage' ? '奖励比例（%）' : '奖励金额（元）'" required><el-input-number v-model="form.reward" :min="0.01" :max="form.rewardType === 'percentage' ? 100 : undefined" :precision="2" /></el-form-item><el-form-item label="开始时间" required><el-date-picker v-model="form.startsAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" /></el-form-item><el-alert title="发布后不能修改门槛、奖励和生效时间；如需调整请新建方案。" type="warning" :closable="false" /></el-form><template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" :disabled="!canManage" @click="create">保存草稿</el-button></template></el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { fetchAdminFinanceRefunds, fetchAdminWalletTransactions } from '@/api/finance'
import type { AdminFinanceRefundRecord, AdminWalletTransactionRecord } from '@/api/types/finance'
import { request } from '@/api/http'
type Campaign = { id: string; name: string; thresholdAmount: number; rewardType: string; rewardAmount: number; status: string; startsAt?: string; endsAt?: string | null }
const auth = useAuthStore(), canManage = computed(() => auth.hasPermission('finance.wallet_campaigns.manage'))
const activeTab = ref('campaigns'), loading = ref(false), saving = ref(false), visible = ref(false), errorMessage = ref('')
const rows = ref<Campaign[]>([]), ledgerRows = ref<AdminWalletTransactionRecord[]>([]), refundRows = ref<AdminFinanceRefundRecord[]>([]), ledgerFilter = ref(''), accountFilter = ref(''), refundStatus = ref(''), refundPaymentNo = ref('')
const form = reactive({ name: '', threshold: 1000, rewardType: 'fixed', reward: 300, startsAt: new Date().toISOString() })
const money = (cents: number | null | undefined) => `¥${(Number(cents || 0) / 100).toFixed(2)}`
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '--'
const statusText = (value: string) => ({ draft: '草稿', published: '已发布', paused: '已暂停', ended: '已结束' }[value] || value)
const statusType = (value: string) => value === 'published' ? 'success' : value === 'ended' ? 'info' : value === 'paused' ? 'warning' : 'primary'
const fundingText = (row: AdminWalletTransactionRecord) => ({ recharge_principal: '充值本金', recharge_bonus: '充值奖励', commission: '分润' }[String((row as unknown as { fundingType?: string }).fundingType || row.source)] || '其他资金')
const transactionTypeText = (value: unknown) => ({ INCOME: '收入', EXPENSE: '支出' }[String(value)] || '其他')
const sourceText = (value: unknown) => ({ RECHARGE: '钱包充值', RECHARGE_ADMIN: '后台充值', RECHARGE_REFUND: '充值退款', RECHARGE_REVERSAL: '充值冲正', COMMISSION: '分润入账', INVITE_REWARD: '邀请奖励', HOSTING_INCOME: '托管收益' }[String(value)] || '其他来源')
const refundStatusText = (value: unknown) => ({ pending: '待审核', PENDING_REVIEW: '待审核', approved: '已同意', APPROVED: '已同意', processing: '处理中', PROCESSING: '处理中', succeeded: '已成功', SUCCEEDED: '已成功', rejected: '已拒绝', REJECTED: '已拒绝', CLOSED: '已关闭' }[String(value)] || '待核查')
async function loadCampaigns() { rows.value = await request<Campaign[]>('/admin/v1/finance/wallet-recharge-campaigns') }
async function loadLedger() { ledgerRows.value = (await fetchAdminWalletTransactions({ fundingType: (ledgerFilter.value || undefined) as 'recharge_principal' | 'recharge_bonus' | 'commission' | undefined, accountId: accountFilter.value || undefined, page: 1, pageSize: 100 })).transactions }
async function loadRefunds() { refundRows.value = (await fetchAdminFinanceRefunds({ status: refundStatus.value || undefined, paymentNo: refundPaymentNo.value || undefined, page: 1, pageSize: 100 })).refunds.filter(row => /充值/.test(row.reason || '') || String(row.payment?.['businessType'] || '') === 'wallet_recharge') }
async function loadActive() { loading.value = true; errorMessage.value = ''; try { if (activeTab.value === 'campaigns') await loadCampaigns(); else if (activeTab.value === 'ledger') await loadLedger(); else await loadRefunds() } catch (error) { errorMessage.value = error instanceof Error ? error.message : '钱包运营台账加载失败' } finally { loading.value = false } }
function requireCampaignManagement() {
  if (canManage.value) return true
  ElMessage.warning('无权管理充值奖励方案')
  return false
}
function openCreate() {
  if (!requireCampaignManagement()) return
  Object.assign(form, { name: '', threshold: 1000, rewardType: 'fixed', reward: 300, startsAt: new Date().toISOString() }); visible.value = true }
async function create() {
  if (!requireCampaignManagement()) return
  const name = form.name.trim(); if (!name) return ElMessage.warning('请填写方案名称'); const thresholdCents = Math.round(form.threshold * 100); const rewardCents = form.rewardType === 'fixed' ? Math.round(form.reward * 100) : form.reward; if (rows.value.some(row => row.status === 'published' && row.thresholdAmount === thresholdCents && row.rewardType === form.rewardType && row.rewardAmount === rewardCents)) return ElMessage.warning('已存在相同的生效方案，请勿重复创建'); saving.value = true; try { await request('/admin/v1/finance/wallet-recharge-campaigns', { method: 'POST', body: JSON.stringify({ name, thresholdCents, rewardType: form.rewardType, rewardCents, startsAt: new Date(form.startsAt).toISOString() }) }); visible.value = false; ElMessage.success('充值奖励方案已保存为草稿'); await loadCampaigns() } catch (error) { ElMessage.error(error instanceof Error ? error.message : '方案保存失败') } finally { saving.value = false } }
async function setStatus(row: Campaign, status: string) {
  if (!requireCampaignManagement()) return
  if (row.status === 'published' && status === 'ended') return ElMessage.warning('已发布方案请先暂停后再结束'); try { await request(`/admin/v1/finance/wallet-recharge-campaigns/${encodeURIComponent(row.id)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); ElMessage.success(`方案已${statusText(status)}`); await loadCampaigns() } catch (error) { ElMessage.error(error instanceof Error ? error.message : '方案状态更新失败') } }
onMounted(loadActive)
</script>
<style scoped>
.page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.toolbar {
  justify-content: space-between;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.eyebrow {
  margin: 0 0 4px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar .muted {
  margin: 8px 0 0;
}

.toolbar__actions,
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.filters {
  margin: 14px 0;
}

.filters :deep(.el-input),
.filters :deep(.el-select) {
  width: min(180px, 100%);
}

.mb-12 {
  margin-bottom: 12px;
}

.page :deep(.el-tabs__header) {
  --el-color-primary: var(--dd-nav);
}

.page :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  width: 100%;
  min-width: 0;
  border-radius: var(--dd-radius);
}

.page :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}

.page :deep(.el-table__body-wrapper .el-scrollbar__wrap:focus-visible) {
  outline: 2px solid var(--dd-accent);
  outline-offset: -2px;
}
</style>
