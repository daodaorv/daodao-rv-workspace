<template>
  <el-button v-if="['requested','confirmed'].includes(appointment.status)" link @click="open">确认 / 改期 / 登记结果</el-button>
  <el-dialog v-model="visible" title="看车预约跟进" width="540px" append-to-body>
    <el-form label-width="100px">
      <el-form-item label="预约时间">{{ time(appointment.startsAt) }} 至 {{ time(appointment.endsAt) }}</el-form-item>
      <el-form-item label="操作"><el-select v-model="action" @change="loadSlots"><el-option v-if="appointment.status==='requested'" label="确认看车" value="confirm"/><el-option label="改期（重新确认）" value="reschedule"/><el-option v-if="appointment.status==='confirmed'" label="登记到店结果" value="result"/><el-option label="取消预约" value="cancel"/></el-select></el-form-item>
      <el-form-item v-if="action==='reschedule'" label="新时段"><el-select v-model="slotId" :loading="loading" placeholder="选择门店可预约时段"><el-option v-for="slot in slots" :key="slot.id" :value="slot.id" :label="`${time(slot.startsAt)} · 剩余${slot.remaining}位`"/></el-select></el-form-item>
      <el-form-item v-if="action==='result'" label="到店结果"><el-select v-model="status"><el-option label="已到店完成看车" value="completed"/><el-option label="预约结束后未到店" value="no_show"/></el-select></el-form-item>
      <el-form-item label="操作说明"><el-input v-model="reason" type="textarea" maxlength="300"/></el-form-item>
    </el-form>
    <template #footer><el-button @click="visible=false">返回</el-button><el-button type="primary" :loading="saving" @click="save">确认保存</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { actOnMallAppointment, getMallAppointmentSlots, type MallViewingAppointment } from '@/api/sales-orders'
const props=defineProps<{appointment:MallViewingAppointment}>()
const emit=defineEmits<{changed:[]}>()
const visible=ref(false),saving=ref(false),loading=ref(false),reason=ref(''),slotId=ref('')
const action=ref<'confirm'|'reschedule'|'result'|'cancel'>('confirm'),status=ref<'completed'|'no_show'>('completed')
const slots=ref<Array<{id:string;startsAt:string;endsAt:string;remaining:number}>>([])
const time=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
function open(){reason.value='';slotId.value='';action.value=props.appointment.status==='requested'?'confirm':'reschedule';visible.value=true;void loadSlots()}
async function loadSlots(){if(action.value!=='reschedule')return;loading.value=true;try{slots.value=(await getMallAppointmentSlots(props.appointment.listingId)).items.filter(slot=>slot.remaining>0||slot.id===props.appointment.slotId)}catch(e){ElMessage.error(e instanceof Error?e.message:'时段加载失败')}finally{loading.value=false}}
async function save(){if(saving.value)return;if(!reason.value.trim()||(action.value==='reschedule'&&!slotId.value)){ElMessage.warning('请选择目标并填写操作说明');return}saving.value=true;try{await actOnMallAppointment(props.appointment.id,action.value,{expectedVersion:props.appointment.updatedAt,reason:reason.value.trim(),...(action.value==='reschedule'?{slotId:slotId.value}:{}),...(action.value==='result'?{status:status.value}:{})});visible.value=false;emit('changed')}catch(e){ElMessage.error(e instanceof Error?e.message:'保存失败')}finally{saving.value=false}}
</script>
