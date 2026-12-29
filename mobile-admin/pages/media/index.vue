<template>
  <view class="screen direction-b-screen media-screen">
    <view v-if="identityError || error" class="error">{{ identityError || error }}</view>
    <template v-if="permitted">
      <view class="media-tabs">
        <button class="action" :class="{ 'tab-active': tab === 'assets' }" size="mini" @tap="tab = 'assets'">
          媒体资源
        </button>
        <button class="action" :class="{ 'tab-active': tab === 'upload' }" size="mini" @tap="tab = 'upload'">
          批量上传
        </button>
        <button
          class="action"
          :class="{ 'tab-active': tab === 'operations' }"
          size="mini"
          @tap="tab = 'operations'"
        >
          存储与处理
        </button>
      </view>
      <MediaLibraryUpload v-show="tab === 'upload'" @uploaded="load(1)" />
      <MediaOssSettings
        direction-b
        v-if="
          tab === 'operations' && identity.isPlatform && identity.permissions.includes('system.settings.manage')
        "
      />
      <MediaLibraryOperations v-if="tab === 'operations'" :platform="identity.isPlatform" :can-test-connection="canTestConnection" />
      <template v-if="tab === 'assets'">
        <view class="card filter-card">
          <input v-model.trim="keyword" placeholder="文件名或路径" />
          <picker
            :range="filterFolders"
            range-key="name"
            :value="folderIndex"
            @change="folderIndex = Number($event.detail.value)"
          >
            <view>文件夹：{{ filterFolders[folderIndex].name }}</view>
          </picker>
          <picker :range="domains" range-key="name" :value="domain" @change="domain = Number($event.detail.value)">
            <view>业务域：{{ domains[domain].name }}</view>
          </picker>
          <label>
            实体编号
            <input v-model.trim="entityId" />
          </label>
          <picker
            :range="purposes"
            range-key="name"
            :value="purpose"
            @change="purpose = Number($event.detail.value)"
          >
            <view>用途：{{ purposes[purpose].name }}</view>
          </picker>
          <picker
            :range="visibilityOptions"
            range-key="name"
            :value="visibility"
            @change="visibility = Number($event.detail.value)"
          >
            <view>可见性：{{ visibilityOptions[visibility].name }}</view>
          </picker>
          <view class="media-actions">
            <button class="action action-primary" size="mini" :disabled="busy" @tap="load(1)">查询</button>
            <button class="action" size="mini" :disabled="busy" @tap="reset">重置筛选</button>
          </view>
        </view>
        <view class="card filter-card">
          <label>
            文件夹名称
            <input v-model.trim="folderName" />
          </label>
          <button class="action" size="mini" :disabled="busy" @tap="createFolder">新建文件夹</button>
        </view>
        <view v-if="browsing" class="card directory-card">
          <view class="section-title">上传目录：{{ prefix || '根目录' }}</view>
          <view class="media-actions">
            <button v-if="prefix" size="mini" :disabled="busy" @tap="parentDirectory">返回上一级</button>
            <button
              v-for="dir in directories"
              :key="dir.path"
              size="mini"
              :disabled="busy"
              @tap="openDirectory(dir.path)"
            >
              {{ dir.name }}（{{ dir.count }}）
            </button>
          </view>
        </view>
        <view v-for="row in rows" :key="row.id" class="card asset-card">
          <view class="section-title">{{ row.filename }}</view>
          <view class="support">
            {{ row.relativePath || '根目录' }} · {{ row.mimeType }} · {{ row.size }} 字节
          </view>
          <view class="asset-meta">
            <text class="status-pill">{{ mirror(row.mirrorStatus) }}</text>
            <text class="support">{{ row.createdAt }}</text>
          </view>
          <picker
            :range="moveFolders"
            range-key="name"
            :disabled="busy"
            @change="move(row, Number($event.detail.value))"
          >
            <view>归档文件夹：{{ folderLabel(row.folderId) }}</view>
          </picker>
          <view class="media-actions">
            <button class="action" size="mini" :disabled="busy" @tap="preview(row)">预览</button>
            <button class="action" size="mini" :disabled="busy" @tap="references(row)">查看业务引用</button>
            <button class="action" size="mini" :disabled="busy || row.mirrorStatus === 'synced'" @tap="sync(row)">
              同步 OSS
            </button>
            <button class="action" size="mini" :disabled="busy || row.references?.length > 0" @tap="remove(row)">
              删除
            </button>
          </view>
          <view v-if="selected === row.id" class="reference-list support">
            <view v-if="!refsList.length">暂无业务引用</view>
            <view v-for="reference in refsList" :key="reference.id">
              {{ reference.ownerType }} · {{ reference.ownerId }} · {{ reference.field }} ·
              {{ reference.purpose }} · {{ reference.visibility === 'private' ? '私有' : '公开' }}
            </view>
          </view>
        </view>
        <view v-if="!busy && !rows.length && !directories.length" class="card support">暂无媒体资源</view>
        <button v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">更多资源</button>
      </template>
    </template>
    <view v-else-if="identity" class="card support">当前账号没有媒体资源管理权限</view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { request, downloadOperationMedia, getSessionAccountId, requireSession } from '../../utils/api.js'
