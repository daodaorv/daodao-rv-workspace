<template>
  <div class="media-library-page">
    <section class="media-toolbar">
      <div class="media-heading">
        <h2>媒体资源中心</h2>
      </div>
      <div class="toolbar__actions">
        <el-input
          v-model="keyword"
          clearable
          class="keyword-filter"
          placeholder="文件名 / 对象路径"
          @clear="refresh"
          @keyup.enter="refresh"
        />
      </div>
      <div class="toolbar__actions">
        <el-button type="primary" plain @click="load">刷新</el-button>

      </div>
    </section>
    <details>
      <summary>业务筛选与维护</summary>
      <section class="media-filters" aria-label="媒体业务筛选">
        <el-select v-model="domain" clearable filterable placeholder="业务域" @change="refresh">
          <el-option v-for="value in mediaDomains" :key="value" :label="value" :value="value" />
        </el-select>
        <el-input v-model="entityId" clearable placeholder="实体 ID" @keyup.enter="refresh" />
        <el-select v-model="purpose" clearable filterable placeholder="用途" @change="refresh">
          <el-option v-for="value in mediaPurposes" :key="value" :label="value" :value="value" />
        </el-select>
        <el-select v-model="visibility" clearable placeholder="可见性" @change="refresh">
          <el-option label="公开" value="public" />
          <el-option label="私有" value="private" />
        </el-select>
        <el-button type="primary" plain @click="openOssSettings">配置 OSS</el-button>
        <el-button v-if="canTestConnection" type="primary" plain @click="testConnection">测试连接</el-button>
        <el-button type="primary" plain @click="loadOss">查看 OSS 目录</el-button>
        <el-button type="primary" plain @click="resetFilters">清空业务筛选</el-button>
        <el-button type="primary" plain @click="inspectCleanup">检查过期草稿</el-button>
        <el-button type="warning" plain @click="executeCleanup">执行清理</el-button>
        <el-button type="primary" plain @click="openCleanupAudit">清理审计</el-button>
        <el-button type="primary" plain @click="promotionsVisible = true">媒体处理任务</el-button>
      </section>
    </details>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <div class="library-layout">
      <aside class="library-folders">
        <h3>素材目录</h3>
        <div class="folder-actions">
          <el-button plain @click="createFolder">新建目录</el-button>
          <el-button plain :disabled="importing" @click="importInput?.click()">批量导入目录</el-button>
        </div>
        <small v-if="importing" role="status">已处理 {{ importProgress }}</small>
        <input ref="importInput" type="file" webkitdirectory multiple hidden @change="upload($event, true, true)" />
        <div class="folder-list">
          <button
            v-for="folder in directoryOptions"
            :key="folder.id"
            type="button"
            :aria-current="folderId === folder.id ? 'true' : undefined"
            @click="chooseFolder(folder.id)"
          >
            {{ folder.name }}
          </button>
        </div>
      </aside>
      <section class="library-results" v-loading="loading">
        <div class="toolbar__actions">
          <h3>{{ activeFolder?.name || (folderId ? '未分组' : '全部素材') }}</h3>
          <el-button
            v-if="activeFolder"
            type="danger"
            link
            @click="previewDeletion({ folderId }, activeFolder.name)"
            >删除目录</el-button
          >
        </div>
        <div class="toolbar__actions">
          <el-radio-group v-model="mediaType" aria-label="素材类型" @change="refresh"
            ><el-radio-button value="image">图片</el-radio-button
            ><el-radio-button value="video">视频</el-radio-button></el-radio-group
          >
          <el-button type="primary" :disabled="importing" @click="pickFile">{{ mediaType === 'image' ? '上传图片' : '上传视频' }}</el-button>
          <el-button plain :disabled="importing" @click="pickFolder">上传文件夹</el-button>
          <input ref="fileInput" type="file" :accept="mediaType === 'image' ? 'image/*' : 'video/*'" :multiple="mediaType === 'image'" hidden @change="upload($event)" />
          <input
            ref="folderInput"
            type="file"
            accept="image/*,video/*"
            webkitdirectory
            directory
            multiple
            hidden
            @change="upload($event, true, !activeFolder)"
          />
          <el-button :disabled="loading || selecting || !total" @click="selectAllResults">全选筛选结果（{{ total }}）</el-button>
          <el-button v-if="selected.length" @click="selected = []">取消全选</el-button>
          <el-button
            :disabled="selecting || !selected.length"
            type="danger"
            plain
            @click="previewDeletion({ assetIds: selected })"
            >删除选中（{{ selected.length }}）</el-button
          >
          <el-button
            v-if="pending.length"
            @click="previewDeletion({ assetIds: pending.map((item) => item.id) })"
            >重试未完成的删除（{{ pending.length }}）</el-button
          >
        </div>
        <div class="library-grid">
          <article v-for="row in items" :key="row.id" class="asset-card">
            <button v-if="row.mimeType.startsWith('image/')" class="image-preview" type="button" :aria-label="`放大查看${row.filename}`" @click="previewUrl = row.url">
              <img :src="row.url" :alt="row.filename" loading="lazy" />
            </button>
            <video v-else :src="row.url" controls preload="metadata" />
            <label><input v-model="selected" type="checkbox" :value="row.id" /> {{ row.filename }}</label>
            <small v-if="!folderId">所属目录：{{ folderNames.get(row.folderId || '') || '未分组' }}</small>
            <div>
              <el-button link @click="openReferences(row)">业务引用</el-button
              ><el-button link type="danger" @click="previewDeletion({ assetIds: [row.id] })">删除</el-button>
            </div>
            <details>
              <summary>素材管理</summary>
              <el-select
                :model-value="row.folderId || ''"
                clearable
                placeholder="未分组"
                @change="(value: string) => move(row, value || null)"
                ><el-option
                  v-for="folder in folders"
                  :key="folder.id"
                  :label="folder.name"
                  :value="folder.id"
              /></el-select>
              <el-button v-if="row.mirrorStatus !== 'synced'" link @click="sync(row)">同步 OSS</el-button>
            </details>
          </article>
        </div>
        <el-image-viewer v-if="previewUrl" :url-list="[previewUrl]" teleported @close="previewUrl = ''" />
        <el-empty v-if="!loading && !items.length" description="暂无媒体资源" />
        <el-pagination
          v-if="total > 24"
          v-model:current-page="page"
          :total="total"
          :page-size="24"
          layout="total, prev, pager, next"
          @current-change="load(true)"
        />
      </section>
    </div>
    <el-dialog
      v-model="deleteVisible"
      append-to-body
      :close-on-click-modal="false"
      :show-close="!deleting"
      :close-on-press-escape="!deleting"
      title="删除素材"
      width="min(620px, 94vw)"
    >
      <p v-if="deleteResult">
        {{ deleteFolderName ? '目录「' + deleteFolderName + '」' : '已选素材' }}包含
        {{ imageCount }} 张图片、{{ videoCount }} 个视频。{{
          deleteResult.blocked ? '请先移除或替换下列引用，再重新检查。' : '确认后将同时删除存储中的文件。'
        }}
      </p>
      <ul v-if="deleteResult" class="deletion-list">
        <li v-for="item in deleteResult.items" :key="item.id">
          <strong>{{ item.filename }}</strong
          ><span v-if="item.error"> · {{ item.error }}</span>
          <ul v-if="item.references?.length">
            <li v-for="ref in item.references" :key="ref.location">{{ ref.location }}</li>
          </ul>
        </li>
      </ul>
      <el-alert v-if="deleteError" type="error" :title="deleteError" :closable="false" />
      <template #footer
        ><el-button :disabled="deleting" @click="deleteVisible = false">关闭</el-button
        ><el-button :loading="deleting" @click="runDeletion('preview')">重新检查引用</el-button
        ><el-button
          type="danger"
          :disabled="!deleteResult || deleteResult.blocked || Boolean(deleteError)"
          :loading="deleting"
          @click="runDeletion('execute')"
          >确认删除</el-button
        ></template
      >
    </el-dialog>
    <el-drawer class="media-library-drawer" v-model="ossVisible" title="OSS 对象目录" size="60%">
      <el-alert
        v-if="ossConfigured === false"
        title="尚未配置 OSS，当前仅保留本地媒体资源。"
        type="warning"
        :closable="false"
      />
      <el-alert
        v-else
        title="OSS 已连接，媒体上传和同步会使用系统管理中的这份配置。"
        type="success"
        :closable="false"
      />
      <el-table :data="ossObjects" empty-text="暂无 OSS 对象">
        <el-table-column prop="key" label="对象路径" />
        <el-table-column prop="size" label="大小" width="120" />
        <el-table-column prop="lastModified" label="最后修改" width="190" />
      </el-table>
    </el-drawer>
    <el-drawer class="media-library-drawer" v-model="cleanupVisible" title="媒体清理结果" size="50%">
      <el-alert
        v-if="cleanupResult"
        :type="cleanupResult.dryRun ? 'info' : 'success'"
        :title="cleanupResult.dryRun ? '这是检查结果，未删除对象。' : '清理已执行，结果已写入审计日志。'"
        :closable="false"
      />
      <el-descriptions v-if="cleanupResult" :column="2" border class="cleanup-summary">
        <el-descriptions-item label="检查会话">{{ cleanupResult.inspected }}</el-descriptions-item>
        <el-descriptions-item label="清理资产">{{ cleanupResult.cleanedAssets }}</el-descriptions-item>
        <el-descriptions-item label="清理会话">{{ cleanupResult.cleanedSessions }}</el-descriptions-item>
        <el-descriptions-item label="待重试">{{ cleanupResult.retryable }}</el-descriptions-item>
      </el-descriptions>
      <el-table v-if="cleanupResult?.failed.length" :data="cleanupResult.failed" empty-text="无失败项">
        <el-table-column prop="sessionId" label="会话" />
        <el-table-column prop="assetId" label="资产" />
        <el-table-column prop="error" label="错误" />
      </el-table>
    </el-drawer>
    <el-drawer class="media-library-drawer" v-model="cleanupAuditVisible" title="媒体清理审计" size="60%">
      <el-table :data="cleanupAudit" empty-text="暂无清理记录">
        <el-table-column prop="createdAt" label="时间" width="190" />
        <el-table-column prop="actorName" label="操作人" width="150" />
        <el-table-column prop="reason" label="操作说明" />
        <el-table-column label="结果">
          <template #default="{ row }">
            {{
              row.after
                ? `检查 ${row.after.inspected} 个会话，清理 ${row.after.cleanedAssets} 个资产`
                : '无结果'
            }}
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>
    <el-drawer
      class="media-library-drawer"
      v-model="promotionsVisible"
      title="媒体处理任务"
      size="75%"
      destroy-on-close
    >
      <MediaPromotionPanel v-if="promotionsVisible" />
    </el-drawer>
    <el-drawer class="media-library-drawer" v-model="referencesVisible" title="业务引用详情" size="45%">
      <p v-if="referencesAsset" class="muted">{{ referencesAsset.filename }}（{{ referencesAsset.id }}）</p>
      <el-table :data="references" empty-text="该资产暂无业务引用">
        <el-table-column prop="location" label="引用位置" />
      </el-table>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { RateLimitError } from '@/api/http'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElButton,
  ElInput,
  ElMessage,
  ElTable,
  ElTableColumn,
  ElAlert,
  ElSelect,
  ElOption,
  ElMessageBox,
  ElDescriptions,
  ElDescriptionsItem
} from 'element-plus'
import {
  listMediaAssets,
  listMediaFolders,
  createMediaFolder,
  listOssObjects,
  uploadMediaAsset,
  syncMediaAsset,
  moveMediaAsset,
  listMediaAssetReferences,
  runMediaCleanup,
  listMediaCleanupAudit,
  type MediaAsset,
  type MediaAssetFolder,
  type MediaReferenceLocation,
  type MediaCleanupResult,
  type MediaCleanupAudit
} from '@/api/media-library'
import {
  checkMediaDeletion,
  listPendingMediaDeletions,
  type MediaDeletionItem,
  type MediaDeletionResult,
  type MediaDeletionSelection,
  testOssConnection
} from '@/api/media-library'
import MediaPromotionPanel from './MediaPromotionPanel.vue'
const promotionsVisible = ref(false)
import { fetchWorkspace } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const headquarters = ref(false)
const hasSettingsAccess = computed(() =>
  auth.isAuthenticated && !!auth.profile?.id && auth.hasPermission('system.settings.manage')
)
watch([() => auth.profile, hasSettingsAccess], async (_, __, onCleanup) => {
  headquarters.value = false
  if (!hasSettingsAccess.value) return
  let active = true
  onCleanup(() => { active = false })
  const workspace = await fetchWorkspace().catch(() => null)
  if (active) headquarters.value = workspace?.scope === 'headquarters' && workspace.currentStoreId === null
}, { immediate: true, flush: 'sync' })
const canTestConnection = computed(() => hasSettingsAccess.value && headquarters.value)
const mediaDomains = [
  'media-library',
  'vehicle-models',
  'vehicles',
  'campsites',
  'tours',
  'community',
  'ratings',
  'content-pages',
  'help',
  'rental-rules',
  'stores',
  'special-offers',
  'mall',
  'users',
  'fulfillment',
  'service-work-orders',
  'vehicle-acceptance',
  'static-parking',
  'finance',
  'payments',
  'aftersale',
  'contracts',
  'vehicle-documents'
]
const mediaPurposes = [
  'gallery',
  'cover',
  'detail',
  'location',
  'video',
  'avatar',
  'identity',
  'driver-license',
  'business-license',
  'evidence',
  'transfer-proof',
  'authorization',
  'settlement',
  'invoice',
  'archive',
  'attachment',
  'photo',
  'check-in',
  'custody',
  'check-out',
  'template',
  'signed'
]
const keyword = ref(''),
  folderId = ref(''),
  domain = ref(''),
  entityId = ref(''),
  purpose = ref(''),
  visibility = ref<'public' | 'private' | ''>(''),
  folders = ref<MediaAssetFolder[]>([]),
  loading = ref(false),
  error = ref(''),
  items = ref<MediaAsset[]>([]),
  fileInput = ref<HTMLInputElement | null>(null),
  folderInput = ref<HTMLInputElement | null>(null)
