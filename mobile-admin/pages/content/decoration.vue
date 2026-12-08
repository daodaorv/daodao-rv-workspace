<template>
  <view class="screen direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view v-if="error" class="error">{{ error }}</view>
    <view class="card page-selection">
      <picker :range="pages" range-key="title" :value="index" :disabled="busy" @change="switchPage">
        <view>选择页面：{{ page?.title || '请选择' }}</view>
      </picker>
      <view v-if="page" class="page-summary">
        <text class="status-pill">{{ statuses[page.status] }}</text>
        <text class="support">当前发布版本 {{ page.publishedVersionNo || '无' }}</text>
        <view v-if="page.description" class="support">{{ page.description }}</view>
      </view>
      <button class="action action-mini" size="mini" :disabled="busy" @tap="reload">刷新页面列表</button>
    </view>
    <view v-if="page">
      <view v-for="(block, i) in page.blocks" :key="block.id" class="card">
        <view class="section-title">{{ labels[block.type] }}</view>
        <input v-model="block.title" :disabled="busy" maxlength="80" placeholder="区块标题" />
        <label class="switch-row">
          启用
          <switch :checked="block.enabled" :disabled="busy" @change="block.enabled = $event.detail.value" />
        </label>
        <view v-for="field in fields[block.type]" :key="field">
          <text>{{ names[field] }}</text>
          <input
            v-model="block.config[field]"
            :disabled="busy"
            :placeholder="names[field]"
            @input="field === 'image' && deleteAsset(block)"
          />
        </view>
        <template v-if="fields[block.type]?.includes('image')">
          <image v-if="imageUrl(block.config.image)" :src="imageUrl(block.config.image)" mode="widthFix" />
          <button class="action action-mini" size="mini" :disabled="busy" @tap="upload(block)">添加图片</button>
        </template>
        <textarea
          v-if="!fields[block.type]"
          v-model="block.raw"
          :disabled="busy"
          maxlength="-1"
          placeholder="区块配置（对象格式）"
        />
        <view class="actions">
          <button class="action action-mini" size="mini" :disabled="busy || !i" @tap="move(i, -1)">上移</button>
          <button
            class="action action-mini"
            size="mini"
            :disabled="busy || i === page.blocks.length - 1"
            @tap="move(i, 1)"
          >
            下移
          </button>
          <button class="action action-mini" size="mini" :disabled="busy" @tap="page.blocks.splice(i, 1)">
            移除区块
          </button>
        </view>
      </view>
      <view class="card editing-actions">
        <picker :disabled="busy || page.blocks.length >= 30" :range="typeOptions" range-key="label" @change="add">
          <view>添加区块</view>
        </picker>
        <input v-model="remark" maxlength="200" :disabled="busy" placeholder="操作备注（选填）" />
        <view class="actions">
          <button class="action" :disabled="busy" @tap="save(false)">保存草稿</button>
          <button class="action" :disabled="busy" @tap="previewLocal">预览当前编辑</button>
          <button class="action" :disabled="busy" @tap="previewSaved()">预览已保存草稿</button>
          <button class="action action-primary" :disabled="busy" @tap="save(true)">发布当前编辑</button>
        </view>
        <view class="actions">
          <button class="action action-mini" size="mini" :disabled="busy" @tap="changeState('offline')">
            下线页面
          </button>
          <button class="action action-mini" size="mini" :disabled="busy" @tap="changeState('archive')">
            归档页面
          </button>
        </view>
      </view>
      <view v-if="preview" class="card preview-card">
        <view class="section-title">{{ preview.title }}</view>
        <view v-for="issue in preview.errors" :key="issue.blockId + issue.field" class="error">
          {{ issue.message }}
        </view>
        <view v-for="b in preview.blocks" :key="b.id" class="preview-block">
          <image v-if="imageUrl(b.config.image)" :src="imageUrl(b.config.image)" mode="widthFix" />
          <text v-else-if="b.config.image">该内置图片暂无预览</text>
          <view>{{ b.config.title || b.title }}</view>
          <view>{{ b.config.subtitle || b.config.content }}</view>
          <view>{{ b.config.buttonText }}</view>
        </view>
        <button class="action action-mini" size="mini" @tap="preview = null">关闭预览</button>
      </view>
      <view v-for="v in page.versions" :key="v.versionNo" class="card version-card">
        <view class="support">版本 {{ v.versionNo }} · {{ v.createdAt }} {{ v.remark }}</view>
        <view class="actions">
          <button class="action action-mini" size="mini" :disabled="busy" @tap="previewSaved(v.versionNo)">
            预览版本
          </button>
          <button
            class="action action-mini"
            size="mini"
            :disabled="busy"
            @tap="changeState('rollback', v.versionNo)"
          >
            回滚到此版本
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import MediaSourcePicker from '../../components/MediaSourcePicker.vue'
import { computed, ref, watch } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession, uploadPhoto } from '../../utils/api.js'
const mediaPicker = ref(null)
const base = '/ops/v1/content/pages'
const labels = { banner:'轮播图', notice:'公告条', visual_hero:'视觉主图', feature_card:'入口卡片', empty_state:'空状态图', poster_template:'海报底图', vehicle_recommendation:'车辆推荐', activity_entry:'活动入口', campsite_recommendation:'营地推荐', article_list:'文章列表', customer_service:'客服入口' }
const fields = { banner:['image','title','link'], notice:['content','link'], visual_hero:['image','title','subtitle'], feature_card:['image','key','title','subtitle','link'], empty_state:['image','title','buttonText','subtitle','link'], poster_template:['image','title','subtitle'] }
const presets = {home:['banner','notice'],coupon_mall:['banner'],membership:['visual_hero'],community:['feature_card'],hosting:['notice','empty_state'],promotion_center:['poster_template']}
const bundledImages = new Set(['logo.png','场景推荐2.jpg','c1.png','c2.png','c3.png','images/member-plus-bg.png','images/campsite-1.jpg','images/empty-vehicle.png'])
function imageUrl(url) {
  if (typeof url !== 'string') return ''
  if (!url.startsWith('/static/')) return url
  const key=url.slice(8)
  return bundledImages.has(key) ? '/static/decoration/'+key+'.jpg' : ''
}
const names = {image:'图片地址',title:'展示标题',subtitle:'说明文案',key:'入口标识',link:'跳转路径',content:'公告内容',buttonText:'按钮文案'}
const statuses = {draft:'草稿',published:'已发布',offline:'已下线',archived:'已归档'}
const pages=ref([]), page=ref(null), preview=ref(null), remark=ref(''), error=ref(''), busy=ref(false)
const index=computed(()=>Math.max(0,pages.value.findIndex(p=>p.key===page.value?.key)))
const typeOptions=computed(()=>Array.from(new Set([...(presets[page.value?.key] || Object.keys(labels)), ...(page.value?.blocks || []).map(b=>b.type)])).map(type=>({type,label:labels[type]})))
let baseline='', owner='', generation=0, sequence=0
function accept(data) {
  page.value={...data, blocks:data.blocks.map(b=>({...b,raw:JSON.stringify(b.config,null,2)}))}
  baseline=JSON.stringify(page.value.blocks); remark.value=''; preview.value=null
}
function confirm(content) {return new Promise(resolve=>uni.showModal({title:'请确认',content,success:r=>resolve(r.confirm),fail:()=>resolve(false)}))}
async function discard() {return !page.value || baseline===JSON.stringify(page.value.blocks) || await confirm('放弃当前未保存的区块修改？')}
async function run(action) {
  if (busy.value || !requireSession()) return
  const current=generation
  const valid=()=>current===generation && owner===getSessionAccountId()
  busy.value=true; error.value=''
  try { await action(valid) } catch(e) { if(valid() && !String(e.errMsg || '').includes('cancel')) error.value=e.message || '操作失败，请重试' }
  finally {if(current===generation) busy.value=false}
}
async function load() {
  await run(async valid=>{
    let number=1; const all=[]
    while(true) {
      const result=await request(base,{data:{channel:'miniprogram',page:number,pageSize:50}})
      if(!valid()) return
      all.push(...result.pages); if(all.length>=result.pagination.total || result.pages.length<50) break
      number++
    }
    const key=all.find(p=>p.key===page.value?.key)?.key || all[0]?.key
    const detail=key && await request(base+'/'+encodeURIComponent(key))
    if(valid()){pages.value=all; if(detail) accept(detail); else page.value=null}
  })
}
async function reload(){if(await discard()) await load()}
async function switchPage(e){const selected=pages.value[Number(e.detail.value)]; if(!selected || !await discard()) return; await run(async valid=>{const data=await request(base+'/'+encodeURIComponent(selected.key)); if(valid()) accept(data)})}
function add(e){const type=typeOptions.value[Number(e.detail.value)].type;page.value.blocks.push({id:'mobile-'+Date.now()+'-'+(++sequence),type,title:labels[type],enabled:true,config:{},raw:'{}'})}
function move(i,delta){const blocks=page.value.blocks; const [block]=blocks.splice(i,1); blocks.splice(i+delta,0,block)}
function deleteAsset(b){delete b.config.imageAssetId}
function blocks(){return page.value.blocks.map(({id,type,title,enabled,config,raw},sort)=>{
  if(!fields[type]) {try {config=JSON.parse(raw); if(!config || Array.isArray(config) || typeof config!=='object') throw Error()}catch{throw new Error('请填写有效的区块配置对象')}}
  return {id,type,title,enabled,config,sort}
})}
const path=()=>base+'/'+encodeURIComponent(page.value.key)
async function upload(block){await run(async valid=>{
  const source = await mediaPicker.value.choose('image', page.value.title)
  if (!source || !valid()) return
  const asset = source.asset || await uploadPhoto('/ops/v1/content/assets/upload?pageKey='+encodeURIComponent(page.value.key)+'&purpose=gallery',source.file,'页面图片上传失败')
  if (valid()) Object.assign(block.config, { image: asset.url, imageAssetId: asset.id })
})}
function previewLocal(){try{preview.value={title:'当前编辑预览',blocks:blocks().filter(b=>b.enabled),errors:[]}}catch(e){error.value=e.message}}
async function previewSaved(versionNo){await run(async valid=>{const data=await request(path()+'/preview',{data:versionNo?{versionNo}:{}});if(valid()) preview.value={title:versionNo?'版本 '+versionNo:'已保存草稿',blocks:data.blocks.filter(b=>b.enabled),errors:data.validation.errors}})}
async function save(publish){if(publish && !await confirm('确定发布当前编辑的区块？')) return; await run(async valid=>{const data=await request(path()+'/draft',{method:'PUT',data:{blocks:blocks(),action:publish?'publish':'save_draft',remark:remark.value}});if(valid()){accept(data);uni.showToast({title:publish?'发布成功':'草稿已保存'})}})}
async function changeState(action,versionNo){const label={rollback:'回滚',offline:'下线',archive:'归档'}[action];if(!await discard() || !await confirm('确定'+label+'此页面？')) return; await run(async valid=>{const data=await request(path()+'/'+action,{method:'POST',data:{remark:remark.value,...(versionNo?{versionNo}:{})}});if(valid()){accept(data);uni.showToast({title:label+'成功'})}})}
watch(()=>page.value?.blocks,()=>{preview.value=null},{deep:true})
function start(){generation++; owner=getSessionAccountId(); busy.value=false;pages.value=[];page.value=null;preview.value=null;load()}
onLoad(start)
onShow(()=>{if(owner!==getSessionAccountId()) start()})
</script>
<style scoped>
.page-selection,
.editing-actions,
.preview-card,
.version-card {
  display: grid;
  gap: 16rpx;
}

.page-summary,
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
}

.page-summary .support:last-child {
  flex-basis: 100%;
}

.direction-b-screen .action-mini {
  justify-self: start;
  min-height: 64rpx;
  font-size: var(--dd-mobile-support);
}

input,
textarea,
picker > view {
  box-sizing: border-box;
  width: 100%;
  min-height: 88rpx;
  margin: 8rpx 0;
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

textarea {
  min-height: 160rpx;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12rpx 0;
}

image {
  display: block;
  width: 100%;
  margin: 12rpx 0;
  border-radius: var(--dd-radius);
}

.preview-block {
  padding: 16rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
  overflow-wrap: anywhere;
}
</style>
