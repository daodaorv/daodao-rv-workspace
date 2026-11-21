<template>
  <section class="page">
    <el-tabs v-model="tab" @tab-change="syncTab">
      <el-tab-pane name="services" label="服务项目" />
      <el-tab-pane v-if="canManagePackages" name="packages" label="整备套餐" />
    </el-tabs>
    <CleaningPackagesPanel v-if="tab === 'packages' && canManagePackages" />
    <div v-if="tab === 'services'">
    <header><div><h1>平台服务项目目录</h1><p>统一维护合作服务、履约服务和售后服务项目；系统内部保留编码，界面统一显示中文名称。</p></div><el-button type="primary" @click="openCreate">新增服务项目</el-button></header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div class="table-scroll"><el-table :data="items" v-loading="loading" empty-text="暂无服务项目">
      <el-table-column prop="serviceCode" label="系统编码" width="180" /><el-table-column prop="name" label="服务名称" />
      <el-table-column label="业务类别"><template #default="{ row }">{{ categoryLabels[row.category] || row.category }}</template></el-table-column>
      <el-table-column label="适用业务线"><template #default="{ row }">{{ row.businessLines.map((line: string) => businessLineLabels[line] || line).join('、') }}</template></el-table-column>
      <el-table-column label="执行要求"><template #default="{ row }">{{ row.requiresExecutor ? '需要执行主体' : '无需执行主体' }}</template></el-table-column>
      <el-table-column label="支持流程" min-width="200"><template #default="{ row }">{{ row.supportedFlows.length ? row.supportedFlows.map((flow: SupportedServiceFlow) => flowLabels[flow]).join('、') : '仅标准定义，未接入执行' }}</template></el-table-column>
      <el-table-column prop="customerVisible" label="允许合作方向平台预约此服务" min-width="180"><template #default="{ row }">{{ row.customerVisible ? '是' : '否' }}</template></el-table-column>
      <el-table-column label="状态"><template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ statusLabels[row.status] }}</el-tag></template></el-table-column>
      <el-table-column label="操作" width="160"><template #default="{ row }"><el-button link type="primary" @click="openEdit(row)">编辑</el-button><el-button link type="danger" @click="remove(row)">删除</el-button></template></el-table-column>
    </el-table></div>
    <el-dialog v-model="visible" :title="editing ? '编辑服务项目' : '新增服务项目'" width="520px">
      <el-form label-position="top">
        <el-form-item v-if="editing" label="系统编码"><el-input :model-value="form.serviceCode" disabled /></el-form-item>
        <el-form-item v-else><span class="helper">系统将在保存时自动生成服务编码，编码用于内部关联，日常操作请使用服务名称。</span></el-form-item>
        <el-form-item label="服务名称"><el-input v-model="form.name" /></el-form-item>
        <el-form-item label="业务类别"><el-select v-model="form.category"><el-option label="合作服务" value="cooperation" /><el-option label="履约服务" value="fulfillment" /><el-option label="售后服务" value="aftersale" /></el-select></el-form-item>
        <el-form-item label="适用业务线"><el-select v-model="form.businessLines" multiple><el-option label="租赁业务" value="rental" /><el-option label="合作业务" value="cooperation" /><el-option label="售后业务" value="aftersale" /></el-select></el-form-item>
        <el-form-item label="执行要求"><el-switch v-model="form.requiresExecutor" /><span class="switch-label">{{ form.requiresExecutor ? '需要执行主体' : '无需执行主体' }}</span></el-form-item>
        <el-form-item label="状态"><el-switch v-model="form.status" active-value="active" inactive-value="inactive" /><span class="switch-label">{{ statusLabels[form.status] }}</span></el-form-item>
        <el-form-item label="允许合作方向平台预约此服务"><el-switch v-model="form.customerVisible" /></el-form-item>
        <p class="helper">预约设置仍需结合业务入口、合作方能力和有效报价校验。新增标准不自动接入执行流程；支持流程以服务端处理器为准。</p>
      </el-form>
      <template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createServiceCatalog, listServiceCatalog, updateServiceCatalog, deleteServiceCatalog, type ServiceCatalogInput, type ServiceCatalogItem, type SupportedServiceFlow } from '../../api/service-catalog'
