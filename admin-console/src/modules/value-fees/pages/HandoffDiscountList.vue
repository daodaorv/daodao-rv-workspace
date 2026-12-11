<template>
  <el-button @click="open">付款方折扣名单</el-button>
  <el-drawer v-model="visible" title="付款方折扣名单" size="min(640px, 100vw)">
    <p>按实际付款方对整张服务单打折，含停车费。新折扣从下一张服务单生效。</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <el-button type="primary" :disabled="loading" @click="adding=true">新增白名单付款方</el-button>
    <div v-if="adding">
      <el-select v-model="selected" filterable placeholder="搜索并选择未加入的付款合作方" aria-label="付款合作方" style="width:100%">
        <el-option v-for="p in partners.filter(p=>p.version===0)" :key="p.id" :value="p.id" :label="p.name"/>
      </el-select>
      <p v-if="!partners.some(p=>p.version===0)">没有可添加的付款方，请先在合作商管理中建立并启用合作方。</p>
      <label>应付比例 <el-input-number v-model="percent" :min="0" :max="100" :precision="2"/> %</label>
      <el-button :disabled="!selected || loading" @click="add">确认加入</el-button>
      <el-button :disabled="loading" @click="adding=false">取消</el-button>
    </div>
    <el-table :data="partners.filter(p=>p.version>0)" v-loading="loading" empty-text="尚未添加白名单付款方">
      <el-table-column prop="name" label="付款合作方"/>
      <el-table-column label="应付比例"><template #default="{row}">
        <el-input-number v-model="row.percent" aria-label="应付比例" :min="0" :max="100" :precision="2"/> %
      </template></el-table-column>
      <el-table-column label="操作" width="80"><template #default="{row}">
        <el-button link :disabled="loading" @click="save(row)">保存</el-button>
      </template></el-table-column>
    </el-table>
    <p>80% 为八折，0% 为全免，100% 为原价。</p>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'

interface Partner { id:string; name:string; handoffDiscounts:{version:number;discountBps:number}[] }
interface Row { id:string; name:string; version:number; percent:number }
const base = '/admin/v1/handoff-services/payer-discounts'
const visible = ref(false), loading = ref(false), error = ref('')
const partners = ref<Row[]>([])
const adding=ref(false), selected=ref(''), percent=ref<number>()
async function add() {
  const row=partners.value.find(p=>p.id===selected.value && p.version===0)
  if (!row || percent.value==null || !Number.isFinite(percent.value)) { ElMessage.warning('请选择付款方并填写应付比例'); return }
  row.percent=percent.value
  await save(row)
  if(row.version>0){adding.value=false;selected.value='';percent.value=undefined}
}
async function open() {
  adding.value=false; selected.value=''; percent.value=undefined
  visible.value = true
  loading.value = true
  error.value = ''
  partners.value = []
  try {
    const data = await request<Partner[]>(base)
    partners.value = data.map(({id,name,handoffDiscounts:[rule]})=>({
      id,name,version:rule?.version ?? 0,percent:(rule?.discountBps ?? 10000)/100
    }))
  } catch(e) { error.value = e instanceof Error ? e.message : '读取折扣名单失败' }
  finally { loading.value = false }
}
async function save(row:Row) {
  if (!Number.isFinite(row.percent)) { ElMessage.warning('请输入应付比例'); return }
  loading.value = true
  error.value = ''
  try {
    const data = await request<{version:number}>(base+'/'+encodeURIComponent(row.id),{
      method:'PUT',body:JSON.stringify({expectedVersion:row.version,discountBps:Math.round(row.percent*100)})
    })
    row.version = data.version
    ElMessage.success('折扣已保存')
  } catch(e) { error.value = e instanceof Error ? e.message : '保存折扣失败' }
  finally { loading.value = false }
}
</script>

