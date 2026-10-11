<template>
  <section aria-label="媒体处理任务">
    <p class="muted">失败任务可在修复存储问题后重试。已回收的上传资料需要在业务页面重新上传。</p>
    <div class="promotion-toolbar">
      <el-select v-model="status" placeholder="任务状态" @change="changeStatus">
        <el-option label="全部状态" value="" />
        <el-option v-for="(label, value) in statusLabels" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button :loading="loading" @click="load">刷新任务</el-button>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table :data="jobs" v-loading="loading" row-key="id" empty-text="暂无媒体处理任务">
      <el-table-column prop="id" label="任务编号" min-width="210" />
      <el-table-column label="业务类型" width="130"><template #default="{row}">{{ ownerLabels[row.ownerType] || '其他业务' }}</template></el-table-column>
      <el-table-column prop="ownerId" label="业务编号" min-width="210" />
      <el-table-column label="状态" width="110"><template #default="{row}">{{ statusLabels[row.status as MediaPromotionStatus] }}</template></el-table-column>
      <el-table-column prop="attempts" label="尝试次数" width="110" />
      <el-table-column prop="updatedAt" label="更新时间" min-width="190" />
      <el-table-column label="操作" width="110"><template #default="{row}"><el-button v-if="row.status === 'failed'" link type="primary" :disabled="retrying === row.id" @click="retry(row)">重新处理</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :total="total" :page-size="20" layout="prev, pager, next, total" @current-change="load" />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessageBox, ElMessage } from 'element-plus'
import { listMediaPromotions, retryMediaPromotion, type MediaPromotionJob, type MediaPromotionStatus } from '@/api/media-library'

const statusLabels: Record<MediaPromotionStatus, string> = { pending: '等待处理', processing: '处理中', failed: '处理失败', completed: '已完成' }
const ownerLabels: Record<string, string> = { hosting_owner_car_application: '自有车托管', community_post: '社区帖子' }
const status = ref<MediaPromotionStatus | ''>('failed'), jobs = ref<MediaPromotionJob[]>([])
const page = ref(1), total = ref(0), loading = ref(false), retrying = ref(''), error = ref('')
let loadVersion = 0
async function load() {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await listMediaPromotions(status.value || undefined, page.value)
    if (version !== loadVersion) return
    jobs.value = result.items
    total.value = result.pagination.total
  } catch (caught) {
    if (version !== loadVersion) return
    jobs.value = []
    total.value = 0
    error.value = caught instanceof Error ? caught.message : '媒体处理任务加载失败'
  } finally { if (version === loadVersion) loading.value = false }
}
function changeStatus() { page.value = 1; void load() }
async function retry(job: MediaPromotionJob) {
  if (retrying.value) return
  retrying.value = job.id
  error.value = ''
  try {
    const answer = await ElMessageBox.prompt('请确认存储问题已修复，并填写重试原因。操作将写入审计日志。', '重新处理媒体', {
      confirmButtonText: '提交重试', cancelButtonText: '取消',
      inputValidator: value => value.trim().length >= 2 && value.trim().length <= 300 || '请填写 2 至 300 字的原因'
    }).catch(() => null)
    if (!answer) return
    await retryMediaPromotion(job.id, answer.value.trim())
    ElMessage.success('已提交重试，请稍后刷新任务')
    await load()
  } catch (caught) { error.value = caught instanceof Error ? caught.message : '媒体处理任务重试失败' }
  finally { retrying.value = '' }
}
onMounted(load)
</script>

<style scoped>
.promotion-toolbar{display:flex;gap:12px;margin:16px 0}.promotion-toolbar .el-select{width:160px}
</style>
