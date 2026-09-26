<template>
  <section class="directory-page">
    <h1>导游与线路合作目录</h1>
    <el-alert title="这里只登记合作导游和合作线路，用于合作方资源关系管理；不会创建小程序可售旅游产品，也不配置价格、图片、团期或库存。面向游客售卖的线路请在“营地与旅游 → 旅游产品”维护。" :closable="false" />
    <el-tabs v-model="type" @tab-change="load"><el-tab-pane label="合作导游" name="guide" /><el-tab-pane label="合作线路" name="route" /></el-tabs>
    <el-form inline @submit.prevent="load"><el-form-item label="关键字"><el-input v-model="keyword" clearable /></el-form-item><el-button type="primary" @click="load">查询</el-button><el-button @click="visible=true">新增</el-button></el-form>
    <el-table :data="items" empty-text="暂无目录资料"><el-table-column prop="guideNo" label="编号" /><el-table-column prop="routeNo" label="编号" /><el-table-column prop="name" label="名称" /><el-table-column prop="phone" label="联系电话" /><el-table-column prop="departure" label="出发地" /><el-table-column prop="destination" label="目的地" /><el-table-column prop="status" label="状态" /></el-table>
    <el-dialog v-model="visible" :title="type==='guide'?'新增导游':'新增路线'" width="520px"><el-form label-position="top"><el-form-item label="编号"><el-input v-model="form.no" /></el-form-item><el-form-item label="名称"><el-input v-model="form.name" /></el-form-item><template v-if="type==='guide'"><el-form-item label="联系电话"><el-input v-model="form.phone" /></el-form-item></template><template v-else><el-form-item label="出发地"><el-input v-model="form.departure" /></el-form-item><el-form-item label="目的地"><el-input v-model="form.destination" /></el-form-item></template><el-form-item label="备注"><el-input v-model="form.remark" type="textarea" /></el-form-item></el-form><template #footer><el-button @click="visible=false">取消</el-button><el-button type="primary" @click="save">保存</el-button></template></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { createCooperationDirectory, listCooperationDirectories } from '../../api/cooperation'
const type=ref<'guide'|'route'>('guide'), keyword=ref(''), items=ref<Array<Record<string,string>>>([]), visible=ref(false)
const form=ref({no:'',name:'',phone:'',departure:'',destination:'',remark:''})
async function load(){items.value=await listCooperationDirectories(type.value,keyword.value)}
async function save(){if(!form.value.no.trim()||!form.value.name.trim())return;const body=type.value==='guide'?{resourceType:'guide',guideNo:form.value.no.trim(),name:form.value.name.trim(),phone:form.value.phone.trim()||null,remark:form.value.remark.trim()}:{resourceType:'route',routeNo:form.value.no.trim(),name:form.value.name.trim(),departure:form.value.departure.trim(),destination:form.value.destination.trim(),remark:form.value.remark.trim()};await createCooperationDirectory(body);visible.value=false;form.value={no:'',name:'',phone:'',departure:'',destination:'',remark:''};await load()}
onMounted(load)
</script>
<style scoped>.directory-page{padding:24px}.directory-page h1{margin-top:0}</style>