import { onShow } from '@dcloudio/uni-app'
import MediaOssSettings from '../../components/MediaOssSettings.vue'
import MediaLibraryUpload from '../../components/MediaLibraryUpload.vue'
import MediaLibraryOperations from '../../components/MediaLibraryOperations.vue'
const identity = ref(null), identityError = ref('')
const headquarters = ref(false)
const canTestConnection = computed(() => headquarters.value && identity.value?.permissions.includes('system.settings.manage'))
let profileVersion = 0
onShow(async () => {
  const version = ++profileVersion
  headquarters.value = false
  if (identity.value?.id !== getSessionAccountId()) identity.value = null
  if (!requireSession()) return
  try {
    const profile = await request('/v1/users/profile')
    if (profileVersion !== version || profile.id !== getSessionAccountId()) return
    const current = { id: profile.id, permissions: profile.permissions || [], isPlatform: profile.roles.some(role => role.code === 'pc_admin') }
    if (JSON.stringify(identity.value) !== JSON.stringify(current)) identity.value = current
    identityError.value = ''
    if (current.permissions.includes('system.settings.manage')) {
      const workspace = await request('/v1/auth/workspace').catch(() => null)
      if (profileVersion !== version || current.id !== getSessionAccountId()) return
      headquarters.value = workspace?.scope === 'headquarters' && workspace.currentStoreId === null
    }
  } catch (cause) { if (profileVersion === version) { identity.value = null; identityError.value = cause.message } }
})
const permitted = computed(() => identity.value?.permissions.includes('content.page_decoration.manage'))
const base = '/ops/v1/media-library', tab = ref('assets'), error = ref(''), busy = ref(false), rows = ref([]), folders = ref([]), directories = ref([]), selected = ref(''), refsList = ref([]), page = ref(0), pages = ref(0)
const domain = ref(0), entityId = ref(''), purpose = ref(0), prefix = ref(''), keyword = ref(''), visibility = ref(0), folderIndex = ref(0), folderName = ref(''), browsing = ref(true)
const choices = entries => Object.entries(entries).map(([value, name]) => ({ value, name }))
const domains = choices({ '': '全部业务', 'media-library': '媒体库', 'vehicle-models': '车型', vehicles: '车辆', campsites: '营地', tours: '旅游', community: '社区', ratings: '评价', 'content-pages': '内容页面', help: '帮助中心', 'rental-rules': '租车须知', stores: '门店', 'special-offers': '特惠租车', mall: '商城', users: '用户', fulfillment: '履约', 'service-work-orders': '服务工单', 'vehicle-acceptance': '车辆验收', 'static-parking': '静态停放', finance: '财务', payments: '支付', aftersale: '售后', contracts: '合同', 'vehicle-documents': '车辆证照' })
const purposes = choices({ '': '全部用途', gallery: '轮播图', cover: '封面', detail: '详情', location: '位置', video: '视频', avatar: '头像', identity: '身份凭证', 'driver-license': '驾驶证', 'business-license': '营业执照', evidence: '凭证', 'transfer-proof': '转账证明', authorization: '授权', settlement: '结算', invoice: '发票', archive: '归档', attachment: '附件', photo: '照片', 'check-in': '入场', custody: '托管', 'check-out': '离场', template: '模板', signed: '已签署' })
const filterFolders = computed(() => [{ id: '', name: '全部' }, ...folders.value]), moveFolders = computed(() => [{ id: null, name: '未归档' }, ...folders.value])
const visibilityOptions = computed(() => [{ name: '全部', value: '' }, { name: '公开', value: 'public' }, ...(identity.value?.isPlatform ? [{ name: '私有', value: 'private' }] : [])])
const folderLabel = id => folders.value.find(item => item.id === id)?.name || '未归档'
const mirror = status => ({ synced: '已同步', pending: '待同步', not_configured: '未配置' })[status] || '状态待核对'
const path = row => base + '/assets/' + encodeURIComponent(row.id)
let generation = 0, applied = {}
watch(identity, current => { generation++; busy.value = false; rows.value = []; directories.value = []; selected.value = ''; refsList.value = []; folders.value = []; folderIndex.value = 0; visibility.value = 0; tab.value = 'assets'; if (current && permitted.value) load(1) })
async function run(operation) { if (busy.value || !permitted.value) return; const current = generation; busy.value = true; error.value = ''; try { await operation(() => current === generation) } catch (cause) { if (current === generation) error.value = cause.message || '媒体操作失败' } finally { if (current === generation) busy.value = false } }
async function fetchPage(n, active) {
  if (n === 1) {
    const values = { folderId: filterFolders.value[folderIndex.value]?.id, domain: domains[domain.value].value, entityId: entityId.value, purpose: purposes[purpose.value].value, visibility: visibilityOptions.value[visibility.value]?.value }
    if (!values.domain && (values.entityId || values.purpose)) throw Error('请先填写业务域，再按实体或用途查询')
    applied = Object.fromEntries(Object.entries(values).filter(([,value]) => value)); browsing.value = !Object.keys(applied).length
    if (browsing.value) applied.prefix = prefix.value
    applied.keyword = keyword.value
  }
  const [result, options] = await Promise.all([request(base + (browsing.value ? '/directories' : '/assets'), { data: { ...applied, page: n, pageSize: 20 } }), n === 1 ? request(base + '/folders') : Promise.resolve(folders.value)])
  if (!active()) return
  const folder = filterFolders.value[folderIndex.value]?.id
  folders.value = options; folderIndex.value = Math.max(0, filterFolders.value.findIndex(item => item.id === folder)); directories.value = result.folders || []; rows.value = [...(n === 1 ? [] : rows.value), ...result.items]; page.value = n; pages.value = result.pagination.pages
}
function load(n) { return run(active => fetchPage(n,active)) }
function openDirectory(value) { prefix.value = value; load(1) }
function parentDirectory() { const parts = prefix.value.split('/').filter(Boolean); parts.pop(); openDirectory(parts.join('/')) }
function reset() { keyword.value = ''; domain.value = 0; entityId.value = ''; purpose.value = 0; visibility.value = 0; folderIndex.value = 0; openDirectory('') }
function createFolder() { return run(async active => { if (!folderName.value) throw Error('请填写文件夹名称'); await request(base + '/folders', { method: 'POST', data: { name: folderName.value } }); if (active()) { folderName.value = ''; await fetchPage(1,active) } }) }
function move(row, index) { return run(async active => { const folderId = moveFolders.value[index].id; await request(path(row) + '/folder', { method: 'PATCH', data: { folderId } }); if (active()) await fetchPage(1,active) }) }
function references(row) { return run(async active => { const items = await request(path(row) + '/references'); if (active()) { refsList.value = items; selected.value = row.id; row.references = items } }) }
function sync(row) { return run(async active => { await request(path(row) + '/sync', { method: 'POST' }); if (active()) await fetchPage(1,active) }) }
function remove(row) { return run(async active => { const items = await request(path(row) + '/references'); if (!active()) return; row.references = items; if (items.length) throw Error('媒体已被业务引用，无法删除'); const yes = await new Promise(resolve => uni.showModal({ title: '删除媒体', content: `确认删除 ${row.filename} 及其存储对象？`, success: r => resolve(r.confirm), fail: () => resolve(false) })); if (!yes || !active()) return; await request(path(row), { method: 'DELETE' }); if (active()) await fetchPage(1,active) }) }
function preview(row) { return run(async active => { let url = row.url; if (!/^https?:\/\//i.test(url)) url = (await downloadOperationMedia(row.id)).path; if (!active()) return; if (row.mimeType.startsWith('image/')) uni.previewImage({ urls: [url] }); else wx.previewMedia({ sources: [{ url, type: 'video' }] }) }) }
</script>

<style scoped>
.media-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8rpx;
  margin-bottom: 24rpx;
}

.media-screen .media-tabs .action {
  width: 100%;
  padding-inline: 8rpx;
  font-size: var(--dd-mobile-support);
}

.media-screen .media-tabs .tab-active {
  border-color: var(--dd-nav);
  background: var(--dd-teal-100);
  font-weight: 700;
}

.filter-card,
.asset-card {
  display: grid;
  gap: 12rpx;
  overflow-wrap: anywhere;
}

.media-actions,
.asset-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
}

input,
picker > view {
  box-sizing: border-box;
  width: 100%;
  min-height: 88rpx;
  padding: 16rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

picker > view {
  display: flex;
  align-items: center;
  color: var(--dd-nav);
}

.filter-card label input {
  margin-top: 8rpx;
}

.asset-card .section-title {
  margin-bottom: 0;
}

.reference-list {
  display: grid;
  gap: 8rpx;
  padding: 16rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}
</style>
