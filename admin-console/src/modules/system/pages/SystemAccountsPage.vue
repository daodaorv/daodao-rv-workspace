<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">系统账号</p>
        <h2>账号状态与角色绑定</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称" @keyup.enter="loadAccounts" />
        <el-select v-model="userTypeFilter" placeholder="账号类型" @change="loadAccounts">
          <el-option label="全部类型" value="all" />
          <el-option label="PC 管理员" value="pc_admin" />
          <el-option label="移动管理员" value="mobile_admin" />
          <el-option label="用户" value="customer" />
        </el-select>
        <el-select v-model="statusFilter" placeholder="状态" @change="loadAccounts">
          <el-option label="全部状态" value="all" />
          <el-option label="正常" value="active" />
          <el-option label="停用" value="disabled" />
          <el-option label="冻结" value="frozen" />
        </el-select>
        <el-button type="primary" @click="loadAccounts">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="accounts" row-key="id" border empty-text="暂无系统账号">
      <el-table-column label="账号" min-width="200">
        <template #default="{ row }">
          <strong>{{ row.nickname || row.phone }}</strong>
          <small class="muted">{{ row.phone }}</small>
        </template>
      </el-table-column>
      <el-table-column prop="userType" label="类型" min-width="120" />
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="角色" min-width="220">
        <template #default="{ row }">
          <el-tag v-for="role in row.roles" :key="role.code" class="role-tag">{{ role.name }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="会话" min-width="160">
        <template #default="{ row }">
          活跃 {{ row.sessionSummary.activeSessionCount }}
          <small class="muted">{{ row.sessionSummary.lastLoginAt || '暂无登录记录' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="260">
        <template #default="{ row }">
          <el-button link type="primary" @click="openRoleDrawer(row)">角色</el-button>
          <el-button
            link
            type="warning"
            :loading="activeAccountId === row.id"
            @click="handleStatus(row, row.status === 'disabled' ? 'active' : 'disabled')"
          >
            {{ row.status === 'disabled' ? '启用' : '停用' }}
          </el-button>
          <el-button
            link
            :loading="activeAccountId === row.id"
            @click="handleStatus(row, row.status === 'frozen' ? 'active' : 'frozen')"
          >
            {{ row.status === 'frozen' ? '解冻' : '冻结' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="roleDrawerVisible" size="460px" title="角色绑定">
      <div class="drawer-form">
        <el-select v-model="selectedRoleCodes" multiple placeholder="选择角色">
          <el-option v-for="role in roles" :key="role.code" :label="role.name" :value="role.code" />
        </el-select>
        <el-input v-model="roleReason" type="textarea" :rows="3" placeholder="变更原因" />
        <el-button type="primary" :loading="activeAccountId === selectedAccount?.id" @click="saveRoles">
          保存角色
        </el-button>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { fetchSystemAccounts, fetchSystemRoles, updateSystemAccountRoles, updateSystemAccountStatus } from '@/api/system'
import type { SystemAccountRecord, SystemRoleRecord } from '@/api/types'
import {
  buildSystemAccountRoleUpdatePlan,
  buildSystemAccountStatusUpdatePlan,
  evaluateSystemAccountsLoad,
  normalizeSystemAccountListPayload
} from '../system-accounts-page-logic'
import { normalizeSystemRoleListPayload } from '../system-roles-page-logic'

const accounts = ref<SystemAccountRecord[]>([])
const roles = ref<SystemRoleRecord[]>([])
const keyword = ref('')
const userTypeFilter = ref('all')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const activeAccountId = ref('')
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const roleDrawerVisible = ref(false)
const selectedAccount = ref<SystemAccountRecord | null>(null)
const selectedRoleCodes = ref<string[]>([])
const roleReason = ref('')

function cleanFilter(value: string) {
  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

async function loadRoles() {
  const payload = await fetchSystemRoles()
  roles.value = normalizeSystemRoleListPayload(payload)
}

async function loadAccounts() {
  if (evaluateSystemAccountsLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemAccounts({
      keyword: keyword.value,
      userType: cleanFilter(userTypeFilter.value),
      status: cleanFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeSystemAccountListPayload(payload, pagination.value)
    accounts.value = normalized.accounts
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '系统账号加载失败'
  } finally {
    loading.value = false
  }
}

async function handleStatus(account: SystemAccountRecord, status: 'active' | 'disabled' | 'frozen') {
  const prompt = await ElMessageBox.prompt('请输入变更原因', '账号状态变更', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const plan = buildSystemAccountStatusUpdatePlan({
    activeAccountId: activeAccountId.value,
    account,
    status,
    reason: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '账号状态变更参数不完整'
    return
  }

  activeAccountId.value = plan.payload.accountId
  try {
    await updateSystemAccountStatus(plan.payload)
    ElMessage.success('账号状态已更新')
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '账号状态更新失败'
  } finally {
    activeAccountId.value = ''
  }
}

async function openRoleDrawer(account: SystemAccountRecord) {
  if (roles.value.length === 0) {
    await loadRoles()
  }
  selectedAccount.value = account
  selectedRoleCodes.value = account.roles.map((role) => role.code)
  roleReason.value = ''
  roleDrawerVisible.value = true
}

async function saveRoles() {
  const selectedRoles = roles.value.filter((role) => selectedRoleCodes.value.includes(role.code))
  const plan = buildSystemAccountRoleUpdatePlan({
    activeAccountId: activeAccountId.value,
    account: selectedAccount.value,
    roles: selectedRoles,
    reason: roleReason.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '角色绑定参数不完整'
    return
  }

  activeAccountId.value = plan.payload.accountId
  try {
    await updateSystemAccountRoles(plan.payload)
    ElMessage.success('角色绑定已更新')
    roleDrawerVisible.value = false
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '角色绑定更新失败'
  } finally {
    activeAccountId.value = ''
  }
}

onMounted(async () => {
  await Promise.all([loadRoles(), loadAccounts()])
})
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
  grid-template-columns: 220px 140px 140px auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.role-tag {
  margin: 2px 4px 2px 0;
}

@media (max-width: 920px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar__actions {
    grid-template-columns: 1fr;
  }
}
</style>
