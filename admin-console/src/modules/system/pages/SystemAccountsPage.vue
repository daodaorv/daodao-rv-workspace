<template>
  <div class="page">
    <section class="toolbar">
      <div><p class="eyebrow">系统账号</p><h2>账号状态与角色绑定</h2></div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称" @keyup.enter="loadAccounts" />
        <el-select v-model="userTypeFilter" placeholder="账号类型" @change="loadAccounts"><el-option label="全部类型" value="all" /><el-option label="员工" value="staff" /><el-option label="用户" value="customer" /></el-select>
        <el-select v-model="statusFilter" placeholder="状态" @change="loadAccounts"><el-option label="全部状态" value="all" /><el-option label="正常" value="active" /><el-option label="停用" value="disabled" /><el-option label="冻结" value="frozen" /></el-select>
        <el-button type="primary" @click="loadAccounts">刷新</el-button><el-button type="primary" plain @click="openInviteDrawer">新增系统账号</el-button>
      </div>
    </section>
    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-table v-loading="loading" :data="accounts" row-key="id" border empty-text="暂无系统账号">
      <el-table-column label="账号" min-width="200"><template #default="{ row }"><strong>{{ row.nickname || row.phone }}</strong><small class="muted">{{ row.phone }}</small></template></el-table-column>
      <el-table-column prop="userType" label="类型" min-width="120" /><el-table-column label="状态" min-width="100"><template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ accountStatusLabel(row.status) }}</el-tag></template></el-table-column>
      <el-table-column label="角色" min-width="220"><template #default="{ row }"><el-tag v-for="role in row.roles" :key="role.code" class="role-tag">{{ role.name }}</el-tag></template></el-table-column>
      <el-table-column label="会话" min-width="160"><template #default="{ row }">活跃 {{ row.sessionSummary.activeSessionCount }}<small class="muted">{{ row.sessionSummary.lastLoginAt || '暂无登录记录' }}</small></template></el-table-column>
      <el-table-column label="操作" min-width="320"><template #default="{ row }"><el-button link type="primary" @click="openRoleDrawer(row)">编辑授权</el-button><el-button link type="primary" :loading="activeOperation === `permission:${row.id}`" @click="openPermissionExplanation(row)">权限解释</el-button><el-button link type="primary" :loading="activeOperation === `password:${row.id}`" @click="handlePasswordReset(row)">重置密码</el-button><el-button link type="warning" :loading="activeAccountId === row.id" @click="handleStatus(row, row.status === 'disabled' ? 'active' : 'disabled')">{{ row.status === 'disabled' ? '启用' : '停用' }}</el-button><el-button link :loading="activeAccountId === row.id" @click="handleStatus(row, row.status === 'frozen' ? 'active' : 'frozen')">{{ row.status === 'frozen' ? '解冻' : '冻结' }}</el-button></template></el-table-column>
    </el-table>
    <el-drawer v-model="roleDrawerVisible" size="460px" title="编辑平台与门店授权"><div class="drawer-form"><ScopedStaffAssignmentsEditor v-if="roleDrawerVisible" v-model="roleAssignment" :stores="stores" :roles="roles" /><el-input v-model="roleReason" type="textarea" :rows="3" placeholder="变更原因" /><el-button type="primary" :loading="activeAccountId === selectedAccount?.id" @click="saveRoles">保存授权</el-button></div></el-drawer>
    <el-drawer v-model="permissionDrawerVisible" size="680px" title="权限解释"><div v-if="permissionExplanation" class="drawer-form"><el-alert type="info" :closable="false" :title="`${permissionExplanation.account.nickname || permissionExplanation.account.phone} 当前拥有 ${permissionExplanation.permissions.length} 个动作权限，数据范围：${permissionExplanation.dataScope.type || 'platform'}`" /><el-table :data="permissionExplanation.permissions" row-key="actionCode" border max-height="420"><el-table-column prop="actionCode" label="动作权限" min-width="220" /><el-table-column label="说明" min-width="180"><template #default="{ row }"><strong>{{ row.label || row.actionCode }}</strong><small class="muted">{{ row.moduleCode }} · {{ row.dataScopeType }}</small></template></el-table-column><el-table-column label="风险" min-width="100"><template #default="{ row }"><el-tag :type="row.riskLevel === 'high' ? 'danger' : 'info'">{{ row.riskLevel === 'high' ? '高风险' : '普通' }}</el-tag></template></el-table-column></el-table></div></el-drawer>
    <el-drawer v-model="inviteDrawerVisible" size="460px" title="新增系统账号"><div class="drawer-form"><el-alert v-if="invitationError" type="error" :closable="false" :title="invitationError" /><el-input v-model="invitationForm.phone" maxlength="11" placeholder="请输入11位有效手机号" aria-label="手机号" /><el-input v-model="invitationForm.nickname" placeholder="姓名 / 昵称" /><ScopedStaffAssignmentsEditor v-if="inviteDrawerVisible" v-model="invitationForm.assignments" :stores="stores" :roles="roles" /><el-input v-model="invitationForm.password" placeholder="初始密码" show-password /><el-input v-model="invitationForm.reason" type="textarea" :rows="3" placeholder="邀请原因" /><el-alert v-if="invitationIssuedPassword" type="success" :closable="false" :title="`初始密码：${invitationIssuedPassword}`" /><el-button type="primary" :loading="activeOperation === 'invite'" @click="submitInvitation">发送邀请并发放密码</el-button></div></el-drawer>
  </div>
