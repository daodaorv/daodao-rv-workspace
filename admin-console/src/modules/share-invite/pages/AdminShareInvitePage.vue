<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">营销中心</p>
        <h2>分享推广与邀请奖励</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称 / 邀请码" @keyup.enter="loadShareInviteData" />
        <el-button type="primary" @click="loadShareInviteData">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="metric-grid">
      <div class="metric">
        <span>分享次数</span>
        <strong>{{ summary.totalShares }}</strong>
      </div>
      <div class="metric">
        <span>浏览次数</span>
        <strong>{{ summary.totalViews }}</strong>
      </div>
      <div class="metric">
        <span>转化次数</span>
        <strong>{{ summary.totalConversions }}</strong>
      </div>
      <div class="metric">
        <span>待处理奖励</span>
        <strong>{{ summary.pendingRewardCount }}</strong>
        <small>¥{{ summary.pendingRewardAmount }}</small>
      </div>
    </section>

    <el-tabs v-model="activeTab">
      <el-tab-pane label="邀请奖励台账" name="rewards">
        <section class="table-toolbar">
          <el-select v-model="rewardStatusFilter" placeholder="奖励状态" @change="loadRewards">
            <el-option label="全部状态" value="all" />
            <el-option label="待处理" value="pending" />
            <el-option label="已发放" value="granted" />
            <el-option label="已驳回" value="rejected" />
            <el-option label="已冻结" value="frozen" />
          </el-select>
          <el-button @click="loadRewards">查询奖励</el-button>
        </section>

        <el-table v-loading="loading" :data="inviteRewards" row-key="id" border empty-text="暂无邀请奖励">
          <el-table-column label="邀请人" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.inviter?.nickname || row.inviter?.phone || row.inviterAccountId }}</strong>
              <small class="muted">{{ row.inviter?.phone || row.inviterAccountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="被邀请人" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.invited?.nickname || row.invited?.phone || row.invitedAccountId }}</strong>
              <small class="muted">{{ row.invited?.phone || row.invitedAccountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="来源" min-width="120" prop="rewardSource" />
          <el-table-column label="奖励" min-width="100">
            <template #default="{ row }">¥{{ row.rewardAmount }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">
              <el-tag :type="rewardTagType(row.rewardStatus)">{{ rewardStatusLabel(row.rewardStatus) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="220">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.rewardStatus === 'granted'" @click="openRewardStatus(row, 'granted')">
                发放
              </el-button>
              <el-button link type="warning" :disabled="row.rewardStatus === 'frozen'" @click="openRewardStatus(row, 'frozen')">
                冻结
              </el-button>
              <el-button link type="danger" :disabled="row.rewardStatus === 'rejected'" @click="openRewardStatus(row, 'rejected')">
                驳回
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="分享记录" name="records">
        <section class="table-toolbar">
          <el-select v-model="shareSceneFilter" placeholder="场景" @change="loadShareRecords">
            <el-option label="全部场景" value="all" />
            <el-option label="邀请" value="invite" />
            <el-option label="车辆" value="vehicle" />
            <el-option label="特惠" value="special_offer" />
            <el-option label="社区" value="community" />
            <el-option label="营地" value="campsite" />
            <el-option label="旅游" value="tour" />
            <el-option label="托管" value="hosting" />
          </el-select>
          <el-button @click="loadShareRecords">查询分享</el-button>
        </section>

        <el-table v-loading="loading" :data="shareRecords" row-key="id" border empty-text="暂无分享记录">
          <el-table-column label="用户" min-width="180">
            <template #default="{ row }">
              <strong>{{ row.account?.nickname || row.account?.phone || row.accountId }}</strong>
              <small class="muted">{{ row.account?.phone || row.accountId }}</small>
            </template>
          </el-table-column>
          <el-table-column label="场景" min-width="120" prop="scene" />
          <el-table-column label="方式" min-width="120" prop="method" />
          <el-table-column label="业务ID" min-width="180" prop="businessId" />
          <el-table-column label="浏览/转化" min-width="120">
            <template #default="{ row }">{{ row.viewCount }} / {{ row.conversionCount }}</template>
          </el-table-column>
          <el-table-column label="分享时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.shareTime) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="邀请奖励规则" name="rules">
        <section class="table-toolbar table-toolbar--rules">
          <el-button type="primary" @click="openInviteRewardRuleEditor()">新建规则</el-button>
          <el-button @click="loadInviteRewardRules">刷新规则</el-button>
        </section>

        <el-table v-loading="loading" :data="inviteRewardRules" row-key="id" border empty-text="暂无邀请奖励规则">
          <el-table-column label="规则" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <small class="muted">{{ row.id }}</small>
            </template>
          </el-table-column>
          <el-table-column label="触发事件" min-width="150" prop="triggerEvent" />
          <el-table-column label="奖励" min-width="150">
            <template #default="{ row }">
              <strong>{{ row.rewardType }}</strong>
              <small class="muted">{{ row.rewardType === 'coupon' ? row.couponId || '-' : `¥${row.rewardAmount}` }}</small>
            </template>
          </el-table-column>
          <el-table-column label="每人上限" min-width="110">
            <template #default="{ row }">{{ row.limitPerInviter || '-' }}</template>
          </el-table-column>
          <el-table-column label="排序" min-width="90" prop="sort" />
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="更新时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="120">
            <template #default="{ row }">
              <el-button link type="primary" @click="openInviteRewardRuleEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="成就规则" name="achievements">
        <el-table v-loading="loading" :data="achievements" row-key="id" border empty-text="暂无成就规则">
          <el-table-column label="规则" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.name }}</strong>
              <small class="muted">{{ row.description }}</small>
            </template>
          </el-table-column>
          <el-table-column label="图标" min-width="110" prop="icon" />
          <el-table-column label="目标" min-width="90" prop="target" />
          <el-table-column label="排序" min-width="90" prop="sort" />
          <el-table-column label="更新时间" min-width="180">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="120">
            <template #default="{ row }">
              <el-button link type="primary" @click="openAchievementEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="rewardDialogVisible" title="更新邀请奖励状态" width="420px">
      <el-form label-width="90px">
        <el-form-item label="状态">
          <el-select v-model="rewardDraft.status">
            <el-option label="待处理" value="pending" />
            <el-option label="已发放" value="granted" />
            <el-option label="已驳回" value="rejected" />
            <el-option label="已冻结" value="frozen" />
          </el-select>
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="rewardDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rewardDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="activeRewardId === editingRewardId" @click="saveRewardStatus">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="achievementDrawerVisible" size="460px" title="编辑分享成就规则">
      <el-form label-width="90px" class="editor-form">
        <el-form-item label="规则ID">
          <strong>{{ editingAchievementId }}</strong>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="achievementDraft.name" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="achievementDraft.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="achievementDraft.icon" />
        </el-form-item>
        <el-form-item label="目标">
          <el-input-number v-model="achievementDraft.target" :min="1" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="achievementDraft.sort" :min="0" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="achievementDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="achievementDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeAchievementId === editingAchievementId" @click="saveAchievement">
            保存规则
          </el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="ruleDrawerVisible" size="520px" :title="editingRuleId ? '编辑邀请奖励规则' : '新建邀请奖励规则'">
      <el-form label-width="120px" class="editor-form">
        <el-form-item label="规则ID">
          <el-input v-if="!editingRuleId" v-model="ruleDraft.id" />
          <strong v-else>{{ editingRuleId }}</strong>
        </el-form-item>
        <el-form-item label="名称">
          <el-input v-model="ruleDraft.name" />
        </el-form-item>
        <el-form-item label="触发事件">
          <el-select v-model="ruleDraft.triggerEvent">
            <el-option label="注册绑定" value="register" />
            <el-option label="首单完成" value="first_order_completed" />
          </el-select>
        </el-form-item>
        <el-form-item label="奖励类型">
          <el-select v-model="ruleDraft.rewardType">
            <el-option label="现金" value="cash" />
            <el-option label="优惠券" value="coupon" />
          </el-select>
        </el-form-item>
        <el-form-item label="奖励金额">
          <el-input-number v-model="ruleDraft.rewardAmount" :min="0" />
        </el-form-item>
        <el-form-item v-if="ruleDraft.rewardType === 'coupon'" label="优惠券ID">
          <el-input v-model="ruleDraft.couponId" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="ruleDraft.active" />
        </el-form-item>
        <el-form-item label="每人上限">
          <el-input-number v-model="ruleDraft.limitPerInviter" :min="1" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="ruleDraft.sort" :min="0" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="ruleDraft.reason" type="textarea" :rows="3" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="ruleDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeRuleId === (editingRuleId || ruleDraft.id)" @click="saveInviteRewardRule">
            保存规则
          </el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  createAdminInviteRewardRule,
  fetchAdminInviteRewards,
  fetchAdminInviteRewardRules,
  fetchAdminShareAchievements,
  fetchAdminShareInviteSummary,
  fetchAdminShareRecords,
  updateAdminInviteRewardRule,
  updateAdminInviteRewardStatus,
  updateAdminShareAchievement
} from '@/api/share-invite'
import type {
  AdminInviteRewardRecord,
  AdminInviteRewardRuleRecord,
  AdminInviteRewardRuleRewardType,
  AdminInviteRewardRuleTriggerEvent,
  AdminInviteRewardStatus,
  AdminShareAchievementRecord,
  AdminShareInviteSummaryPayload,
  AdminShareRecord,
  PaginationPayload
} from '@/api/types'
import {
  buildAdminInviteRewardRuleCreatePlan,
  buildAdminInviteRewardRuleUpdatePlan,
  buildAdminInviteRewardStatusPlan,
  buildAdminShareAchievementUpdatePlan,
  evaluateAdminShareInviteLoad,
  normalizeAdminInviteRewardListPayload,
  normalizeAdminInviteRewardRuleListPayload,
  normalizeAdminShareAchievementListPayload,
  normalizeAdminShareInviteFilter,
  normalizeAdminShareInviteSummaryPayload,
  normalizeAdminShareRecordListPayload
} from '../share-invite-page-logic'

const emptyPagination: PaginationPayload = { current: 1, pageSize: 20, total: 0, pages: 0 }
const emptySummary: AdminShareInviteSummaryPayload = {
  totalShares: 0,
  totalViews: 0,
  totalConversions: 0,
  inviteRewardCount: 0,
  pendingRewardCount: 0,
  grantedRewardCount: 0,
  pendingRewardAmount: 0,
  grantedRewardAmount: 0
}

const activeTab = ref('rewards')
const keyword = ref('')
const shareSceneFilter = ref('all')
const rewardStatusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const summary = ref<AdminShareInviteSummaryPayload>({ ...emptySummary })
const shareRecords = ref<AdminShareRecord[]>([])
const inviteRewards = ref<AdminInviteRewardRecord[]>([])
const inviteRewardRules = ref<AdminInviteRewardRuleRecord[]>([])
const achievements = ref<AdminShareAchievementRecord[]>([])
const sharePagination = ref<PaginationPayload>({ ...emptyPagination })
const rewardPagination = ref<PaginationPayload>({ ...emptyPagination })
const rewardDialogVisible = ref(false)
const activeRewardId = ref('')
const editingRewardId = ref('')
const rewardDraft = ref<{ status: string; reason: string }>({ status: 'granted', reason: '' })
const achievementDrawerVisible = ref(false)
const activeAchievementId = ref('')
const editingAchievementId = ref('')
const achievementDraft = ref({
  name: '',
  description: '',
  icon: '',
  target: 1,
  sort: 0,
  reason: ''
})
const ruleDrawerVisible = ref(false)
const activeRuleId = ref('')
const editingRuleId = ref('')
const ruleDraft = ref({
  id: '',
  name: '',
  triggerEvent: 'register' as AdminInviteRewardRuleTriggerEvent,
  rewardType: 'cash' as AdminInviteRewardRuleRewardType,
  rewardAmount: 0,
  couponId: '',
  active: true,
  limitPerInviter: 100,
  sort: 0,
  reason: ''
})

function rewardStatusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: '待处理',
    granted: '已发放',
    rejected: '已驳回',
    frozen: '已冻结'
  }
  return labels[status] ?? status
}