const flowLabels: Record<SupportedServiceFlow, string> = { appointment: '合作预约', inquiry: '采购询价', work_order: '服务工单', fixed_package: '固定套餐' }
const CleaningPackagesPanel = defineAsyncComponent(() => import('./components/CleaningPackagesPanel.vue'))
const auth = useAuthStore(), route = useRoute(), router = useRouter()
const canManagePackages = computed(() => auth.hasPermission('fulfillment.dispatch'))
const tab = ref('services')
watch([() => route.query.tab, canManagePackages], () => {
  tab.value = route.query.tab === 'packages' && canManagePackages.value ? 'packages' : 'services'
}, { immediate: true })
function syncTab() { void router.replace({ query: { ...route.query, tab: tab.value } }) }
const categoryLabels: Record<string, string> = { cooperation: '合作服务', fulfillment: '履约服务', aftersale: '售后服务' }
const businessLineLabels: Record<string, string> = { rental: '租赁业务', cooperation: '合作业务', aftersale: '售后业务' }
const statusLabels: Record<string, string> = { active: '启用', inactive: '停用' }
const items = ref<ServiceCatalogItem[]>([]), loading = ref(false), saving = ref(false), visible = ref(false), editing = ref<ServiceCatalogItem | null>(null), error = ref('')
const blank = (): ServiceCatalogInput => ({ name: '', category: 'fulfillment', businessLines: ['rental'], requiresExecutor: true, customerVisible: false, status: 'active' })
const form = reactive<ServiceCatalogInput>(blank())
async function load() { loading.value = true; try { items.value = await listServiceCatalog({ status: 'all' }) } catch (e) { error.value = e instanceof Error ? e.message : '服务目录加载失败' } finally { loading.value = false } }
function openCreate() { editing.value = null; delete form.serviceCode; Object.assign(form, blank()); visible.value = true }
function openEdit(row: ServiceCatalogItem) { editing.value = row; Object.assign(form, { ...row, businessLines: [...row.businessLines] }); visible.value = true }
async function save() { saving.value = true; try { const payload: ServiceCatalogInput = { ...(form.serviceCode ? { serviceCode: form.serviceCode } : {}), name: form.name, category: form.category, businessLines: form.businessLines, requiresExecutor: form.requiresExecutor, customerVisible: form.customerVisible, status: form.status }; if (editing.value) await updateServiceCatalog(editing.value.id, payload); else await createServiceCatalog(payload); visible.value = false; await load(); ElMessage.success('保存成功') } catch (e) { error.value = e instanceof Error ? e.message : '保存失败' } finally { saving.value = false } }
async function remove(row: ServiceCatalogItem) { try { await ElMessageBox.confirm(`确定删除服务项目“${row.name}”吗？已关联合作方能力、执行主体或报价的项目不能删除。`, '删除服务项目', { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' }); await deleteServiceCatalog(row.id); await load(); ElMessage.success('删除成功') } catch (e) { if (e !== 'cancel' && e !== 'close') error.value = e instanceof Error ? e.message : '删除失败' } }
watch(tab, value => { if (value === 'services') void load() }, { immediate: true })
</script>
<style scoped>.page{padding:24px;min-width:0;max-width:100%;overflow-x:clip}header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}header>div{min-width:0}.table-scroll{min-width:0;max-width:100%;overflow-x:auto}.table-scroll :deep(.el-table){min-width:1120px}h1{margin:0}header p{color:#909399}.switch-label{margin-left:8px;color:#606266}.helper{color:#64748b;font-size:13px}@media (max-width:640px){.page{padding:14px}header{align-items:stretch}.table-scroll :deep(.el-table){min-width:900px}}</style>
