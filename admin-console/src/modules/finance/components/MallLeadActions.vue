<template>
  <el-button link @click="open">分配接待 / 更新阶段</el-button>
  <el-dialog v-model="visible" title="销售接待跟进" width="520px" append-to-body>
    <el-form label-width="100px">
      <el-form-item label="操作"><el-radio-group v-model="action"><el-radio label="assign">分配负责人</el-radio><el-radio label="stage">更新阶段</el-radio></el-radio-group></el-form-item>
      <el-form-item v-if="action==='assign'" label="负责人"><el-select v-model="assigneeId" filterable remote :remote-method="searchAssignees" :loading="loading" placeholder="搜索接待人员姓名"><el-option v-for="person in assignees" :key="person.id" :label="person.nickname" :value="person.id" /></el-select></el-form-item>
      <el-form-item v-else label="目标阶段"><el-select v-model="stage"><el-option v-for="item in stages" :key="item.value" :label="item.label" :value="item.value" /></el-select></el-form-item>
      <el-form-item label="跟进说明"><el-input v-model="reason" type="textarea" maxlength="300" /></el-form-item>
    </el-form>
    <template #footer><el-button @click="visible=false">返回</el-button><el-button type="primary" :loading="saving" @click="save">确认保存</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { assignMallLead, changeMallLeadStage, listMallLeadAssignees, type MallSalesLead } from '@/api/sales-orders'
const props = defineProps<{ lead: MallSalesLead }>()
const emit = defineEmits<{ changed: [] }>()
const visible = ref(false), saving = ref(false), loading = ref(false), action = ref('assign'), assigneeId = ref(''), stage = ref(''), reason = ref('')
const assignees = ref<Array<{ id: string; nickname: string }>>([])
const stages = [{ value: 'contacted', label: '已联系' }, { value: 'viewing', label: '看车跟进' }, { value: 'negotiating', label: '洽谈中' }, { value: 'lost', label: '未成交关闭' }]
async function searchAssignees(keyword = '') { loading.value = true; try { assignees.value = await listMallLeadAssignees(props.lead.id, keyword) } catch(e) { ElMessage.error(e instanceof Error ? e.message : '负责人加载失败') } finally { loading.value = false } }
function open() { assigneeId.value = props.lead.assigneeId ?? ''; stage.value = ''; reason.value = ''; visible.value = true; void searchAssignees() }
async function save() {
  if (saving.value) return
  if (!reason.value.trim() || !(action.value === 'assign' ? assigneeId.value : stage.value)) { ElMessage.warning('请选择操作目标并填写说明'); return }
  saving.value = true
  try { const shared = { expectedVersion: props.lead.updatedAt, reason: reason.value.trim() }; if (action.value === 'assign') await assignMallLead(props.lead.id, { ...shared, assigneeId: assigneeId.value }); else await changeMallLeadStage(props.lead.id, { ...shared, status: stage.value }); visible.value = false; emit('changed') } catch(e) { ElMessage.error(e instanceof Error ? e.message : '保存失败') } finally { saving.value = false }
}
</script>