const ossVisible = ref(false),
  ossConfigured = ref<boolean | undefined>(),
  ossObjects = ref<Array<{ key: string; size: number; lastModified?: string }>>([])

const referencesVisible = ref(false),
  references = ref<MediaReferenceLocation[]>([]),
  referencesAsset = ref<MediaAsset | null>(null)
const cleanupVisible = ref(false),
  cleanupResult = ref<MediaCleanupResult | null>(null),
  cleanupAuditVisible = ref(false),
  cleanupAudit = ref<MediaCleanupAudit[]>([])
const previewUrl = ref('')
const importInput = ref<HTMLInputElement | null>(null)
const importing = ref(false)
const importProgress = ref('')
const mediaType = ref<'image' | 'video'>('image'),
  page = ref(1),
  total = ref(0),
  selected = ref<string[]>([])
const directoryOptions = computed(() => [
  { id: '', name: '全部素材' },
  { id: '__ungrouped', name: '未分组' },
  ...folders.value
])
const activeFolder = computed(() => folders.value.find((folder) => folder.id === folderId.value))
const currentFilters = () => ({
      folderId: activeFolder.value?.id,
      ungrouped: folderId.value === '__ungrouped' || undefined,
      mediaType: mediaType.value,
      domain: domain.value,
      entityId: entityId.value,
      purpose: purpose.value,
      visibility: visibility.value || undefined,
      keyword: keyword.value
})
const folderNames = computed(() => new Map(folders.value.map(f => [f.id, f.name])))
const selecting = ref(false)
let loadedFilters = currentFilters()
let requestId = 0
async function selectAllResults() {
  if (total.value > 1000) {
    error.value = '单次最多选择 1000 项，请按目录或关键词缩小范围'
    return
  }
  const version = requestId
  selecting.value = true
  try {
    const ids = new Set<string>()
    for (let n = 1; ; n++) {
      const result = await listMediaAssets({ ...loadedFilters, page: n, pageSize: 50 })
      if (version !== requestId) return
      if (result.pagination.total !== total.value) throw new Error('素材数量已变化，请刷新后重新全选')
      result.items.forEach(asset => ids.add(asset.id))
      if (n >= result.pagination.pages) break
    }
    if (ids.size !== total.value) throw new Error('素材列表已变化，请刷新后重新全选')
    selected.value = [...ids]
  } catch (e) {
    if (version === requestId) error.value = e instanceof Error ? e.message : '全选失败'
  } finally {
    selecting.value = false
  }
}
async function load(keepSelection: boolean | Event = false) {
  const id = ++requestId
  loading.value = true
  error.value = ''
  const filters = currentFilters()
  if (keepSelection !== true || JSON.stringify(filters) !== JSON.stringify(loadedFilters)) selected.value = []
  try {
    const result = await listMediaAssets({
      ...filters,
      page: page.value,
      pageSize: 24
    })
    if (id === requestId) {
      loadedFilters = filters
      items.value = result.items
      total.value = result.pagination.total
    }
  } catch (e) {
    if (id === requestId) {
      items.value = []
      error.value = e instanceof Error ? e.message : '媒体资源加载失败'
    }
  } finally {
    if (id === requestId) loading.value = false
  }
}
function refresh() {
  page.value = 1
  void load()
}
function chooseFolder(value: string) {
  folderId.value = value
  refresh()
}
const pending = ref<MediaDeletionItem[]>([]),
  deleteVisible = ref(false),
  deleting = ref(false),
  deleteError = ref(''),
  deleteFolderName = ref('')
