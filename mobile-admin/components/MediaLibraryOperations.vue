<template>
  <view class="media-panel">
    <label>
      OSS 对象前缀
      <input v-model.trim="prefix" placeholder="可留空，默认公开目录" />
    </label>
    <view class="media-panel__actions">
      <button class="media-button" size="mini" :disabled="busy" @tap="objects">查看 OSS 目录</button>
      <button v-if="canTestConnection" class="media-button" size="mini" :disabled="busy" @tap="test">测试连接</button>
    </view>
    <view v-if="oss" class="media-panel__item">
      <view>{{ oss.configured ? '已配置对象存储' : '尚未配置对象存储' }}</view>
      <view v-for="row in oss.items" :key="row.key">
        {{ row.key }} · {{ row.size }} 字节 · {{ row.lastModified }}
      </view>
    </view>
    <template v-if="platform">
      <picker :range="states" range-key="name" :value="status" @change="status = Number($event.detail.value)">
        <view>处理状态：{{ states[status].name }}</view>
      </picker>
      <button class="media-button" size="mini" :disabled="busy" @tap="jobs(1)">查询处理任务</button>
      <view v-for="job in items" :key="job.id" class="media-panel__item">
        <view>{{ job.id }} · {{ ownerLabel(job.ownerType) }} · {{ job.ownerId }} · {{ label(job.status) }}</view>
        <view>尝试 {{ job.attempts }} 次 · {{ job.updatedAt }}</view>
        <template v-if="job.status === 'failed'">
          <input v-model.trim="reasons[job.id]" placeholder="填写重试原因" />
          <button class="media-button" size="mini" :disabled="busy" @tap="retry(job)">重试任务</button>
        </template>
      </view>
      <button class="media-button" v-if="page < pages" size="mini" :disabled="busy" @tap="jobs(page + 1)">
        更多任务
      </button>
      <view class="media-panel__actions">
        <button class="media-button" size="mini" :disabled="busy" @tap="cleanup(true)">检查过期草稿</button>
        <button class="media-button media-button--warning" size="mini" :disabled="busy" @tap="cleanup(false)">
          执行清理
        </button>
        <button class="media-button" size="mini" :disabled="busy" @tap="audit">清理审计</button>
      </view>
      <view v-if="result" class="media-panel__item">
        {{ result.dryRun ? '检查结果' : '清理结果' }} · 检查 {{ result.inspected }} 个会话，清理
        {{ result.cleanedAssets }} 个资产、{{ result.cleanedSessions }} 个会话，待重试 {{ result.retryable }} 项
        <view v-for="row in result.failed" :key="row.sessionId + row.assetId">
          {{ row.sessionId }} · {{ row.assetId }} · {{ row.error }}
        </view>
      </view>
      <view v-for="row in audits" :key="row.id" class="media-panel__item">
        {{ row.createdAt }} · {{ row.actorName }} · {{ row.reason }} · 清理
        {{ row.after?.cleanedAssets || 0 }} 个资产
      </view>
    </template>
    <view v-if="notice">{{ notice }}</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ platform: Boolean, canTestConnection: Boolean })
const base = '/ops/v1/media-library', busy = ref(false), notice = ref(''), prefix = ref(''), oss = ref(null), status = ref(0), items = ref([]), reasons = ref({}), page = ref(0), pages = ref(0), result = ref(null), audits = ref([])
const states = Object.entries({ '': '全部', pending: '待处理', processing: '处理中', failed: '失败', completed: '完成' }).map(([value,name]) => ({ value, name }))
const ownerLabel = code => ({ hosting_owner_car_application: '自有车托管', community_post: '社区帖子' })[code] || '其他业务'
const label = code => states.find(item => item.value === code)?.name || '状态待核对'
async function run(work) { if (busy.value) return; busy.value = true; notice.value = ''; try { await work() } catch (cause) { notice.value = cause.message || '请求失败' } finally { busy.value = false } }
const confirm = content => new Promise(resolve => uni.showModal({ title: '确认操作', content, success: r => resolve(r.confirm), fail: () => resolve(false) }))
function objects() { return run(async () => { oss.value = await request(base + '/oss/objects', { data: { prefix: prefix.value } }); if (!oss.value.items.length) notice.value = '当前目录暂无对象' }) }
function test() {
  if (!props.canTestConnection) return
  return run(async () => {
    const failure = '连接失败，请稍后重试'
    try {
      const response = await request(base + '/oss/test-connection', { method: 'POST' })
      notice.value = response?.ok === true ? '连接成功' : failure
    } catch (cause) {
      if (cause?.statusCode === 403) notice.value = '没有系统设置管理权限'
      else if (cause?.statusCode === 409) notice.value = '存储配置不可用，请检查系统设置'
      else notice.value = failure
    }
  })
}
let appliedStatus = ''
async function fetchJobs(n) { if (n === 1) appliedStatus = states[status.value].value; const response = await request(base + '/promotions', { data: { ...(appliedStatus ? { status: appliedStatus } : {}), page: n, pageSize: 20 } }); items.value = [...(n === 1 ? [] : items.value), ...response.items]; page.value = n; pages.value = response.pagination.pages; if (!items.value.length) notice.value = '暂无处理任务' }
function jobs(n) { return run(() => fetchJobs(n)) }
function retry(job) { return run(async () => { const reason = reasons.value[job.id] || ''; if (reason.length < 2) throw Error('请填写至少两个字的重试原因'); if (await confirm('确认重新处理该任务？')) { await request(base + '/promotions/' + encodeURIComponent(job.id) + '/retry', { method: 'POST', data: { reason } }); await fetchJobs(1) } }) }
function cleanup(dryRun) { return run(async () => { if (!dryRun && !await confirm('将删除过期且未被引用的草稿媒体对象，确认执行？')) return; result.value = await request(base + '/cleanup', { method: 'POST', data: { dryRun, limit: 100 } }); if (!dryRun) audits.value = await request(base + '/cleanup/audit') }) }
function audit() { return run(async () => { audits.value = await request(base + '/cleanup/audit'); if (!audits.value.length) notice.value = '暂无清理记录' }) }
</script>

<style scoped src="./media-library-panel.css"></style>
