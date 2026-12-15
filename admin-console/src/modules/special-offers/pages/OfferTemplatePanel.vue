<template>
  <section class="template-panel">
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <header>
      <div><h3>通用内容与整备时间</h3><p>仅影响新报价和新订单，已成交条款保持不变。</p></div>
      <el-button :loading="loading" @click="reload">重新读取</el-button>
    </header>
    <div v-if="draft" class="layout">
      <el-form label-position="top" :disabled="loading">
        <el-form-item label="整备时长（分钟）">
          <el-input-number v-model="draft.turnaroundMinutes" :min="1" :max="10080" :precision="0" :value-on-clear="null" />
          <span>留空时不允许连续排单。设置后请确认门店可以按时完成整备。</span>
        </el-form-item>
        <el-form-item label="套餐公告">
          <el-input v-model="draft.announcement" type="textarea" :rows="2" maxlength="500" show-word-limit />
        </el-form-item>
        <div class="heading"><b>套餐包含</b><el-button link type="primary" :disabled="draft.packageIncludes.length >= 20" @click="draft.packageIncludes.push({name:'',description:''})">添加包含项目</el-button></div>
        <div v-for="(item,i) in draft.packageIncludes" :key="i" class="row">
          <el-input v-model="item.name" placeholder="名称" maxlength="60" aria-label="包含项目名称" />
          <el-input v-model="item.description" placeholder="说明" maxlength="300" aria-label="包含项目说明" />
          <el-button link @click="draft.packageIncludes.splice(i,1)">移除</el-button>
        </div>
        <div class="heading"><b>预订须知</b><el-button link type="primary" :disabled="draft.bookingNotices.length >= 20" @click="draft.bookingNotices.push('')">添加须知</el-button></div>
        <div v-for="(_,i) in draft.bookingNotices" :key="i" class="row">
          <el-input v-model="draft.bookingNotices[i]" placeholder="请输入须知" aria-label="须知内容" maxlength="300" />
          <el-button link @click="draft.bookingNotices.splice(i,1)">移除</el-button>
        </div>
        <p>可用变量：{租期天数}、{取车门店}、{还车门店}、{套餐价}</p>
        <el-button type="primary" :loading="loading" @click="publish">发布新版本</el-button>
      </el-form>
      <aside>
        <small>预览示例 · 当前版本 {{ draft.version }}</small>
        <h3>上海 → 杭州 4 天</h3>
        <p>{{ render(draft.announcement) }}</p>
        <h4>套餐包含</h4>
        <p v-for="(item,i) in draft.packageIncludes" :key="i">{{ render(item.name) }} · {{ render(item.description) }}</p>
        <h4>预订须知</h4>
        <p v-for="(item,i) in draft.bookingNotices" :key="i">{{ i+1 }}. {{ render(item) }}</p>
        <h4>历史版本</h4>
        <p v-if="!history.length">暂无历史版本</p>
        <div v-for="item in history" :key="item.version" class="history">
          <span>版本 {{ item.version }} · {{ item.announcement }}</span>
          <el-button type="primary" link :disabled="loading" @click="restore(item)">载入此版本</el-button>
        </div>
        <p>载入后请核对预览，点击“发布新版本”才会生效。</p>
      </aside>
    </div>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElMessageBox } from 'element-plus'
import type { OfferTemplate, OfferTemplateWithHistory } from '@/api/types/special-offers'
import { fetchSpecialOfferTemplate, saveSpecialOfferTemplate } from '@/api/special-offers'
import { renderOfferText } from '../special-offer-page-logic'

const emit = defineEmits<{published:[]}>()
const draft = ref<OfferTemplate>()
const history = ref<OfferTemplate[]>([])
const loading = ref(false)
const error = ref('')
function render(text:string) {
  return renderOfferText(text,{days:4,price:1880,pickup:'上海示例店',destination:'杭州示例店'})
}
function copy(item:OfferTemplate, version = item.version) {
  draft.value = {
    version, turnaroundMinutes:item.turnaroundMinutes, announcement:item.announcement,
    packageIncludes:item.packageIncludes.map(i=>({...i})), bookingNotices:[...item.bookingNotices]
  }
}
async function restore(item:OfferTemplate) {
  if (!draft.value || !await confirmAction('载入后将覆盖当前未发布内容，继续吗？')) return
  copy(item, draft.value.version)
}
function apply(result:OfferTemplateWithHistory) {
  copy(result)
  history.value=result.history
}
async function confirmAction(message:string) {
  try {
    await ElMessageBox.confirm(message, '确认操作', {confirmButtonText:'确认',cancelButtonText:'取消'})
    return true
  } catch { return false }
}
async function reload() {
  if (loading.value || (draft.value && !await confirmAction('重新读取将清除当前修改，继续吗？'))) return
  loading.value=true
  error.value=''
  try { apply(await fetchSpecialOfferTemplate()) }
  catch(e) { error.value=e instanceof Error ? e.message : '通用设置加载失败，请重试' }
  finally { loading.value=false }
}
async function publish() {
  const input=draft.value
  if (!input || loading.value) return
  if (!input.announcement.trim() || !input.packageIncludes.length || !input.bookingNotices.length ||
      input.packageIncludes.some(i=>!i.name.trim() || !i.description.trim()) || input.bookingNotices.some(i=>!i.trim())) {
    ElMessage.warning('请填写公告、套餐包含和预订须知，或移除空行')
    return
  }
  if (!await confirmAction('发布将同步影响所有特惠套餐的新报价，确认发布吗？')) return
  loading.value=true
  error.value=''
  try {
    apply(await saveSpecialOfferTemplate({...input,turnaroundMinutes:input.turnaroundMinutes ?? null}))
    emit('published')
    ElMessage.success('已发布通用设置')
  } catch(e) { error.value=e instanceof Error ? e.message : '发布失败，修改已保留' }
  finally { loading.value=false }
}
onMounted(reload)
</script>
<style scoped>
.template-panel {padding:24px;background:var(--dd-surface);border:1px solid var(--dd-line);border-radius:var(--dd-radius-lg)}
.layout {display:grid;grid-template-columns:3fr 2fr;gap:32px}
header,.row,.heading,.history {display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.row .el-input:first-child:nth-last-child(3){max-width:32%}
.heading {margin-top:18px}
small,p,.el-form-item span{font-size:14px;color:var(--dd-text-secondary);line-height:1.6}
aside {padding:20px;background:var(--dd-teal-50);border-radius:var(--dd-radius-lg);overflow-wrap:anywhere}
h3 {margin:10px 0}
@media(max-width:900px){.layout{grid-template-columns:1fr}}
</style>
