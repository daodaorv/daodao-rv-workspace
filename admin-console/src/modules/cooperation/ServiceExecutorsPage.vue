<template>
  <section class="page">
    <div class="heading"><div><h1>服务执行目录</h1><p>登记整备、维修等工单的执行主体、服务范围和正式应付归属。</p></div><el-button type="primary" @click="openCreate">新增执行主体</el-button></div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar"><el-input v-model="keyword" clearable placeholder="编号或名称" @keyup.enter="load" /><el-select v-model="status" clearable placeholder="全部状态" @change="load"><el-option label="启用" value="active" /><el-option label="停用" value="inactive" /></el-select><el-button @click="load">刷新</el-button></div>
    <el-table :data="items" v-loading="loading" empty-text="暂无服务执行主体">
      <el-table-column prop="executorNo" label="执行编号" width="150" /><el-table-column prop="name" label="名称" min-width="160" />
      <el-table-column label="正式主体" min-width="190"><template #default="{ row }">{{ row.subjectType === 'account' ? `账号：${row.account?.nickname || row.account?.phone || row.accountId}` : `合作方：${row.partner?.name || row.partnerId}` }}</template></el-table-column>
      <el-table-column label="服务类型" min-width="180"><template #default="{ row }">{{ row.serviceTypes.map(typeLabel).join('、') }}</template></el-table-column>
      <el-table-column label="门店范围" width="110"><template #default="{ row }">{{ row.storeIds.length ? `${row.storeIds.length} 家` : '全平台' }}</template></el-table-column>
      <el-table-column prop="status" label="状态" width="90"><template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status === 'active' ? '启用' : '停用' }}</el-tag></template></el-table-column>
      <el-table-column label="操作" width="110" fixed="right"><template #default="{ row }"><el-button link type="primary" @click="openEdit(row)">{{ row.status === 'active' ? '编辑' : '启用/编辑' }}</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="visible" :title="editing ? '编辑服务执行主体' : '新增服务执行主体'" width="620px">
      <el-form label-position="top"><el-row :gutter="16"><el-col :span="12"><el-form-item label="执行编号"><el-input v-model="form.executorNo" /></el-form-item></el-col><el-col :span="12"><el-form-item label="名称"><el-input v-model="form.name" /></el-form-item></el-col></el-row>
        <el-form-item label="正式应付主体类型"><el-radio-group v-model="form.subjectType"><el-radio value="account">平台账号</el-radio><el-radio value="partner">合作方</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="form.subjectType === 'account'" label="执行账号"><el-select v-model="form.accountId" filterable clearable placeholder="选择账号" style="width:100%"><el-option v-for="user in users" :key="user.id" :label="`${user.nickname || '未命名'}（${user.phone}）`" :value="user.id" /></el-select></el-form-item>
        <el-form-item v-else label="合作方"><el-select v-model="form.partnerId" filterable clearable placeholder="选择合作方" style="width:100%"><el-option v-for="partner in partners" :key="partner.id" :label="`${partner.name}（${partner.partnerNo}）`" :value="partner.id" /></el-select></el-form-item>
        <el-form-item label="可执行服务类型"><el-checkbox-group v-model="form.serviceTypes"><el-checkbox value="cleaning">整备清洁</el-checkbox><el-checkbox value="repair">维修</el-checkbox><el-checkbox value="maintenance">维护</el-checkbox><el-checkbox value="inspection">检查</el-checkbox></el-checkbox-group></el-form-item>
        <el-form-item label="门店范围"><el-select v-model="form.storeIds" multiple filterable clearable placeholder="不选择表示全平台" style="width:100%"><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item>
        <el-row :gutter="16"><el-col :span="12"><el-form-item label="生效时间"><el-date-picker v-model="form.effectiveFrom" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" style="width:100%" /></el-form-item></el-col><el-col :span="12"><el-form-item label="失效时间"><el-date-picker v-model="form.effectiveTo" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" style="width:100%" /></el-form-item></el-col></el-row>
        <el-form-item label="状态"><el-switch v-model="form.status" active-value="active" inactive-value="inactive" /></el-form-item><el-form-item label="备注"><el-input v-model="form.remark" type="textarea" maxlength="500" /></el-form-item>
      </el-form><template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { listPartners } from '../../api/cooperation'
import { fetchAdminStores } from '../../api/store'
import { fetchAdminUsers } from '../../api/users'
import { createServiceExecutor, listServiceExecutors, updateServiceExecutor, type ServiceExecutorDirectory, type ServiceExecutorInput, type ServiceExecutorType } from '../../api/service-executors'
const items = ref<ServiceExecutorDirectory[]>([]), users = ref<Array<{ id: string; phone: string; nickname: string }>>([]), partners = ref<Array<{ id: string; name: string; partnerNo: string }>>([]), stores = ref<Array<{ id: string; name: string }>>([])
const loading = ref(false), saving = ref(false), visible = ref(false), editing = ref<string | null>(null), keyword = ref(''), status = ref(''), error = ref('')
const emptyForm = (): ServiceExecutorInput => ({ executorNo: '', name: '', subjectType: 'account', accountId: null, partnerId: null, status: 'active', effectiveFrom: null, effectiveTo: null, serviceTypes: ['cleaning'], storeIds: [], remark: '' })
const form = reactive<ServiceExecutorInput>(emptyForm())
const typeLabel = (value: ServiceExecutorType) => ({ cleaning: '整备清洁', repair: '维修', maintenance: '维护', inspection: '检查' }[value])
async function load() { loading.value = true; error.value = ''; try { items.value = await listServiceExecutors({ keyword: keyword.value, status: status.value }) } catch (e) { error.value = e instanceof Error ? e.message : '执行目录加载失败' } finally { loading.value = false } }
async function loadOptions() { const [userResult, partnerResult, storeResult] = await Promise.all([fetchAdminUsers({ page: 1, pageSize: 200, status: 'active' }), listPartners('', 1), fetchAdminStores({ page: 1, pageSize: 200 })]); users.value = userResult.users; partners.value = partnerResult.items; stores.value = storeResult.stores }
function resetForm() { Object.assign(form, emptyForm()) }
function openCreate() { editing.value = null; resetForm(); visible.value = true }
function openEdit(row: ServiceExecutorDirectory) { editing.value = row.id; Object.assign(form, { executorNo: row.executorNo, name: row.name, subjectType: row.subjectType, accountId: row.accountId, partnerId: row.partnerId, status: row.status, effectiveFrom: row.effectiveFrom, effectiveTo: row.effectiveTo, serviceTypes: [...row.serviceTypes], storeIds: [...row.storeIds], remark: row.remark }); visible.value = true }
async function save() { if (!form.executorNo.trim() || !form.name.trim() || !form.serviceTypes.length || (form.subjectType === 'account' ? !form.accountId : !form.partnerId)) { ElMessage.error('请完整填写编号、名称、主体和服务类型'); return } saving.value = true; try { if (editing.value) await updateServiceExecutor(editing.value, form); else await createServiceExecutor(form); visible.value = false; await load(); ElMessage.success('保存成功') } catch (e) { error.value = e instanceof Error ? e.message : '保存失败' } finally { saving.value = false } }
onMounted(() => { void Promise.all([load(), loadOptions()]) })
</script>
<style scoped>.page{padding:24px}.heading{display:flex;justify-content:space-between;align-items:flex-start}.heading h1{margin:0}.heading p{color:#909399;margin:8px 0 0}.toolbar{display:flex;gap:12px;margin:20px 0}.toolbar .el-input{width:240px}.toolbar .el-select{width:150px}</style>