function rewardTagType(status: string) {
  if (status === 'granted') return 'success'
  if (status === 'rejected') return 'danger'
  if (status === 'frozen') return 'warning'
  return 'info'
}

function formatDate(value: string) {
  return value ? value.replace('T', ' ').slice(0, 19) : '-'
}

async function loadSummary() {
  summary.value = normalizeAdminShareInviteSummaryPayload(await fetchAdminShareInviteSummary())
}

async function loadShareRecords() {
  const payload = await fetchAdminShareRecords({
    scene: normalizeAdminShareInviteFilter(shareSceneFilter.value),
    keyword: keyword.value,
    page: sharePagination.value.current,
    pageSize: sharePagination.value.pageSize
  })
  const normalized = normalizeAdminShareRecordListPayload(payload, sharePagination.value)
  shareRecords.value = normalized.records
  sharePagination.value = normalized.pagination
}

async function loadRewards() {
  const payload = await fetchAdminInviteRewards({
    status: normalizeAdminShareInviteFilter(rewardStatusFilter.value),
    keyword: keyword.value,
    page: rewardPagination.value.current,
    pageSize: rewardPagination.value.pageSize
  })
  const normalized = normalizeAdminInviteRewardListPayload(payload, rewardPagination.value)
  inviteRewards.value = normalized.rewards
  rewardPagination.value = normalized.pagination
}

