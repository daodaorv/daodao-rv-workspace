<template>
  <details v-if="auth.hasPermission('handoff.finance.view')"><summary>导出对账流水</summary>
    <form @submit.prevent="download"><label>开始日期<input v-model="from" type="date" required></label>
      <label>结束日期（含当日）<input v-model="to" type="date" :min="from" required></label>
      <button :disabled="busy">导出当前工作范围流水</button><p v-if="error" role="alert">{{ error }}</p>
    </form>
  </details>
</template>
<script setup lang="ts">
import {ref} from 'vue'
import {requestBlob} from '@/api/http'
import {useAuthStore} from '@/stores/auth'
const auth=useAuthStore(),from=ref(''),to=ref(''),busy=ref(false),error=ref('')
async function download(){
  busy.value=true;error.value=''
  try{
    const start=new Date(from.value+'T00:00:00'),end=new Date(to.value+'T00:00:00')
    end.setDate(end.getDate()+1)
    const query=new URLSearchParams({from:start.toISOString(),to:end.toISOString()})
    const blob=await requestBlob('/admin/v1/handoff-services/finance/export?'+query)
    const url=URL.createObjectURL(blob),anchor=document.createElement('a')
    anchor.href=url;anchor.download=`取还车服务对账流水-${from.value}-${to.value}.csv`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }catch(e){error.value=e instanceof Error?e.message:'导出流水失败'}finally{busy.value=false}
}
</script>
