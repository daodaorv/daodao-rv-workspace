<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">角色权限</p>
        <h2>角色与动作权限</h2>
      </div>
      <div><el-button @click="loadRoles">刷新</el-button><el-button type="primary" :disabled="loading || !permissionCatalog.length" @click="openCreateDrawer">新建自定义角色</el-button></div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="roles" row-key="code" border empty-text="暂无角色数据">
      <el-table-column prop="name" label="角色" min-width="150" />
      <el-table-column prop="code" label="编码" min-width="160" />
      <el-table-column prop="type" label="类型" min-width="100" />
      <el-table-column prop="description" label="说明" min-width="240" />
      <el-table-column label="权限数" min-width="100">
        <template #default="{ row }">{{ row.permissions.length }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="120">
        <template #default="{ row }">
          <el-button link type="primary" @click="openPermissionDrawer(row)">权限</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="permissionDrawerVisible" size="520px" :title="selectedRole ? '权限配置' : '新建自定义角色'">
      <div class="drawer-form">
        <strong v-if="selectedRole">{{ selectedRole.name }}</strong>
        <template v-else><el-input v-model="roleName" maxlength="80" placeholder="角色名称" /><el-input v-model="description" maxlength="191" placeholder="角色说明（选填）" /></template>
        <el-select v-model="permissions" multiple filterable placeholder="搜索并选择操作权限" aria-label="操作权限">
          <el-option v-for="item in permissionCatalog" :key="item.actionCode" :value="item.actionCode" :label="`${item.label} · ${item.actionCode}${item.riskLevel === 'high' ? ' · 高风险' : ''}${item.requiresSecondConfirm ? ' · 二次确认' : ''}`" />
        </el-select>
        <el-input v-model="permissionReason" type="textarea" :rows="3" placeholder="变更原因" />
        <el-button type="primary" :loading="Boolean(activeRoleCode)" @click="savePermissions">
          保存权限
        </el-button>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDrawer, ElInput, ElMessage, ElTable, ElTableColumn, ElSelect, ElOption } from 'element-plus'
import { createSystemRole, fetchSystemRoles, updateSystemRolePermissions } from '@/api/system'
import type { SystemPermissionCatalogItem, SystemRoleRecord } from '@/api/types/system'
import {
  buildSystemRolePermissionUpdatePlan,
  normalizeSystemRoleListPayload
} from '../system-roles-page-logic'

const roles = ref<SystemRoleRecord[]>([])
const permissionCatalog = ref<SystemPermissionCatalogItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
const activeRoleCode = ref('')
const selectedRole = ref<SystemRoleRecord | null>(null)
const permissionDrawerVisible = ref(false)
const permissions = ref<string[]>([])
const roleName = ref(''), description = ref('')
const permissionReason = ref('')

async function loadRoles() {
  loading.value = true
  errorMessage.value = ''
  try {
    const normalized = normalizeSystemRoleListPayload(await fetchSystemRoles())
    roles.value = normalized.roles
    permissionCatalog.value = normalized.permissionCatalog
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '角色权限加载失败'
  } finally {
    loading.value = false
  }
}

function openCreateDrawer() {
  selectedRole.value = null
  roleName.value = description.value = permissionReason.value = ''
  permissions.value = []
  permissionDrawerVisible.value = true
}
function openPermissionDrawer(role: SystemRoleRecord) {
  selectedRole.value = role
  permissions.value = [...role.permissions]
  permissionReason.value = ''
  permissionDrawerVisible.value = true
}

async function savePermissions() {
  if (activeRoleCode.value) return
  if (!selectedRole.value) {
    if (!roleName.value.trim() || !permissions.value.length || !permissionReason.value.trim()) return ElMessage.warning('请填写角色名称、操作权限和变更原因')
    activeRoleCode.value = 'creating'
    try {
      await createSystemRole({ name: roleName.value.trim(), description: description.value.trim(), permissions: permissions.value, reason: permissionReason.value.trim() })
      permissionDrawerVisible.value = false
      ElMessage.success('角色已创建，尚未分配给员工')
      await loadRoles()
    } catch (error) { ElMessage.error(error instanceof Error ? error.message : '角色创建失败') }
    finally { activeRoleCode.value = '' }
    return
  }
  const plan = buildSystemRolePermissionUpdatePlan({
    activeRoleCode: activeRoleCode.value,
    role: selectedRole.value,
    permissions: permissions.value,
    reason: permissionReason.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '权限配置参数不完整'
    return
  }

  activeRoleCode.value = plan.payload.roleCode
  try {
    await updateSystemRolePermissions(plan.payload)
    ElMessage.success('角色权限已更新')
    permissionDrawerVisible.value = false
    await loadRoles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '角色权限更新失败'
  } finally {
    activeRoleCode.value = ''
  }
}

onMounted(loadRoles)
</script>

<style scoped>
.page,
.toolbar,
.drawer-form,
.permission-catalog {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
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

.drawer-form > strong {
  color: var(--dd-nav);
  font-size: var(--dd-pc-section);
}

.permission-catalog {
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 8px;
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
