<template>
  <div class="page">
    <el-tabs v-model="tab" @tab-change="changeTab">
      <el-tab-pane label="套餐管理" name="products"/>
      <el-tab-pane label="车辆排期" name="schedule"/>
      <el-tab-pane label="通用设置" name="settings"/>
    </el-tabs>
    <OfferTemplatePanel v-if="tab==='settings'" @published="loadSpecialOffers()" />
    <template v-else>
    <section class="toolbar">
      <div>
        <p class="eyebrow">特惠租车中心</p>
        <h2>{{ tab==='schedule' ? '车辆排期' : '特惠套餐配置' }}</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="线路 / 车辆 / 门店 / 编号" @keyup.enter="loadSpecialOffers(1)" @clear="loadSpecialOffers(1)" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadSpecialOffers(1)">
          <el-option label="全部状态" value="all" />
          <el-option label="启用" value="active" />
          <el-option label="停用" value="inactive" />
        </el-select>
        <el-button v-if="tab==='products'" type="primary" @click="openEditor(null)">新增套餐</el-button>
        <el-button type="primary" plain @click="loadSpecialOffers()">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <template v-if="tab==='schedule'">
      <el-select v-if="!loading && specialOffers.length" v-model="scheduleId" filterable aria-label="选择套餐查看排期" @change="remember">
        <el-option v-for="offer in specialOffers" :key="offer.id" :label="offer.vehicle.name+' · '+offer.route.from+' → '+offer.route.to+' · '+offer.id" :value="offer.id"/>
      </el-select>
      <OfferSchedule v-if="!loading && selected" :offer="selected" v-model="scope" @order="openOrder"/>
      <p v-else-if="!loading && !errorMessage">当前筛选范围暂无套餐，请调整搜索条件。</p>
    </template>
    <template v-else>
    <el-alert class="offer-policy" type="info" :closable="false" title="套餐价已含按时归还至指定门店的异地还车费。保险与增选服务沿用普通租赁规则。">
      <template #default>
        <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
      </template>
    </el-alert>

    <div class="table-surface">
      <el-table v-loading="loading" :data="specialOffers" row-key="id" border empty-text="暂无特惠套餐数据">
        <el-table-column label="套餐 / 线路" min-width="240">
          <template #default="{ row }">
            <strong>{{ row.route.from }} → {{ row.route.to }}</strong>
            <small class="muted">编号 {{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column label="车辆 / 门店" min-width="260">
          <template #default="{ row }">
            <strong>{{ row.vehicle.name }}</strong>
            <small class="muted">取车 {{ row.pickupStore.name }} · 候选还车 {{ formatReturnStores(row) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="价格" align="right" min-width="140">
          <template #default="{ row }">
            ￥{{ row.packagePrice }}
            <small class="muted">{{ row.rentalDays }} 天套餐</small>
          </template>
        </el-table-column>
        <el-table-column label="活动名额" min-width="140">
          <template #default="{ row }">
            剩余 {{ row.remainingQuota }} / 共 {{ row.totalQuota }}
            <small class="muted">已占用 {{ row.bookedCount }}</small>
          </template>
        </el-table-column>
        <el-table-column label="可售日期" min-width="170">
          <template #default="{ row }">
            {{ row.availableTimeRange.start }} - {{ row.availableTimeRange.end }}
          </template>
        </el-table-column>
        <el-table-column label="启停 / 可售条件" min-width="160">
          <template #default="{ row }">
            <span class="tag-list">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
            </span>
            <small class="muted">{{ row.saleReason || (row.active ? '按所选时段确认' : '未上架') }}</small>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="250" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="showDetail(row)">详情</el-button>
            <el-button link type="primary" @click="openEditor(row)">编辑</el-button>
            <el-button link type="primary" @click="openSchedule(row,'all')">排期</el-button>
            <el-button link type="primary" @click="openSchedule(row,'offer')">订单</el-button>
            <el-button
              link
              :loading="activeOfferId === row.id"
              @click="handleActiveToggle(row)"
            >
              {{ row.active ? '停用' : '启用' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    </template>
    <el-pagination
      v-if="pagination.total > pagination.pageSize"
      :current-page="pagination.current"
      :page-size="pagination.pageSize"
      :total="pagination.total"
      :disabled="loading"
      layout="total, prev, pager, next"
      @current-change="loadSpecialOffers"
    />

    </template>
    <el-drawer class="direction-b-drawer" v-model="detailVisible" size="560px" title="特惠套餐详情">
      <el-descriptions v-if="selectedOfferDetail" :column="1" border>
        <el-descriptions-item label="线路">{{ selectedOfferDetail.route.from }} → {{ selectedOfferDetail.route.to }}</el-descriptions-item>
        <el-descriptions-item label="指定车辆">{{ selectedOfferDetail.vehicle.name }}</el-descriptions-item>
        <el-descriptions-item label="取车门店">{{ selectedOfferDetail.pickupStore.name }}</el-descriptions-item>
        <el-descriptions-item label="候选还车门店">{{ formatReturnStores(selectedOfferDetail) }}</el-descriptions-item>
        <el-descriptions-item label="固定租期">{{ selectedOfferDetail.rentalDays }} 天</el-descriptions-item>
        <el-descriptions-item label="可售取车日期">{{ selectedOfferDetail.availableTimeRange.start }} 至 {{ selectedOfferDetail.availableTimeRange.end }}</el-descriptions-item>
        <el-descriptions-item label="套餐价">￥{{ selectedOfferDetail.packagePrice }}</el-descriptions-item>
        <el-descriptions-item label="套餐公告">{{ selectedOfferDetail.announcement }}</el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.packageIncludes.length" label="套餐包含">
          <p v-for="item in selectedOfferDetail.packageIncludes" :key="item.name">{{ item.name }} · {{ item.description }}</p>
        </el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.bookingNotices.length" label="预订须知">
          <p v-for="notice in selectedOfferDetail.bookingNotices" :key="notice">{{ notice }}</p>
        </el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.cancellationPolicy.length" label="取消规则">
          <p v-for="rule in selectedOfferDetail.cancellationPolicy" :key="rule.condition">{{ rule.condition }} · {{ rule.result }}</p>
        </el-descriptions-item>
      </el-descriptions>
    </el-drawer>

    <OfferEditor v-if="editorVisible" :source="editing" @close="editorVisible=false" @saved="loadSpecialOffers()" />
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert, ElButton, ElDescriptions, ElDescriptionsItem, ElDrawer, ElInput, ElMessage, ElOption,
  ElPagination, ElSelect, ElTable, ElTableColumn, ElTag, ElTabs, ElTabPane
} from 'element-plus'
import OfferEditor from './OfferEditor.vue'
import OfferSchedule from './OfferSchedule.vue'
import OfferTemplatePanel from './OfferTemplatePanel.vue'
import { fetchAdminSpecialOfferDetail, fetchAdminSpecialOffers, updateAdminSpecialOffer } from '@/api/special-offers'
import type { AdminSpecialOfferRecord } from '@/api/types/special-offers'
import { normalizeAdminSpecialOfferListPayload, normalizeAdminSpecialOfferPayload, normalizeAdminSpecialOfferStatusFilter } from '../special-offer-page-logic'

const route = useRoute()
const router = useRouter()
const tab = ref(route.query.tab==='schedule' ? 'schedule' : route.query.tab==='settings' ? 'settings' : 'products')
const scope = ref<'all'|'offer'>(route.query.scope==='offer'?'offer':'all')
const scheduleId = ref(String(route.query.schedule || ''))
const specialOffers = ref<AdminSpecialOfferRecord[]>([])
const selected = computed(()=>specialOffers.value.find(o=>o.id===scheduleId.value))
const keyword = ref(String(route.query.keyword || ''))
const statusFilter = ref(['active','inactive'].includes(String(route.query.status))?String(route.query.status):'all')
const loading = ref(false)
const errorMessage = ref('')
const activeOfferId = ref('')
const editing = ref<AdminSpecialOfferRecord|null>(null)
const editorVisible = ref(false)
const detailVisible = ref(false)
const selectedOfferDetail = ref<AdminSpecialOfferRecord | null>(null)
const initialPage=Number(route.query.page)
const pagination = ref({ current: Number.isInteger(initialPage)&&initialPage>0 ? initialPage:1, pageSize:20, total:0, pages:0 })
let version=0
const applied = ref({keyword:keyword.value, status:statusFilter.value})

let ownNavigation: { fullPath: string } | undefined
onScopeDispose(router.options.history.listen(() => { ownNavigation = undefined }))
async function remember() {
  const target = {name:'special-offers',query:{
    tab:tab.value==='products'?undefined:tab.value, keyword:applied.value.keyword || undefined,
    status:normalizeAdminSpecialOfferStatusFilter(applied.value.status),
    page:pagination.value.current>1 ? String(pagination.value.current) : undefined,
    schedule:tab.value==='schedule'?scheduleId.value:undefined,
    scope:tab.value==='schedule'?scope.value:undefined
  }}
  const navigation = { fullPath: router.resolve(target).fullPath }
  ownNavigation = navigation
  try { await router.replace(target) }
  finally { if (ownNavigation === navigation) ownNavigation = undefined }
}
async function openOrder(id:string) {
  if (loading.value) return
  await remember()
  const { tab: specialOffersTab, ...query } = route.query
  await router.push({name:'order-detail',params:{orderIdOrOrderNo:id},query:{...query,specialOffersTab,fromSpecialOffers:'1'}})
}
function openSchedule(offer:AdminSpecialOfferRecord,mode:'all'|'offer'){
  scheduleId.value=offer.id
  scope.value=mode
  tab.value='schedule'
  void remember()
}
function changeTab() {
  if(tab.value==='schedule' && !selected.value) scheduleId.value=specialOffers.value[0]?.id || ''
  void remember()
}
function formatReturnStores(offer:AdminSpecialOfferRecord) {
  return offer.returnStores.map(s=>s.name).join('、')
}
async function loadSpecialOffers(page = pagination.value.current) {
  const current=++version
  loading.value=true
  errorMessage.value=''
  const filters={keyword:keyword.value,status:statusFilter.value}
  try {
    const payload=await fetchAdminSpecialOffers({...filters,status:normalizeAdminSpecialOfferStatusFilter(filters.status),page,pageSize:pagination.value.pageSize})
    if (current!==version) return
    const normalized=normalizeAdminSpecialOfferListPayload(payload,{...pagination.value,current:page})
    if(page>1 && !normalized.offers.length) {
      await loadSpecialOffers(Math.max(1,Math.min(page-1,normalized.pagination.pages)))
      return
    }
    specialOffers.value=normalized.offers
    pagination.value=normalized.pagination
    applied.value=filters
    if(!selected.value) scheduleId.value=specialOffers.value[0]?.id || ''
    if(router.currentRoute.value.name==='special-offers') await remember()
  } catch(e) {
    if(current===version) {
      specialOffers.value=[]
      errorMessage.value=e instanceof Error?e.message:'套餐加载失败，请重试'
    }
  } finally { if(current===version) loading.value=false }
}
async function showDetail(offer:AdminSpecialOfferRecord){
  try{
    selectedOfferDetail.value=normalizeAdminSpecialOfferPayload(await fetchAdminSpecialOfferDetail(offer.id))
    detailVisible.value=true
  }catch(e){errorMessage.value=e instanceof Error?e.message:'详情加载失败，请重试'}
}
function openEditor(offer:AdminSpecialOfferRecord|null){
  editing.value=offer
  editorVisible.value=true
}
async function handleActiveToggle(offer:AdminSpecialOfferRecord){
  if(activeOfferId.value) return
  activeOfferId.value=offer.id
  try{
    await updateAdminSpecialOffer(offer.id,{active:!offer.active,expectedUpdatedAt:offer.updatedAt})
    ElMessage.success('套餐状态已更新')
    await loadSpecialOffers()
  }catch(e){errorMessage.value=e instanceof Error?e.message:'套餐状态更新失败，请刷新后重试'}
  finally{activeOfferId.value=''}
}
watch(() => route.query, (query, previous) => {
  if (route.name !== 'special-offers') { version++; return }
  if (ownNavigation?.fullPath === route.fullPath) return
  const nextTab = query.tab === 'schedule' || query.tab === 'settings' ? query.tab : 'products'
  const nextScope = query.scope === 'offer' ? 'offer' : 'all'
  const nextSchedule = typeof query.schedule === 'string' ? query.schedule : ''
  const nextKeyword = typeof query.keyword === 'string' ? query.keyword : ''
  const nextStatus = query.status === 'active' || query.status === 'inactive' ? query.status : 'all'
  const parsedPage = typeof query.page === 'string' ? Number(query.page) : 1
  const nextPage = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1
  if (previous && nextTab === tab.value && nextScope === scope.value &&
      (nextTab !== 'schedule' || nextSchedule === scheduleId.value) && nextPage === pagination.value.current &&
      nextKeyword === applied.value.keyword && nextStatus === applied.value.status &&
      nextKeyword === keyword.value && nextStatus === statusFilter.value) return
  tab.value = nextTab
  scope.value = nextScope
  scheduleId.value = nextSchedule
  keyword.value = nextKeyword
  statusFilter.value = nextStatus
  pagination.value.current = nextPage
  void loadSpecialOffers(nextPage)
}, { immediate: true })
</script>

<style scoped>
.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: minmax(160px, 280px) 140px auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.tag-list {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.offer-policy {
  --el-alert-bg-color: var(--dd-teal-50);
}

@media (max-width: 960px) {
  .toolbar,
  .toolbar__actions {
    grid-template-columns: 1fr;
  }
}
.page {
  min-width: 0;
}

.table-surface {
  min-width: 0;
  overflow-x: auto;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.table-surface :deep(.el-table),
.direction-b-drawer :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}
</style>
