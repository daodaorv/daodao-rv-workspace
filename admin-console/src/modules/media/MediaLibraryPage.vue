<template>
  <div class="media-library-page">
    <section class="media-toolbar">
      <div class="media-heading">
        <p class="eyebrow">内容与资源</p>
        <h2>媒体资源中心</h2>
        <p class="muted">统一查看本地上传和 OSS 镜像资源，业务页面通过资产选择器引用。</p>
      </div>
      <div class="toolbar__actions">
        <el-select v-model="folderId" clearable class="folder-filter" placeholder="全部文件夹" @change="load">
          <el-option v-for="folder in folders" :key="folder.id" :label="folder.name" :value="folder.id" />
        </el-select>
        <el-input
          v-model="keyword"
          clearable
          class="keyword-filter"
          placeholder="文件名 / 对象路径"
          @keyup.enter="load"
        />
      </div>
      <div class="toolbar__actions">
        <el-button type="primary" plain @click="load">刷新</el-button>
        <el-button type="primary" plain @click="createFolder">新建文件夹</el-button>
        <el-button type="primary" plain @click="openOssSettings">配置 OSS</el-button>
        <el-button type="primary" plain @click="testConnection">测试连接</el-button>
        <el-button type="primary" plain @click="loadOss">查看 OSS 目录</el-button>
        <el-button type="primary" plain @click="pickFile">上传文件</el-button>
        <el-button type="primary" @click="pickFolder">上传文件夹</el-button>
        <input ref="fileInput" type="file" accept="image/*,video/*" hidden @change="upload" />
        <input
          ref="folderInput"
          type="file"
          accept="image/*,video/*"
          webkitdirectory
          directory
          multiple
          hidden
          @change="uploadFolder"
        />
      </div>
    </section>
    <section class="media-filters" aria-label="媒体业务筛选">
      <el-select v-model="domain" clearable filterable placeholder="业务域" @change="load">
        <el-option v-for="value in mediaDomains" :key="value" :label="value" :value="value" />
      </el-select>
      <el-input v-model="entityId" clearable placeholder="实体 ID" @keyup.enter="load" />
      <el-select v-model="purpose" clearable filterable placeholder="用途" @change="load">
        <el-option v-for="value in mediaPurposes" :key="value" :label="value" :value="value" />
      </el-select>
      <el-select v-model="visibility" clearable placeholder="可见性" @change="load">
        <el-option label="公开" value="public" />
        <el-option label="私有" value="private" />
      </el-select>
      <el-button type="primary" plain @click="resetFilters">清空业务筛选</el-button>
      <el-button type="primary" plain @click="inspectCleanup">检查过期草稿</el-button>
      <el-button type="warning" plain @click="executeCleanup">执行清理</el-button>
      <el-button type="primary" plain @click="openCleanupAudit">清理审计</el-button>
      <el-button type="primary" plain @click="promotionsVisible = true">媒体处理任务</el-button>
    </section>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <section class="folder-directory">
      <div class="folder-directory__header">
        <h3>上传目录</h3>
        <span class="muted">{{ directoryPrefix ? '当前目录' : `${directoryFolders.length} 个目录` }}</span>
      </div>
      <div class="directory-breadcrumb">
        <el-button link :disabled="!directoryPrefix" @click="openDirectory('')">全部资源</el-button>
        <span v-for="crumb in directoryCrumbs" :key="crumb.path">
          <span class="muted">/</span>
          <el-button link @click="openDirectory(crumb.path)">{{ crumb.name }}</el-button>
        </span>
      </div>
      <div v-if="directoryFolders.length" class="folder-directory__list">
        <el-button
          v-for="directory in directoryFolders"
          :key="directory.path"
          @click="openDirectory(directory.path)"
        >
          📁 {{ directory.name }}
          <span class="directory-count">{{ directory.count }}</span>
        </el-button>
      </div>
      <p v-else-if="!directoryPrefix && !items.length" class="muted">暂无上传目录。</p>
    </section>
    <el-table class="media-table" v-loading="loading" :data="items" border row-key="id" empty-text="暂无媒体资源">
      <el-table-column prop="filename" label="文件名" min-width="220" />
      <el-table-column prop="relativePath" label="上传目录索引" min-width="260">
        <template #default="{ row }">{{ row.relativePath || '根目录' }}</template>
      </el-table-column>
      <el-table-column prop="kind" label="来源目录" width="180" />
      <el-table-column label="文件夹" width="180">
        <template #default="{ row }">
          <el-select
            :model-value="row.folderId || ''"
            clearable
            placeholder="未归档"
            @change="(value) => move(row, value || null)"
          >
            <el-option v-for="folder in folders" :key="folder.id" :label="folder.name" :value="folder.id" />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column prop="mimeType" label="类型" width="160" />
      <el-table-column label="镜像状态" width="120">
        <template #default="{ row }">{{ mirrorLabel(row.mirrorStatus) }}</template>
      </el-table-column>
      <el-table-column label="预览" width="110">
        <template #default="{ row }">
          <img v-if="row.mimeType.startsWith('image/')" :src="row.url" class="preview" />
          <el-link v-else :href="row.url" target="_blank">打开</el-link>
        </template>
      </el-table-column>
      <el-table-column label="业务引用" min-width="260">
        <template #default="{ row }">
          <div v-if="row.references?.length" class="reference-summary">
            <el-tag v-for="reference in row.references.slice(0, 2)" :key="reference.id" size="small">
              {{ reference.ownerType }}/{{ reference.ownerId }} · {{ reference.field }}
            </el-tag>
            <el-button link type="primary" @click="openReferences(row)">
              查看全部（{{ row.references.length }}）
            </el-button>
          </div>
          <span v-else class="muted">未绑定</span>
        </template>
      </el-table-column>
      <el-table-column prop="createdAt" label="上传时间" width="190" />
      <el-table-column label="操作" width="220">
        <template #default="{ row }">
          <el-button link type="primary" @click="sync(row)" :disabled="row.mirrorStatus === 'synced'">
            同步 OSS
          </el-button>
          <el-button link type="primary" @click="openReferences(row)">引用详情</el-button>
          <span v-if="row.references?.length" title="已被业务引用，不能删除">
            <el-button link type="danger" disabled>删除</el-button>
          </span>
          <el-button v-else link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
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
              row.after ? `检查 ${row.after.inspected} 个会话，清理 ${row.after.cleanedAssets} 个资产` : '无结果'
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
        <el-table-column prop="ownerType" label="业务类型" />
        <el-table-column prop="ownerId" label="实体 ID" />
        <el-table-column prop="field" label="字段" />
        <el-table-column prop="purpose" label="用途" />
        <el-table-column prop="visibility" label="可见性" />
      </el-table>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElInput, ElLink, ElMessage, ElTable, ElTableColumn, ElAlert, ElSelect, ElOption, ElMessageBox, ElDescriptions, ElDescriptionsItem } from 'element-plus'
