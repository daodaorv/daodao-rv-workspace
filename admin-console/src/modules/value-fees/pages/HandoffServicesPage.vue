<template><section><h1>取还车服务</h1><el-tabs v-model="tab"><el-tab-pane v-if="canManage || canDiscount" label="服务项目" name="projects"/><el-tab-pane v-if="canViewOrders || canCreateOrders" label="服务单" name="orders"/></el-tabs><template v-if="tab==='orders'"><HandoffExternalOrderForm v-if="canCreateOrders" @created="listVersion++"/><HandoffOrderList v-if="canViewOrders" :key="listVersion"/></template><template v-else-if="canManage || canDiscount"><h2>服务项目</h2><template v-if="canManage"><el-button type="primary" @click="edit()">新增服务项目</el-button><el-button @click="load">刷新</el-button><p role="alert">{{ error }}</p>
<el-table :data="items"><el-table-column label="项目及验收要求"><template #default="{row}"><strong>{{row.revisions[0].name}}</strong><p>{{row.revisions[0].acceptance}}</p></template></el-table-column><el-table-column label="对外价"><template #default="{row}">¥{{(row.revisions[0].externalCents/100).toFixed(2)}} / {{units[row.revisions[0].unit]}}</template></el-table-column><el-table-column label="门店结算价"><template #default="{row}">¥{{(row.revisions[0].storeCents/100).toFixed(2)}} / {{units[row.revisions[0].unit]}}</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{row.active?'启用':'停用'}} · 版本 {{row.currentVersion}}</template></el-table-column><el-table-column label="操作"><template #default="{row}"><el-button link @click="edit(row)">编辑项目</el-button></template></el-table-column></el-table>
<el-dialog v-model="show" :title="current?'编辑服务项目':'新增服务项目'"><el-form label-position="top"><el-form-item label="项目名称"><el-input v-model="f.name" maxlength="100"/></el-form-item><el-form-item label="服务内容及验收要求"><el-input type="textarea" v-model="f.acceptance" maxlength="4000"/></el-form-item><el-form-item label="单位"><el-select v-model="f.unit" :disabled="current?.revisions[0]?.trigger==='parking_entry'"><el-option v-for="(label,key) in units" :key="key" :value="key" :label="label"/></el-select></el-form-item><el-form-item :label="f.unit === 'day' ? '对外日价（元/天）' : '对外价（元）'"><el-input-number v-model="f.external" :min="0" :precision="2"/></el-form-item><el-form-item :label="f.unit === 'day' ? '门店结算日价（元/天）' : '门店结算价（元）'"><el-input-number v-model="f.store" :min="0" :precision="2"/></el-form-item><el-form-item label="试算折扣（%）"><el-input-number v-model="previewPercent" :min="0" :max="100" :precision="2"/></el-form-item><el-button :disabled="f.external == null || f.store == null || previewPercent == null" @click="previewPrice">预览每单位分账</el-button><p v-if="quote" role="status">每单位预计：付款方 ¥{{(quote.payerCents/100).toFixed(2)}}，门店 ¥{{(quote.storeCents/100).toFixed(2)}}，平台差额 ¥{{(quote.platformCents/100).toFixed(2)}}。仅试算，不保存。</p><el-checkbox v-if="current" v-model="f.active">启用此项目</el-checkbox></el-form><template #footer><el-button @click="show=false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存项目</el-button></template></el-dialog></template><HandoffDiscountList v-if="canDiscount"/></template></section></template>
<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {ElMessage} from 'element-plus'
import {request} from '@/api/http'
import HandoffExternalOrderForm from './HandoffExternalOrderForm.vue'
import HandoffDiscountList from './HandoffDiscountList.vue'
import HandoffOrderList from './HandoffOrderList.vue'
import {useAuthStore} from '@/stores/auth'
const auth=useAuthStore(),canManage=computed(()=>auth.hasPermission('handoff.catalog.manage')),tab=ref(canManage.value?'projects':'orders')
const canDiscount = computed(() => auth.hasPermission('handoff.discounts.manage'))
const canViewOrders = computed(() => (auth.hasPermission('handoff.orders.view') || auth.hasPermission('handoff.finance.view')))
const canCreateOrders = computed(() => auth.hasPermission('handoff.orders.create'))
const listVersion = ref(0)
const base='/admin/v1/handoff-services/projects'
const units:Record<string,string>={occurrence:'次',vehicle:'车',day:'天'}
interface Project {code:string;currentVersion:number;active:boolean;revisions:{name:string;acceptance:string;unit:string;trigger:string;externalCents:number;storeCents:number}[]}
const empty=()=>({name:'',acceptance:'',unit:'occurrence',external:undefined as number|undefined,store:undefined as number|undefined,active:true})
const current=ref<Project>(),f=ref(empty()),items=ref<Project[]>([]),error=ref(''),show=ref(false),saving=ref(false),code=ref('')
const previewPercent=ref<number|undefined>(100),quote=ref<{payerCents:number;storeCents:number;platformCents:number}>()
let previewGeneration=0
watch([()=>f.value.external,()=>f.value.store,previewPercent,show],()=>{previewGeneration++;quote.value=undefined},{flush:'sync'})
async function previewPrice(){
  if(f.value.external==null || f.value.store==null || previewPercent.value==null)return
  const generation=++previewGeneration
  try{const result=await request<NonNullable<typeof quote.value>>(base+'/preview',{method:'POST',body:JSON.stringify({externalCents:Math.round(f.value.external*100),storeCents:Math.round(f.value.store*100),discountBps:Math.round(previewPercent.value*100)})});if(generation===previewGeneration)quote.value=result}catch(e){if(generation===previewGeneration)ElMessage.error(e instanceof Error?e.message:'试算失败')}
}
async function load(){try{items.value=await request<Project[]>(base);error.value=''}catch(e){error.value=e instanceof Error?e.message:'读取失败'}}
function edit(p?:Project){previewPercent.value=100;current.value=p;f.value=empty();code.value=p?.code??'svc_'+crypto.randomUUID().split('-').join('');if(p){const r=p.revisions[0];f.value={name:r.name,acceptance:r.acceptance,unit:r.unit,external:r.externalCents/100,store:r.storeCents/100,active:p.active}}show.value=true}
async function save(){if(saving.value)return;const {external,store,active,...data}=f.value;if(!data.name.trim()||!data.acceptance.trim()||external==null||store==null){ElMessage.warning('请填写名称、验收要求及两套价格');return}const p=current.value;saving.value=true;try{await request(base+(p?'/'+code.value:''),{method:p?'PATCH':'POST',body:JSON.stringify({...data,externalCents:Math.round(external*100),storeCents:Math.round(store*100),...(p?{expectedVersion:p.currentVersion,active}:{code:code.value})})});show.value=false;await load();ElMessage.success('项目已保存')}catch(e){ElMessage.error(e instanceof Error?e.message:'保存失败')}finally{saving.value=false}}
watch([canManage,canDiscount], ([allowed,discount])=>{tab.value=allowed || discount?'projects':'orders';show.value=false;items.value=[];if(allowed)void load()},{immediate:true})
</script>