const deleteResult = ref<MediaDeletionResult>(),
  deleteSelection = ref<MediaDeletionSelection>()
const imageCount = computed(
  () => deleteResult.value?.items.filter((item) => item.mimeType.startsWith('image/')).length || 0
)
const videoCount = computed(
  () => deleteResult.value?.items.filter((item) => item.mimeType.startsWith('video/')).length || 0
)
async function loadPending() {
  pending.value = await listPendingMediaDeletions()
}
function previewDeletion(selection: MediaDeletionSelection, name = '') {
  deleteSelection.value = selection
  deleteFolderName.value = name
  deleteResult.value = undefined
  deleteVisible.value = true
  void runDeletion('preview')
}
async function runDeletion(action: 'preview' | 'execute') {
  if (!deleteSelection.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    let selection = deleteSelection.value
    if (action === 'execute' && 'folderId' in selection)
      selection = { ...selection, previewToken: deleteResult.value?.previewToken }
    const result = await checkMediaDeletion(action, selection)
    deleteResult.value = result
    if (action === 'execute' && !result.blocked) {
      const failed = result.items.filter((item) => item.status === 'failed')
      if (failed.length) deleteError.value = '部分文件删除失败。请重新检查后重试。'
      else if ('folderId' in selection && !result.folderDeleted)
        deleteError.value = '目录内容已变化，请重新检查。'
      else {
        deleteVisible.value = false
        ElMessage.success('删除完成')
        if (result.folderDeleted) folderId.value = ''
      }
      if (failed.length && 'assetIds' in selection)
        deleteSelection.value = { assetIds: failed.map((item) => item.id) }
      await Promise.all([loadFolders(), loadPending()])
      await load()
    }
  } catch (e) {
    deleteError.value = e instanceof Error ? e.message : '删除检查失败'
  } finally {
    deleting.value = false
  }
}
async function loadFolders() {
  folders.value = await listMediaFolders()
}
async function createFolder() {
  const result = await ElMessageBox.prompt('请输入文件夹名称', '新建媒体文件夹', {
    confirmButtonText: '保存',
    cancelButtonText: '取消'
  }).catch(() => null)
  if (!result) return
  try {
    const created = await createMediaFolder(result.value)
    folders.value = [...folders.value.filter((folder) => folder.id !== created.id), created].sort((a, b) =>
      a.name.localeCompare(b.name)
    )
    await loadFolders()
    chooseFolder(created.id)
    ElMessage.success('文件夹已创建')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '文件夹创建失败'
  }
}
function pickFile() {
  fileInput.value?.click()
}
function pickFolder() {
  folderInput.value?.click()
}
function resetFilters() {
  domain.value = ''
  entityId.value = ''
  purpose.value = ''
  visibility.value = ''
  refresh()
}
async function loadOss() {
  try {
    const result = await listOssObjects()
    ossConfigured.value = result.configured
    ossObjects.value = result.items
    ossVisible.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'OSS 目录加载失败'
  }
}
function openOssSettings() {
  void router.push({ path: '/system/settings', query: { tab: 'oss' } })
}
async function testConnection() {
  if (!canTestConnection.value) return
  error.value = ''
  const failure = '连接失败，请稍后重试'
  try {
    const result = await testOssConnection()
    if (result?.ok === true) ElMessage.success('连接成功')
    else error.value = failure
  } catch (e) {
    const status = (e as { statusCode?: number } | null)?.statusCode
    if (status === 403) error.value = '没有系统设置管理权限'
    else if (status === 409) error.value = '存储配置不可用，请检查系统设置'
    else error.value = failure
  }
}
const waitForUpload = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
let nextUploadAt = 0
async function withLimitWait<T>(send: () => Promise<T>, progress: string): Promise<T> {
  for (;;) {
    try {
      return await send()
    } catch (e) {
      if (!(e instanceof RateLimitError)) throw e
      importProgress.value = `${progress}，限流等待 ${Math.ceil(e.retryAfterMs / 1000)} 秒后继续`
      await waitForUpload(e.retryAfterMs)
      importProgress.value = progress
    }
  }
}
async function upload(event: Event, fromFolder = false, groupByDirectory = false) {
  const targetFolderId = activeFolder.value?.id
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length || importing.value) return
  const mediaFiles = fromFolder
    ? files.filter(file => file.type.startsWith('image/') || file.type.startsWith('video/'))
    : files
  if (!mediaFiles.length) {
    error.value = '所选文件夹中没有支持的图片或视频'
    return
  }
  const failed: string[] = []
  const byName = new Map(folders.value.map(folder => [folder.name, folder.id]))
  importing.value = true
  importProgress.value = `0/${mediaFiles.length}`
  try {
    for (const [index, file] of mediaFiles.entries()) {
      try {
        let destination = targetFolderId
        if (groupByDirectory) {
          const parts = file.webkitRelativePath.split('/')
          const name = (parts.length > 2 ? parts[1] : parts[0]).trim()
          if (!name || parts.length < 2) throw new Error('缺少目录名称')
          destination = byName.get(name)
          if (!destination) {
            const folder = await withLimitWait(() => createMediaFolder(name), `${index}/${mediaFiles.length}`)
            destination = folder.id
            byName.set(name, folder.id)
            folders.value = [...folders.value, folder]
          }
        }
        await withLimitWait(async () => {
          const delay = nextUploadAt - Date.now()
          if (delay > 0) await waitForUpload(delay)
          // The media endpoint permits 30 uploads per minute.
          nextUploadAt = Date.now() + 2050
          return uploadMediaAsset(file, fromFolder ? file.webkitRelativePath || file.name : undefined, destination)
        }, `${index}/${mediaFiles.length}`)
      } catch {
        failed.push(file.webkitRelativePath || file.name)
      }
      importProgress.value = `${index + 1}/${mediaFiles.length}`
    }
    if (groupByDirectory) await loadFolders()
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '素材目录刷新失败'
    return
  } finally {
    importing.value = false
  }
  const uploaded = mediaFiles.length - failed.length
  if (failed.length) error.value = `已上传 ${uploaded} 个，失败 ${failed.length} 个：${failed.join('、')}`
  else ElMessage.success(fromFolder ? `文件夹上传完成，共 ${uploaded} 个文件，目录索引已保留` : `已上传 ${uploaded} 个文件`)
}
async function sync(row: MediaAsset) {
  try {
    await syncMediaAsset(row.id)
    ElMessage.success('OSS 同步完成')
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'OSS 同步失败'
  }
}
async function move(row: MediaAsset, folderId: string | null) {
  try {
    await moveMediaAsset(row.id, folderId)
    row.folderId = folderId
    await load()
    ElMessage.success('文件夹已更新')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '文件夹更新失败'
  }
}
async function openReferences(row: MediaAsset) {
  referencesAsset.value = row
  references.value = []
  referencesVisible.value = true
  try {
    references.value = await listMediaAssetReferences(row.id)
  } catch (e) {
    referencesVisible.value = false
    error.value = e instanceof Error ? e.message : '引用详情加载失败'
  }
}
async function inspectCleanup() {
  try {
    cleanupResult.value = await runMediaCleanup(true)
    cleanupVisible.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : '媒体清理检查失败'
  }
}
async function executeCleanup() {
  try {
    await ElMessageBox.confirm('将删除已过期且未被引用的草稿媒体对象，是否继续？', '执行媒体清理', {
      confirmButtonText: '执行清理',
      cancelButtonText: '取消',
      type: 'warning'
    })
    cleanupResult.value = await runMediaCleanup(false)
    cleanupVisible.value = true
    await openCleanupAudit()
  } catch (e) {
    if (e !== 'cancel') error.value = e instanceof Error ? e.message : '媒体清理失败'
  }
}
async function openCleanupAudit() {
  try {
    cleanupAudit.value = await listMediaCleanupAudit()
    cleanupAuditVisible.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清理审计加载失败'
  }
}
onMounted(async () => {
  try {
    await Promise.all([loadFolders(), loadPending()])
  } catch (e) {
    error.value = e instanceof Error ? e.message : '文件夹加载失败'
  }
  await load()
})
</script>