import { listMediaAssets, listMediaFolders, createMediaFolder, listMediaDirectory, listOssObjects, uploadMediaAsset, syncMediaAsset, deleteMediaAsset, moveMediaAsset, listMediaAssetReferences, runMediaCleanup, listMediaCleanupAudit, type MediaAsset, type MediaAssetFolder, type MediaAssetReference, type MediaCleanupResult, type MediaCleanupAudit } from '@/api/media-library'
import { testOssConnection } from '@/api/media-library'
import MediaPromotionPanel from './MediaPromotionPanel.vue'
const promotionsVisible=ref(false)
const router = useRouter()
const mediaDomains=['media-library','vehicle-models','vehicles','campsites','tours','community','ratings','content-pages','help','rental-rules','stores','special-offers','mall','users','fulfillment','service-work-orders','vehicle-acceptance','static-parking','finance','payments','aftersale','contracts','vehicle-documents']
const mediaPurposes=['gallery','cover','detail','location','video','avatar','identity','driver-license','business-license','evidence','transfer-proof','authorization','settlement','invoice','archive','attachment','photo','check-in','custody','check-out','template','signed']
const keyword=ref(''), folderId=ref(''), domain=ref(''), entityId=ref(''), purpose=ref(''), visibility=ref<'public'|'private'|''>(''), folders=ref<MediaAssetFolder[]>([]), directoryPrefix=ref(''), directoryFolders=ref<Array<{name:string;path:string;count:number}>>([]), loading=ref(false), error=ref(''), items=ref<MediaAsset[]>([]), fileInput=ref<HTMLInputElement|null>(null), folderInput=ref<HTMLInputElement|null>(null)
const ossVisible=ref(false), ossConfigured=ref<boolean|undefined>(), ossObjects=ref<Array<{key:string;size:number;lastModified?:string}>>([])
const hasAssetFilters = computed(() => Boolean(folderId.value || domain.value || entityId.value || purpose.value || visibility.value || keyword.value))
const referencesVisible=ref(false), references=ref<MediaAssetReference[]>([]), referencesAsset=ref<MediaAsset|null>(null)
const cleanupVisible=ref(false), cleanupResult=ref<MediaCleanupResult|null>(null), cleanupAuditVisible=ref(false), cleanupAudit=ref<MediaCleanupAudit[]>([])
async function load(){loading.value=true;error.value='';try{if(hasAssetFilters.value){const result=await listMediaAssets({folderId:folderId.value,domain:domain.value,entityId:entityId.value,purpose:purpose.value,visibility:visibility.value || undefined,keyword:keyword.value,page:1,pageSize:50});items.value=result.items;directoryFolders.value=[]}else{const result=await listMediaDirectory(directoryPrefix.value,keyword.value);items.value=result.items;directoryFolders.value=result.folders}}catch(e){error.value=e instanceof Error?e.message:'媒体资源加载失败'}finally{loading.value=false}}
async function loadFolders(){folders.value=await listMediaFolders()}
async function createFolder(){const result=await ElMessageBox.prompt('请输入文件夹名称','新建媒体文件夹',{confirmButtonText:'保存',cancelButtonText:'取消'}).catch(()=>null);if(!result)return;try{const created=await createMediaFolder(result.value);folders.value=[...folders.value.filter(folder=>folder.id!==created.id),created].sort((a,b)=>a.name.localeCompare(b.name));await loadFolders();ElMessage.success('文件夹已创建')}catch(e){error.value=e instanceof Error?e.message:'文件夹创建失败'}}
function pickFile(){fileInput.value?.click()}
function pickFolder(){folderInput.value?.click()}
function openDirectory(prefix:string){directoryPrefix.value=prefix;folderId.value='';void load()}
function resetFilters(){domain.value='';entityId.value='';purpose.value='';visibility.value='';directoryPrefix.value='';void load()}
const directoryCrumbs = computed(() => { const parts=directoryPrefix.value.split('/').filter(Boolean); return parts.map((name,index)=>({name,path:`${parts.slice(0,index+1).join('/')}/`})) })
async function loadOss(){try{const result=await listOssObjects();ossConfigured.value=result.configured;ossObjects.value=result.items;ossVisible.value=true}catch(e){error.value=e instanceof Error?e.message:'OSS 目录加载失败'}}
function openOssSettings(){void router.push({path:'/system/settings',query:{tab:'oss'}})}
async function testConnection(){try{const result=await testOssConnection();ElMessage.success(`OSS 已连接：${result.bucket}`)}catch(e){error.value=e instanceof Error?e.message:'OSS 连接测试失败'}}
async function upload(event:Event){const input=event.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;try{await uploadMediaAsset(file);ElMessage.success('媒体已上传');await load()}catch(e){error.value=e instanceof Error?e.message:'媒体上传失败'}finally{input.value=''}}
async function uploadFolder(event:Event){const input=event.target as HTMLInputElement;const files=Array.from(input.files||[]);if(!files.length)return;const mediaFiles=files.filter(file=>file.type.startsWith('image/')||file.type.startsWith('video/'));try{if(!mediaFiles.length)throw new Error('所选文件夹中没有支持的图片或视频');let uploaded=0;const failed:string[]=[];for(const file of mediaFiles){try{await uploadMediaAsset(file,file.webkitRelativePath||file.name);uploaded++}catch{failed.push(file.webkitRelativePath||file.name)}}if(failed.length)throw new Error(`已上传 ${uploaded} 个，失败 ${failed.length} 个：${failed.slice(0,3).join('、')}`);ElMessage.success(`文件夹上传完成，共 ${uploaded} 个文件，目录索引已保留`);await load()}catch(e){error.value=e instanceof Error?e.message:'文件夹上传失败'}finally{input.value=''}}
function mirrorLabel(status?:string){return ({synced:'已同步',pending:'待同步',not_configured:'未配置'} as Record<string,string>)[status||'']||status||'未知'}
async function sync(row:MediaAsset){try{await syncMediaAsset(row.id);ElMessage.success('OSS 同步完成');await load()}catch(e){error.value=e instanceof Error?e.message:'OSS 同步失败'}}
async function move(row:MediaAsset, folderId:string|null){try{await moveMediaAsset(row.id,folderId);row.folderId=folderId;ElMessage.success('文件夹已更新')}catch(e){error.value=e instanceof Error?e.message:'文件夹更新失败'}}
async function openReferences(row:MediaAsset){referencesAsset.value=row;references.value=[];referencesVisible.value=true;try{references.value=await listMediaAssetReferences(row.id)}catch(e){referencesVisible.value=false;error.value=e instanceof Error?e.message:'引用详情加载失败'}}
async function inspectCleanup(){try{cleanupResult.value=await runMediaCleanup(true);cleanupVisible.value=true}catch(e){error.value=e instanceof Error?e.message:'媒体清理检查失败'}}
async function executeCleanup(){try{await ElMessageBox.confirm('将删除已过期且未被引用的草稿媒体对象，是否继续？','执行媒体清理',{confirmButtonText:'执行清理',cancelButtonText:'取消',type:'warning'});cleanupResult.value=await runMediaCleanup(false);cleanupVisible.value=true;await openCleanupAudit()}catch(e){if(e !== 'cancel') error.value=e instanceof Error?e.message:'媒体清理失败'}}
async function openCleanupAudit(){try{cleanupAudit.value=await listMediaCleanupAudit();cleanupAuditVisible.value=true}catch(e){error.value=e instanceof Error?e.message:'清理审计加载失败'}}
async function remove(row:MediaAsset){try{if(!row.references){row.references=await listMediaAssetReferences(row.id)}if(row.references.length){ElMessage.warning('已被业务引用，不能删除');return}await deleteMediaAsset(row.id);ElMessage.success('媒体已删除');await load()}catch(e){error.value=e instanceof Error?e.message:'媒体删除失败'}}
onMounted(async()=>{try{await loadFolders()}catch(e){error.value=e instanceof Error?e.message:'文件夹加载失败'}await load()})
</script>

