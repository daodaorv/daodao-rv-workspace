<template><div class="customer-select"><el-select :model-value="modelValue||undefined" :loading="loading" filterable clearable placeholder="请选择买方账号" @update:model-value="select"><el-option v-for="item in users" :key="item.id" :value="item.id" :label="`${item.nickname||'未设置昵称'} · ${item.phone}`"/></el-select><small v-if="error">{{ error }}</small></div></template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchAdminUsers } from '@/api/users'
defineProps<{modelValue?:string}>();const emit=defineEmits<{ 'update:modelValue':[value:string] }>();const users=ref<Array<{id:string;phone:string;nickname:string}>>([]),loading=ref(false),error=ref('')
function select(value:string|undefined){emit('update:modelValue',value||'')}
async function load(){loading.value=true;try{const result=await fetchAdminUsers({page:1,pageSize:50,userType:'customer',status:'active'});users.value=result.users}catch(e){error.value=e instanceof Error?e.message:'买方账号加载失败'}finally{loading.value=false}}
onMounted(load)
</script>
<style scoped>.customer-select{display:grid;gap:6px;width:100%}.customer-select :deep(.el-select){width:100%}small{color:#b42318}</style>