</template>

<script setup lang="ts">
import { fetchStores } from '@/api/store'
import ScopedStaffAssignmentsEditor from '../ScopedStaffAssignmentsEditor.vue'
import { copyAssignments, emptyAssignments, completeAssignments } from '../scoped-staff-assignments'
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDrawer, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { fetchSystemAccounts, fetchSystemAccountPermissions, fetchSystemRoles, inviteSystemAccount, resetSystemAccountPassword, updateSystemAccountRoles, updateSystemAccountStatus } from '@/api/system'
import type { SystemAccountRecord, SystemAccountPermissionExplanationPayload, SystemRoleRecord } from '@/api/types/system'
import { buildSystemAccountPasswordResetPlan, buildSystemAccountStatusUpdatePlan, evaluateSystemAccountsLoad, normalizeSystemAccountListPayload, normalizeSystemAccountPermissionExplanationPayload } from '../system-accounts-page-logic'
import { normalizeSystemRoleListPayload } from '../system-roles-page-logic'

const accounts = ref<SystemAccountRecord[]>([]), roles = ref<SystemRoleRecord[]>([]), keyword = ref(''), userTypeFilter = ref('all'), statusFilter = ref('all'), loading = ref(false), errorMessage = ref(''), activeAccountId = ref(''), activeOperation = ref(''), pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const accountStatusLabel = (status?: string | null) => ({ active: '正常', disabled: '已停用', frozen: '已冻结' } as Record<string, string>)[status || ''] || (status ? `未知状态（${status}）` : '未设置')
const roleDrawerVisible = ref(false), permissionDrawerVisible = ref(false), inviteDrawerVisible = ref(false), selectedAccount = ref<SystemAccountRecord | null>(null), permissionExplanation = ref<SystemAccountPermissionExplanationPayload | null>(null), roleReason = ref(''), invitationIssuedPassword = ref('')
const stores = ref<Awaited<ReturnType<typeof fetchStores>>>([])
const roleAssignment = ref(emptyAssignments())
const invitationError = ref('')
const invitationForm = ref({ phone: '', nickname: '', assignments: emptyAssignments(), password: '', reason: '' })
function cleanFilter(value: string) { const normalized = value.trim(); return normalized && normalized !== 'all' ? normalized : undefined }
async function loadRoles() { roles.value = normalizeSystemRoleListPayload(await fetchSystemRoles()).roles }
async function loadAccounts() { if (evaluateSystemAccountsLoad({ loading: loading.value }).status === 'busy') return; loading.value = true; errorMessage.value = ''; try { const payload = await fetchSystemAccounts({ keyword: keyword.value, userType: cleanFilter(userTypeFilter.value), status: cleanFilter(statusFilter.value), page: 1, pageSize: pagination.value.pageSize }); const normalized = normalizeSystemAccountListPayload(payload, pagination.value); accounts.value = normalized.accounts; pagination.value = normalized.pagination } catch (error) { errorMessage.value = error instanceof Error ? error.message : '系统账号加载失败' } finally { loading.value = false } }
async function handleStatus(account: SystemAccountRecord, status: 'active' | 'disabled' | 'frozen') { const prompt = await ElMessageBox.prompt('请输入变更原因', '账号状态变更', { confirmButtonText: '确认', cancelButtonText: '取消', inputType: 'textarea' }).catch(() => null); if (!prompt) return; const plan = buildSystemAccountStatusUpdatePlan({ activeAccountId: activeAccountId.value, account, status, reason: prompt.value }); if (plan.status !== 'ready') { errorMessage.value = '账号状态变更参数不完整'; return } activeAccountId.value = plan.payload.accountId; try { await updateSystemAccountStatus(plan.payload); ElMessage.success('账号状态已更新'); await loadAccounts() } catch (error) { errorMessage.value = error instanceof Error ? error.message : '账号状态更新失败' } finally { activeAccountId.value = '' } }
async function openRoleDrawer(account: SystemAccountRecord) { if (!roles.value.length) await loadRoles(); if (!account.assignments) { errorMessage.value = '无法读取当前范围授权，请刷新后重试'; return }; roleAssignment.value = copyAssignments(account.assignments); selectedAccount.value = account; roleReason.value = ''; roleDrawerVisible.value = true }
async function saveRoles() { if (activeAccountId.value) return; const accountId = selectedAccount.value?.id; if (!accountId || !completeAssignments(roleAssignment.value) || !roleReason.value.trim()) { ElMessage.warning('请配置每个范围的角色，并填写变更原因'); return }; activeAccountId.value = accountId; try { await updateSystemAccountRoles({accountId, assignments: roleAssignment.value, reason: roleReason.value.trim()}); ElMessage.success('角色绑定已更新'); roleDrawerVisible.value = false; await loadAccounts() } catch (error) { errorMessage.value = error instanceof Error ? error.message : '角色绑定更新失败' } finally { activeAccountId.value = '' } }
async function openPermissionExplanation(account: SystemAccountRecord) { activeOperation.value = `permission:${account.id}`; try { permissionExplanation.value = normalizeSystemAccountPermissionExplanationPayload(await fetchSystemAccountPermissions(account.id)); permissionDrawerVisible.value = true } catch (error) { errorMessage.value = error instanceof Error ? error.message : '权限解释加载失败' } finally { activeOperation.value = '' } }
async function openInviteDrawer() { if (!roles.value.length) await loadRoles(); invitationForm.value = { phone: '', nickname: '', assignments: emptyAssignments(), password: '', reason: '' }; invitationIssuedPassword.value = ''; invitationError.value = ''; errorMessage.value = ''; inviteDrawerVisible.value = true }
async function submitInvitation() {
  if (activeOperation.value) return
  invitationError.value = ''
  errorMessage.value = ''
  invitationIssuedPassword.value = ''
  const form = invitationForm.value
  if (!/^1[3-9]\d{9}$/.test(form.phone.trim())) {
    invitationError.value = '请输入11位有效手机号'
    ElMessage.warning(invitationError.value)
    return
  }
  if (!completeAssignments(form.assignments) || ![form.nickname, form.password, form.reason].every(v => v.trim())) {
    invitationError.value = '请填写全部邀请资料并配置工作范围与角色'
    ElMessage.warning(invitationError.value)
    return
  }
  activeOperation.value = 'invite'
  try {
    const result = await inviteSystemAccount(form)
    invitationIssuedPassword.value = result.issuedPassword
    ElMessage.success('账号邀请已创建，初始密码已发放')
    await loadAccounts()
  } catch (error) {
    invitationError.value = error instanceof Error ? error.message : '账号邀请失败'
    errorMessage.value = invitationError.value
  } finally {
    activeOperation.value = ''
  }
}
async function handlePasswordReset(account: SystemAccountRecord) { const password = await ElMessageBox.prompt('请输入新密码', '密码发放 / 重置', { confirmButtonText: '继续', cancelButtonText: '取消', inputType: 'password' }).catch(() => null); if (!password) return; const reason = await ElMessageBox.prompt('请输入重置原因', '密码发放 / 重置', { confirmButtonText: '确认重置', cancelButtonText: '取消', inputType: 'textarea' }).catch(() => null); if (!reason) return; const plan = buildSystemAccountPasswordResetPlan({ activeOperation: activeOperation.value, account, password: password.value, reason: reason.value }); if (plan.status !== 'ready') { errorMessage.value = '密码重置参数不完整'; return } activeOperation.value = `password:${account.id}`; try { const result = await resetSystemAccountPassword(plan.payload); ElMessage.success(`密码已重置，新密码：${result.issuedPassword}`); await loadAccounts() } catch (error) { errorMessage.value = error instanceof Error ? error.message : '密码重置失败' } finally { activeOperation.value = '' } }
onMounted(async () => { await Promise.all([loadRoles(), loadAccounts(), fetchStores().then(result => { stores.value = result }).catch(() => { errorMessage.value = '门店列表读取失败' })]) })
</script>

<style scoped>
.page,
.toolbar,
.drawer-form {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: minmax(160px, 220px) 140px 140px auto auto;
  gap: 8px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.role-tag {
  margin: 2px 4px 2px 0;
}

@media (max-width: 1100px) {
  .toolbar {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar__actions {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }
}
.page > :deep(.el-table) {
  width: 100%;
  min-width: 0;
  border-radius: var(--dd-radius-lg);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-text-color: var(--dd-ink);
}

.page > :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}
</style>