<style scoped>
.library-layout {
  display: grid;
  grid-template-columns: minmax(160px, 220px) minmax(0, 1fr);
  gap: 16px;
}
.library-folders,
.library-results {
  background: var(--dd-surface);
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
}
.library-folders {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}
.folder-actions {
  display: grid;
  gap: 6px;
}
.folder-actions .el-button {
  width: 100%;
  height: 32px;
  margin: 0;
}
.folder-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 60vh;
  overflow-y: auto;
}
.folder-list button {
  flex-shrink: 0;
  text-align: left;
  background: transparent;
  color: inherit;
  padding: 9px;
  border: 0;
  cursor: pointer;
}
.library-folders button[aria-current='true'] {
  background: var(--dd-teal-50);
  font-weight: bold;
}
.library-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
  gap: 12px;
  margin: 16px 0;
}
.asset-card {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--dd-line);
  border-radius: 6px;
  overflow-wrap: anywhere;
}
.image-preview {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  cursor: zoom-in;
}
.image-preview img,
.asset-card > video {
  width: 100%;
  height: 110px;
  object-fit: contain;
  background: var(--dd-bg);
}
.asset-card label {
  display: block;
  margin: 8px 0;
}
.deletion-list {
  max-height: 48vh;
  overflow: auto;
}
.deletion-list > li {
  margin: 8px 0;
}
.media-library-page summary {
  cursor: pointer;
}
@media (max-width: 720px) {
  .library-layout {
    grid-template-columns: 1fr;
  }
  .folder-list {
    max-height: 190px;
  }
}

