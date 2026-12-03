<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">用户中心</p>
        <h2>用户账号管理</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称" @keyup.enter="loadUsers" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadUsers">
          <el-option label="全部状态" value="all" />
          <el-option label="正常" value="active" />
          <el-option label="冻结" value="frozen" />
          <el-option label="停用" value="disabled" />
        </el-select>
        <el-button type="primary" plain :loading="exporting" @click="handleExport">导出</el-button>
        <el-button type="primary" plain @click="loadUsers">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="users" row-key="id" border empty-text="暂无用户数据">
      <el-table-column label="账号" min-width="190">
        <template #default="{ row }">
          <strong>{{ row.nickname || row.phone }}</strong>
          <small class="muted">{{ row.phone }}</small>
        </template>
      </el-table-column>
      <el-table-column prop="userType" label="类型" min-width="110" />
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ accountStatusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="业务摘要" min-width="220">
        <template #default="{ row }">
          订单 {{ row.summary.orderCount }} / 券 {{ row.summary.couponCount }} / 流水 {{ row.summary.walletTransactionCount }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="240">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          <el-button link type="primary" :loading="activeUserId === row.id" @click="handleStatus(row, row.status === 'active' ? 'frozen' : 'active')">
            {{ row.status === 'active' ? '冻结' : '恢复' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer class="direction-b-drawer" v-model="detailVisible" size="min(560px, 100vw)" title="用户详情">
      <div v-if="selectedUserDetail" class="detail-panel">
        <section class="detail-section detail-section--header">
          <div class="detail-header">
            <div>
              <h3>{{ selectedUserDetail.nickname || selectedUserDetail.phone }}</h3>
              <p>{{ selectedUserDetail.phone }} / {{ accountStatusLabel(selectedUserDetail.status) }}</p>
            </div>
            <div class="detail-header__actions">
              <el-button type="primary" :disabled="Boolean(activeUserId)" @click="openRechargeDialog">钱包充值</el-button>
              <el-button type="warning" plain :disabled="Boolean(activeUserId)" @click="openFreezeDialog">新增冻结</el-button>
            </div>
          </div>
        </section>
        <UserMembershipPanel v-if="detailVisible" :key="selectedUserDetail.id" :account-id="selectedUserDetail.id" />
        <section v-if="selectedUserDetail.wallet" class="detail-section wallet-funding-summary">
          <h4>钱包资金分类</h4>
          <div class="overview-grid">
            <span>总余额 ¥{{ formatWalletAmount(selectedUserDetail.wallet.balance) }}</span>
            <span>充值本金 ¥{{ formatWalletAmount(selectedUserDetail.wallet.principalBalance) }}（不可提现）</span>
            <span>充值奖励 ¥{{ formatWalletAmount(selectedUserDetail.wallet.bonusBalance) }}（不可提现）</span>
            <span>分润余额 ¥{{ formatWalletAmount(selectedUserDetail.wallet.commissionBalance) }}</span>
            <span>可提现分润 ¥{{ formatWalletAmount(selectedUserDetail.wallet.withdrawableCommission) }}</span>
          </div>
        </section>
        <section v-for="section in detailSections" :key="section.key" class="detail-section">
          <h4>{{ section.title }}</h4>
          <div v-if="section.key === 'overview'" class="overview-grid">
            <span v-for="row in section.rows" :key="String(row)">{{ row }}</span>
          </div>
          <div v-else-if="section.key === 'walletFreezes'" class="freeze-list">
            <article v-for="freeze in section.rows" :key="String(freeze.id || freeze.freezeNo || freeze.relatedId)" class="freeze-card">
              <div class="freeze-card__header">
                <strong>{{ freeze.freezeNo || freeze.id }}</strong>
                <el-tag :type="freeze.status === 'active' ? 'warning' : 'info'">{{ accountStatusLabel(freeze.status) }}</el-tag>
              </div>
              <p>{{ getFreezeTypeLabel(freeze.freezeType) }} / {{ freeze.reason || '无原因' }}</p>
              <p>金额 {{ freeze.amount }}，剩余 {{ freeze.remainingAmount }}，已扣减 {{ freeze.deductedAmount || 0 }}，已释放 {{ freeze.releasedAmount || 0 }}</p>
              <p v-if="freeze.relatedType || freeze.relatedId" class="muted">关联{{ getRelatedTypeLabel(freeze.relatedType) }}：{{ freeze.relatedId || '未记录' }}</p>
              <div class="freeze-card__actions">
                <el-button type="warning" plain
                  v-if="freeze.status === 'active'"
                  size="small"
                  :loading="activeUserId === selectedUserDetail.id"
                  @click="openFreezeActionDialog(freeze, 'release')"
                >
                  释放
                </el-button>
                <el-button type="danger" plain
                  v-if="freeze.status === 'active'"
                  size="small"
                  :loading="activeUserId === selectedUserDetail.id"
                  @click="openFreezeActionDialog(freeze, 'deduct')"
                >
                  扣减
                </el-button>
              </div>
            </article>
          </div>
          <div v-else-if="section.key === 'invite'" class="invite-governance">
            <div class="invite-governance__status">
              <div>
                <span class="muted">邀请关系状态</span>
                <el-tag :type="getInviteRelationTagType(selectedUserDetail.invite.relation?.status)">
                  {{ accountStatusLabel(selectedUserDetail.invite.relation?.status) }}
                </el-tag>
              </div>
              <div>
                <span class="muted">邀请人</span>
                <strong>{{ selectedUserDetail.invite.referrer?.nickname || selectedUserDetail.invite.referrer?.phone || '-' }}</strong>
              </div>
              <div>
                <span class="muted">近期被邀请人</span>
                <strong>{{ selectedUserDetail.invite.invitedAccounts.length }}</strong>
              </div>
            </div>
            <p v-if="selectedUserDetail.invite.relation?.remark" class="muted">
              {{ selectedUserDetail.invite.relation.remark }}
            </p>
            <div class="invite-governance__actions">
              <el-button type="primary" plain size="small" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('freeze')">冻结关系</el-button>
              <el-button type="warning" plain size="small" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('clear')">清除关系</el-button>
              <el-button type="success" plain size="small" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('restore')">恢复关系</el-button>
              <el-button type="primary" plain size="small" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('rebind')">重新绑定</el-button>
            </div>
            <div v-if="selectedUserDetail.invite.invitedAccounts.length" class="invite-governance__invited">
              <pre v-for="account in selectedUserDetail.invite.invitedAccounts" :key="String(account.id)">{{ formatDetailRow(account) }}</pre>
            </div>
          </div>
          <div v-else-if="section.key === 'wallet'" class="wallet-transaction-list">
            <el-table :data="section.rows" row-key="id" border size="small" empty-text="暂无钱包流水">
              <el-table-column label="时间" min-width="150"><template #default="{ row }">{{ formatWalletTransactionDate(row.createdAt) }}</template></el-table-column>
              <el-table-column label="类型" width="82"><template #default="{ row }"><el-tag :type="row.type === 'INCOME' ? 'success' : 'warning'">{{ row.type === 'INCOME' ? '收入' : '支出' }}</el-tag></template></el-table-column>
              <el-table-column label="来源" min-width="110"><template #default="{ row }">{{ getWalletTransactionSourceLabel(row.source) }}</template></el-table-column>
              <el-table-column label="金额" width="100" align="right"><template #default="{ row }">¥{{ formatWalletAmount(row.amount) }}</template></el-table-column>
              <el-table-column label="余额" width="100" align="right"><template #default="{ row }">¥{{ formatWalletAmount(row.balanceAfter) }}</template></el-table-column>
              <el-table-column label="状态" width="86"><template #default="{ row }">{{ formatWalletTransactionStatus(row.status) }}</template></el-table-column>
              <el-table-column label="说明 / 关联" min-width="220"><template #default="{ row }"><div>{{ row.description || '-' }}</div><small v-if="row.relatedType || row.relatedId" class="muted">{{ getRelatedTypeLabel(row.relatedType) }}：{{ row.relatedId || '-' }}</small></template></el-table-column>
              <el-table-column label="操作" width="90"><template #default="{ row }"><el-button v-if="canReverseWalletTransaction(row)" link type="warning" @click="openWalletReversalDialog(row)">冲正</el-button></template></el-table-column>
            </el-table>
          </div>
          <div v-else-if="section.rows.length" class="detail-list">
            <pre v-for="(row, index) in section.rows" :key="index">{{ formatDetailRow(row) }}</pre>
          </div>
          <p v-else class="muted">暂无数据</p>
        </section>
      </div>
    </el-drawer>

    <el-dialog class="direction-b-dialog" v-model="freezeVisible" width="560px" title="钱包冻结">
      <el-form label-width="100px">
        <el-form-item label="冻结金额">
          <el-input v-model="freezeForm.amount" placeholder="例如 120.5" />
        </el-form-item>
        <el-form-item label="冻结类型">
          <el-select v-model="freezeForm.freezeType" style="width: 100%">
            <el-option v-for="item in freezeTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联类型">
          <el-select v-model="freezeForm.relatedType" style="width: 100%">
            <el-option v-for="item in relatedTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联ID">
          <el-input v-model="freezeForm.relatedId" :disabled="!freezeForm.relatedType" placeholder="选择关联类型后填写订单/业务记录 ID" />
        </el-form-item>
        <p class="muted freeze-help">关联类型用于说明冻结对应的业务记录，关联 ID 是该记录的唯一标识；系统订单保证金、异常补款等场景会自动创建冻结，人工冻结仅用于特殊复核。</p>
        <el-form-item label="原因">
          <el-input v-model="freezeForm.reason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="freezeVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitFreezeCreate">创建冻结</el-button>
      </template>
    </el-dialog>

    <el-dialog class="direction-b-dialog" v-model="freezeActionVisible" width="520px" :title="freezeActionMode === 'release' ? '释放冻结' : '扣减冻结'">
      <el-form label-width="88px">
        <el-form-item label="冻结记录">
          <el-input :model-value="freezeActionTarget?.freezeNo || freezeActionTarget?.id || ''" disabled />
        </el-form-item>
        <el-form-item label="操作原因">
          <el-input v-model="freezeActionReason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="freezeActionVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitFreezeAction">
          {{ freezeActionMode === 'release' ? '确认释放' : '确认扣减' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog class="direction-b-dialog" v-model="inviteRelationVisible" width="540px" :title="getInviteRelationActionLabel(inviteRelationForm.action)">
      <el-form label-width="96px">
        <el-form-item label="操作">
          <el-radio-group v-model="inviteRelationForm.action">
            <el-radio-button label="freeze">冻结关系</el-radio-button>
            <el-radio-button label="clear">清除关系</el-radio-button>
            <el-radio-button label="restore">恢复关系</el-radio-button>
            <el-radio-button label="rebind">重新绑定</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template v-if="inviteRelationForm.action === 'rebind'">
          <el-form-item label="邀请人账号ID">
            <el-input v-model="inviteRelationForm.referrerAccountId" placeholder="请输入邀请人账号 ID" />
          </el-form-item>
          <el-form-item label="邀请码">
            <el-input v-model="inviteRelationForm.inviteCode" placeholder="DDCOMM01" />
          </el-form-item>
        </template>
        <el-form-item label="原因">
          <el-input v-model="inviteRelationForm.reason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="inviteRelationVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitInviteRelationUpdate">确认</el-button>
      </template>
    </el-dialog>
    <el-dialog class="direction-b-dialog" v-model="rechargeVisible" width="460px" title="用户钱包充值">
      <el-form label-width="90px"><el-form-item label="充值金额"><el-input-number v-model="rechargeForm.amount" :min="0.01" :precision="2" :step="10" /></el-form-item><el-form-item label="充值原因"><el-input v-model="rechargeForm.reason" type="textarea" maxlength="300" show-word-limit /></el-form-item></el-form>
      <p class="muted">充值会立即写入用户钱包余额、钱包流水和管理员审计记录。</p>
      <template #footer><el-button @click="rechargeVisible = false">取消</el-button><el-button type="primary" :loading="Boolean(activeUserId)" @click="submitRecharge">确认充值</el-button></template>
    </el-dialog>
    <el-dialog class="direction-b-dialog" v-model="reversalVisible" width="460px" title="钱包充值冲正">
      <p>将对原充值流水执行等额冲正，生成独立的支出流水。不能冲正已冲正或余额不足的充值。</p>
      <el-form label-width="90px"><el-form-item label="原充值流水"><el-input :model-value="String(reversalTarget?.id || '')" disabled /></el-form-item><el-form-item label="冲正原因"><el-input v-model="reversalReason" type="textarea" maxlength="300" show-word-limit /></el-form-item></el-form>
      <template #footer><el-button @click="reversalVisible = false">取消</el-button><el-button type="primary" :loading="Boolean(activeUserId)" @click="submitWalletReversal">确认冲正</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import UserMembershipPanel from '../components/UserMembershipPanel.vue'
import { createAdminWalletRecharge, createAdminWalletReversal } from '@/api/finance'
import { ElAlert, ElButton, ElDialog, ElDrawer, ElForm, ElFormItem, ElInput, ElMessage, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { createAdminUserWalletFreeze, deductAdminUserWalletFreeze, exportAdminUsers, fetchAdminUserDetail, fetchAdminUsers, releaseAdminUserWalletFreeze, updateAdminUserInviteRelation, updateAdminUserStatus } from '@/api/users'
import type { AdminInviteRelationAction, AdminUserRecord, AdminUserWalletFreezeLedgerRecord } from '@/api/types/users'
import {
  buildAdminUserExportPlan,
  buildAdminUserInviteRelationPlan,
  buildAdminUserStatusPlan,
  buildAdminUserWalletFreezeCreatePlan,
  buildAdminUserWalletFreezeDeductPlan,
  buildAdminUserWalletFreezeReleasePlan,
  buildUserDetailSections,
  evaluateAdminUserLoad,
  normalizeAdminUserDetailPayload,
  normalizeAdminUserListPayload,
  normalizeAdminUserStatusFilter
} from '../admin-users-page-logic'

const users = ref<AdminUserRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const exporting = ref(false)
const errorMessage = ref('')
const accountStatusLabel = (status?: string | null) => ({ active: '正常', disabled: '已停用', frozen: '已冻结', pending: '待处理' } as Record<string, string>)[status || ''] || (status ? `未知状态（${status}）` : '未设置')
const activeUserId = ref('')
const detailVisible = ref(false)
const selectedUserDetail = ref<ReturnType<typeof normalizeAdminUserDetailPayload> | null>(null)
const detailSections = computed(() => selectedUserDetail.value ? buildUserDetailSections(selectedUserDetail.value) : [])
const freezeVisible = ref(false)
const rechargeVisible = ref(false)
const rechargeForm = ref({ amount: 0, reason: '后台人工钱包充值' })
const reversalVisible = ref(false)
const reversalTarget = ref<Record<string, unknown> | null>(null)
const reversalReason = ref('充错金额，执行钱包充值冲正')
const freezeForm = ref({
  amount: '',
  freezeType: 'risk_review',
  relatedType: '',
  relatedId: '',
  reason: ''
})
const freezeTypeOptions = [
  { value: 'risk_review', label: '人工复核暂扣' },
  { value: 'incident_compensation', label: '异常赔付暂扣' },
  { value: 'order_guarantee', label: '订单保证金' },
  { value: 'enterprise_vehicle', label: '企业车辆保证金' },
  { value: 'enterprise_traffic', label: '企业违章保证金' }
]
const relatedTypeOptions = [
  { value: '', label: '无业务关联（人工冻结）' },
  { value: 'order', label: '租赁订单' },
  { value: 'order_incident', label: '订单异常' },
  { value: 'order_guarantee_ledger', label: '订单保证金台账' },
  { value: 'enterprise_guarantee_ledger', label: '企业保证金台账' }
]
const freezeActionVisible = ref(false)
const freezeActionMode = ref<'release' | 'deduct'>('release')
const freezeActionTarget = ref<AdminUserWalletFreezeLedgerRecord | null>(null)
const freezeActionReason = ref('')
const inviteRelationVisible = ref(false)
const inviteRelationForm = ref({
  action: 'freeze' as AdminInviteRelationAction,
  referrerAccountId: '',
  inviteCode: '',
  reason: ''
})
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

function getInviteRelationTagType(status: unknown) {
  if (status === 'active') {
    return 'success'
  }
  if (status === 'frozen') {
    return 'warning'
  }
  if (status === 'cleared') {
    return 'info'
  }
  return 'danger'
}

function getFreezeTypeLabel(value: unknown) {
  return ({ risk_review: '人工复核暂扣', incident_compensation: '异常赔付暂扣', order_guarantee: '订单保证金', enterprise_vehicle: '企业车辆保证金', enterprise_traffic: '企业违章保证金' } as Record<string, string>)[String(value)] || '其他冻结'
}

function getRelatedTypeLabel(value: unknown) {
  return ({ order: '租赁订单', order_incident: '订单异常', order_guarantee_ledger: '订单保证金台账', enterprise_guarantee_ledger: '企业保证金台账', business_online_payment: '在线支付单', business_online_refund: '在线退款单', wallet_admin_recharge: '后台充值', wallet_recharge_reversal: '充值冲正', wallet_withdrawal: '钱包提现' } as Record<string, string>)[String(value)] || '业务记录'
}

function getWalletTransactionSourceLabel(value: unknown) {
  return ({ RECHARGE: '钱包充值', RECHARGE_ADMIN: '后台充值', RECHARGE_REFUND: '充值退款', REFUND: '业务退款', ORDER_PAYMENT: '订单支付', COMMISSION: '分润入账', INVITE_REWARD: '邀请奖励', INVITE_REWARD_RECOVERY: '邀请奖励追回', WITHDRAW: '钱包提现', WITHDRAWAL: '钱包提现' } as Record<string, string>)[String(value).trim().toUpperCase()] || '钱包流水'
}

function formatWalletTransactionStatus(value: unknown) {
  return ({ success: '已完成', completed: '已完成', pending: '处理中', processing: '处理中', failed: '失败' } as Record<string, string>)[String(value).trim().toLowerCase()] || '状态未知'
}

function formatWalletAmount(value: unknown) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00'
}

function formatWalletTransactionDate(value: unknown) {
  const date = new Date(String(value))
  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false }) : '时间未知'
}

function getInviteRelationActionLabel(action: AdminInviteRelationAction) {
  const labels: Record<AdminInviteRelationAction, string> = {
    freeze: '冻结邀请关系',
    clear: '清除邀请关系',
    restore: '恢复邀请关系',
    rebind: '重新绑定邀请关系'
  }

  return labels[action] ?? '邀请关系操作'
}

async function loadUsers() {
  if (evaluateAdminUserLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminUsers({
      keyword: keyword.value,
      userType: 'customer',
      status: normalizeAdminUserStatusFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminUserListPayload(payload, pagination.value)
    users.value = normalized.users
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户数据加载失败'
  } finally {
    loading.value = false
  }
}

function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

async function handleExport() {
  const plan = buildAdminUserExportPlan({
    exporting: exporting.value,
    filters: {
      keyword: keyword.value,
      userType: 'customer',
      status: statusFilter.value,
      pageSize: 500
    }
  })

  if (plan.status !== 'ready') {
    return
  }

  exporting.value = true
  errorMessage.value = ''
  try {
    const payload = await exportAdminUsers(plan.query)
    downloadTextFile(`${payload.exportBatchNo}.csv`, payload.csvText)
    ElMessage.success(`已导出 ${payload.summary.total} 条用户数据`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户导出失败'
  } finally {
    exporting.value = false
  }
}

async function showDetail(user: AdminUserRecord) {
  try {
    const detail = await fetchAdminUserDetail(user.id)
    selectedUserDetail.value = normalizeAdminUserDetailPayload(detail)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户详情加载失败'
  }
}

async function refreshSelectedUserDetail() {
  if (!selectedUserDetail.value?.id) {
    return
  }

  const detail = await fetchAdminUserDetail(selectedUserDetail.value.id)
  selectedUserDetail.value = normalizeAdminUserDetailPayload(detail)
}

function formatDetailRow(row: unknown) {
  if (typeof row === 'string') {
    return row
  }

  return JSON.stringify(row, null, 2)
}

async function handleStatus(user: AdminUserRecord, status: 'active' | 'frozen') {
  const plan = buildAdminUserStatusPlan({ activeUserId: activeUserId.value, user, status })
  if (plan.status !== 'ready') {
    return
  }

  activeUserId.value = plan.accountId
  try {
    await updateAdminUserStatus({ accountId: plan.accountId, status: plan.nextStatus })
    ElMessage.success('账号状态已更新')
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '账号状态更新失败'
  } finally {
    activeUserId.value = ''
  }
}

function openFreezeDialog() {
  freezeForm.value = {
    amount: '',
    freezeType: 'risk_review',
    relatedType: '',
    relatedId: '',
    reason: ''
  }
  freezeVisible.value = true
}

function openRechargeDialog() {
  rechargeForm.value = { amount: 0, reason: '后台人工钱包充值' }
  rechargeVisible.value = true
}

function canReverseWalletTransaction(transaction: Record<string, unknown>) {
  return transaction.type === 'INCOME' && ['RECHARGE', 'RECHARGE_ADMIN'].includes(String(transaction.source).trim().toUpperCase()) && transaction.status === 'success' && Boolean(transaction.id)
}

function openWalletReversalDialog(transaction: Record<string, unknown>) {
  reversalTarget.value = transaction
  reversalReason.value = '充错金额，执行钱包充值冲正'
  reversalVisible.value = true
}

async function submitWalletReversal() {
  const accountId = selectedUserDetail.value?.id ?? ''
  const transactionId = typeof reversalTarget.value?.id === 'string' ? reversalTarget.value.id : ''
  if (!accountId || !transactionId || !reversalReason.value.trim()) {
    ElMessage.warning('请填写冲正原因')
    return
  }
  activeUserId.value = accountId
  try {
    await createAdminWalletReversal({ transactionId, reason: reversalReason.value, idempotencyKey: crypto.randomUUID() })
    ElMessage.success('钱包充值已冲正')
    reversalVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    const message = error instanceof Error ? error.message : '钱包冲正失败'
    errorMessage.value = message
    ElMessage.error(message)
  } finally {
    activeUserId.value = ''
  }
}

async function submitRecharge() {
  const accountId = selectedUserDetail.value?.id ?? ''
  if (!accountId || rechargeForm.value.amount <= 0 || !rechargeForm.value.reason.trim()) {
    errorMessage.value = '请填写正数充值金额和充值原因'
    ElMessage.warning('请填写正数充值金额和充值原因')
    return
  }
  activeUserId.value = accountId
  try {
    await createAdminWalletRecharge({ accountId, amount: rechargeForm.value.amount, reason: rechargeForm.value.reason, idempotencyKey: crypto.randomUUID() })
    ElMessage.success('钱包充值已入账')
    rechargeVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    const message = error instanceof Error ? error.message : '钱包充值失败'
    errorMessage.value = message
    ElMessage.error(message)
  } finally {
    activeUserId.value = ''
  }
}

function openFreezeActionDialog(freeze: AdminUserWalletFreezeLedgerRecord, mode: 'release' | 'deduct') {
  freezeActionTarget.value = freeze
  freezeActionMode.value = mode
  freezeActionReason.value = ''
  freezeActionVisible.value = true
}

async function submitFreezeAction() {
  if (!freezeActionTarget.value) {
    errorMessage.value = '请选择冻结记录'
    return
  }

  const plan =
    freezeActionMode.value === 'release'
      ? buildAdminUserWalletFreezeReleasePlan({
          activeUserId: activeUserId.value,
          accountId: selectedUserDetail.value?.id ?? '',
          freeze: freezeActionTarget.value,
          reason: freezeActionReason.value
        })
      : buildAdminUserWalletFreezeDeductPlan({
          activeUserId: activeUserId.value,
          accountId: selectedUserDetail.value?.id ?? '',
          freeze: freezeActionTarget.value,
          reason: freezeActionReason.value
        })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有用户操作执行中'
        : plan.reason === 'freeze_not_active'
          ? '冻结记录已失效，无法操作'
          : '请补全操作原因'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    if (freezeActionMode.value === 'release') {
      await releaseAdminUserWalletFreeze(plan.payload)
      ElMessage.success('钱包冻结已释放')
    } else {
      await deductAdminUserWalletFreeze(plan.payload)
      ElMessage.success('钱包冻结已扣减')
    }
    freezeActionVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '钱包冻结操作失败'
  } finally {
    activeUserId.value = ''
  }
}

async function submitFreezeCreate() {
  const plan = buildAdminUserWalletFreezeCreatePlan({
    activeUserId: activeUserId.value,
    detail: selectedUserDetail.value ?? undefined,
    form: freezeForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有用户操作执行中'
        : plan.reason === 'amount_exceeds_available_balance'
          ? '冻结金额不能超过可用余额'
          : '请补全冻结信息'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    await createAdminUserWalletFreeze(plan.payload)
    ElMessage.success('钱包冻结已创建')
    freezeVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '钱包冻结创建失败'
  } finally {
    activeUserId.value = ''
  }
}

function openInviteRelationDialog(action: AdminInviteRelationAction) {
  inviteRelationForm.value = {
    action,
    referrerAccountId: '',
    inviteCode: '',
    reason: ''
  }
  inviteRelationVisible.value = true
}

async function submitInviteRelationUpdate() {
  const plan = buildAdminUserInviteRelationPlan({
    activeUserId: activeUserId.value,
    detail: selectedUserDetail.value ?? undefined,
    form: inviteRelationForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有邀请关系操作执行中'
        : plan.reason === 'missing_referrer'
          ? '重新绑定需要填写邀请人账号 ID 或邀请码'
          : plan.reason === 'missing_reason'
            ? '请填写操作原因'
            : '邀请关系操作无效'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    await updateAdminUserInviteRelation(plan.payload)
    ElMessage.success('邀请关系已更新')
    inviteRelationVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '邀请关系更新失败'
  } finally {
    activeUserId.value = ''
  }
}

onMounted(loadUsers)
</script>

<style scoped>
.page {
  min-width: 0;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.page :deep(.el-table),
.direction-b-drawer :deep(.el-table) {
  --el-table-bg-color: var(--dd-surface);
  --el-table-tr-bg-color: var(--dd-surface);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
  border-radius: var(--dd-radius);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.direction-b-dialog {
  --el-dialog-bg-color: var(--dd-surface);
  --el-dialog-border-radius: var(--dd-radius-lg);
  max-width: calc(100vw - 32px);
}

.direction-b-dialog :deep(.el-dialog__title) {
  color: var(--dd-ink);
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: minmax(160px, 220px) 140px auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.risk-cell {
  display: grid;
  gap: 6px;
  justify-items: start;
}

.risk-cell__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.detail-panel,
.detail-section {
  display: grid;
  gap: 10px;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}

.detail-header h3,
.detail-header p {
  margin: 0;
}

.detail-header__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-section {
  padding: 12px 0;
  border-bottom: 1px solid var(--dd-line);
}

.detail-section--header {
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}

.detail-section h3,
.detail-section h4,
.detail-section p {
  margin: 0;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.detail-list {
  display: grid;
  gap: 8px;
}

.detail-list pre {
  margin: 0;
  padding: 8px;
  border-radius: 6px;
  background: var(--dd-line-soft);
  white-space: pre-wrap;
  word-break: break-word;
}

.freeze-list {
  display: grid;
  gap: 10px;
}

.wallet-transaction-list {
  display: grid;
  gap: 10px;
}

.wallet-transaction-card {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-surface);
}

.wallet-transaction-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.freeze-card {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-surface);
}

.freeze-card__header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
}

.freeze-card__header strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.freeze-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.invite-governance {
  display: grid;
  gap: 10px;
}

.invite-governance__status {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.invite-governance__status > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.invite-governance__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.invite-governance__invited {
  display: grid;
  gap: 8px;
}

.invite-governance__invited pre {
  margin: 0;
  padding: 8px;
  border-radius: 6px;
  background: var(--dd-line-soft);
  white-space: pre-wrap;
  word-break: break-word;
}

.toolbar__actions :deep(.el-button + .el-button),
.detail-header__actions :deep(.el-button + .el-button),
.freeze-card__actions :deep(.el-button + .el-button),
.invite-governance__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

@media (max-width: 900px) {
  .toolbar {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar__actions {
    grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr));
  }
}

@media (max-width: 520px) {
  .detail-header {
    flex-direction: column;
  }

  .invite-governance__status {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