async function loadAchievements() {
  achievements.value = normalizeAdminShareAchievementListPayload(await fetchAdminShareAchievements()).achievements
}

async function loadInviteRewardRules() {
  inviteRewardRules.value = normalizeAdminInviteRewardRuleListPayload(await fetchAdminInviteRewardRules()).rules
}

async function loadShareInviteData() {
  if (evaluateAdminShareInviteLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    await Promise.all([loadSummary(), loadShareRecords(), loadRewards(), loadInviteRewardRules(), loadAchievements()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '分享推广数据加载失败'
  } finally {
    loading.value = false
  }
}

function openRewardStatus(reward: AdminInviteRewardRecord, status: AdminInviteRewardStatus) {
  editingRewardId.value = reward.id
  rewardDraft.value = {
    status,
    reason: ''
  }
  rewardDialogVisible.value = true
}

async function saveRewardStatus() {
  const plan = buildAdminInviteRewardStatusPlan({
    activeRewardId: activeRewardId.value,
    rewardId: editingRewardId.value,
    status: rewardDraft.value.status,
    reason: rewardDraft.value.reason
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeRewardId.value = plan.rewardId
  try {
    await updateAdminInviteRewardStatus({
      rewardId: plan.rewardId,
      status: plan.payload.status,
      reason: plan.payload.reason
    })
    ElMessage.success('邀请奖励状态已更新')
    rewardDialogVisible.value = false
    await Promise.all([loadSummary(), loadRewards()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '邀请奖励状态更新失败'
  } finally {
    activeRewardId.value = ''
  }
}

function openAchievementEditor(achievement: AdminShareAchievementRecord) {
  editingAchievementId.value = achievement.id
  achievementDraft.value = {
    name: achievement.name,
    description: achievement.description,
    icon: achievement.icon,
    target: achievement.target,
    sort: achievement.sort,
    reason: ''
  }
  achievementDrawerVisible.value = true
}

async function saveAchievement() {
  const plan = buildAdminShareAchievementUpdatePlan({
    activeAchievementId: activeAchievementId.value,
    achievementId: editingAchievementId.value,
    ...achievementDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeAchievementId.value = plan.achievementId
  try {
    await updateAdminShareAchievement(plan.achievementId, plan.payload)
    ElMessage.success('分享成就规则已更新')
    achievementDrawerVisible.value = false
    await loadAchievements()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '分享成就规则更新失败'
  } finally {
    activeAchievementId.value = ''
  }
}

function openInviteRewardRuleEditor(rule?: AdminInviteRewardRuleRecord) {
  editingRuleId.value = rule?.id ?? ''
  ruleDraft.value = {
    id: rule?.id ?? '',
    name: rule?.name ?? '',
    triggerEvent: rule?.triggerEvent ?? 'register',
    rewardType: rule?.rewardType ?? 'cash',
    rewardAmount: rule?.rewardAmount ?? 0,
    couponId: rule?.couponId ?? '',
    active: rule?.active ?? true,
    limitPerInviter: rule?.limitPerInviter ?? 100,
    sort: rule?.sort ?? 0,
    reason: ''
  }
  ruleDrawerVisible.value = true
}

async function saveInviteRewardRule() {
  const targetRuleId = editingRuleId.value || ruleDraft.value.id
  const plan = editingRuleId.value
    ? buildAdminInviteRewardRuleUpdatePlan({
        activeRuleId: activeRuleId.value,
        ruleId: editingRuleId.value,
        name: ruleDraft.value.name,
        triggerEvent: ruleDraft.value.triggerEvent,
        rewardType: ruleDraft.value.rewardType,
        rewardAmount: ruleDraft.value.rewardAmount,
        couponId: ruleDraft.value.couponId,
        active: ruleDraft.value.active,
        limitPerInviter: ruleDraft.value.limitPerInviter,
        sort: ruleDraft.value.sort,
        reason: ruleDraft.value.reason
      })
    : buildAdminInviteRewardRuleCreatePlan({
        activeRuleId: activeRuleId.value,
        ...ruleDraft.value
      })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeRuleId.value = targetRuleId
  try {
    if ('ruleId' in plan) {
      await updateAdminInviteRewardRule(plan.ruleId, plan.payload)
    } else {
      await createAdminInviteRewardRule(plan.payload)
    }
    ElMessage.success('邀请奖励规则已保存')
    ruleDrawerVisible.value = false
    await loadInviteRewardRules()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '邀请奖励规则保存失败'
  } finally {
    activeRuleId.value = ''
  }
}

onMounted(loadShareInviteData)
</script>

<style scoped>
.page,
.toolbar,
.table-toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions,
.table-toolbar {
  grid-template-columns: 240px auto;
  align-items: center;
}

.table-toolbar--rules {
  grid-template-columns: auto auto 1fr;
  justify-content: start;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.metric {
  display: grid;
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
}

.metric span,
.eyebrow,
.muted {
  color: rgba(22, 33, 47, 0.6);
}

.metric strong {
  font-size: 24px;
}

.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
}

.muted {
  display: block;
}

.editor-form {
  display: grid;
  gap: 4px;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
}

@media (max-width: 980px) {
  .metric-grid,
  .toolbar,
  .toolbar__actions,
  .table-toolbar {
    grid-template-columns: 1fr;
  }
}
</style>