.media-library-page {
  display: grid;
  min-width: 0;
  gap: 16px;
  background: var(--dd-bg);
}

.media-toolbar,
.media-filters {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.media-toolbar {
  display: grid;
  gap: 12px;
  border-top: 3px solid var(--dd-nav);
}

.media-heading h2,
.library-results h3 {
  margin: 0;
  color: var(--dd-nav);
}

.media-heading p {
  margin: 4px 0;
}

.toolbar__actions,
.media-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.toolbar__actions :deep(.el-button + .el-button),
.media-filters :deep(.el-button + .el-button) {
  margin-left: 0;
}

.media-filters .el-select {
  width: min(180px, 100%);
}

.keyword-filter,
.media-filters .el-input {
  width: min(240px, 100%);
}

:global(.media-library-drawer.el-drawer) {
  min-width: min(100%, 480px);
  background: var(--dd-bg);
}

:global(.media-library-drawer .el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: var(--el-drawer-padding-primary);
  border-bottom: 1px solid var(--dd-line);
  background: var(--dd-nav);
  color: var(--dd-surface);
  font-weight: 700;
}

:global(.media-library-drawer .el-drawer__close-btn) {
  color: var(--dd-surface);
}

:global(.media-library-drawer .el-table),
:global(.media-library-drawer .el-descriptions) {
  width: 100%;
  margin-top: 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
}

:global(.media-library-drawer .el-table) {
  --el-table-header-bg-color: var(--dd-teal-50);
  --el-table-header-text-color: var(--dd-nav);
}

:global(.media-library-drawer .el-pagination) {
  margin-top: 12px;
}
</style>