<style scoped>
.media-library-page {
  display: grid;
  min-width: 0;
  gap: 16px;
  background: var(--dd-bg);
}

.media-toolbar,
.media-filters,
.folder-directory {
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
.folder-directory__header h3 {
  margin: 0;
  color: var(--dd-nav);
}

.media-heading .eyebrow {
  color: var(--dd-nav);
}

.media-heading p {
  margin: 4px 0;
}

.toolbar__actions,
.media-filters,
.folder-directory__list,
.directory-breadcrumb,
.reference-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.toolbar__actions :deep(.el-button + .el-button),
.media-filters :deep(.el-button + .el-button),
.folder-directory__list :deep(.el-button + .el-button) {
  margin-left: 0;
}

.folder-filter,
.media-filters .el-select {
  width: min(180px, 100%);
}

.keyword-filter,
.media-filters .el-input {
  width: min(240px, 100%);
}

.folder-directory__header {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 8px;
}

.folder-directory__list {
  margin-top: 12px;
}

.directory-count {
  margin-left: 6px;
  color: var(--dd-nav);
}

.media-table {
  width: 100%;
  border-radius: var(--dd-radius-lg);
  --el-table-header-bg-color: var(--dd-teal-50);
  --el-table-header-text-color: var(--dd-nav);
}

.preview {
  width: 64px;
  height: 48px;
  object-fit: cover;
  border-radius: var(--dd-radius-sm);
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
