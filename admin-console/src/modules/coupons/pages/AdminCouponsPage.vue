<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">优惠券中心</p>
        <h2>优惠券模板与库存</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="名称 / 编号 / 说明" @keyup.enter="loadCoupons" />
        <el-select v-model="categoryFilter" placeholder="分类" @change="loadCoupons">
          <el-option label="全部分类" value="all" />
          <el-option label="满减券" value="discount" />
          <el-option label="折扣券" value="rate" />
          <el-option label="日租抵扣" value="daily" />
          <el-option label="服务费减免" value="service" />
          <el-option label="特殊券种" value="special" />
        </el-select>
        <el-select v-model="statusFilter" placeholder="状态" @change="loadCoupons">
          <el-option label="全部状态" value="all" />
          <el-option label="启用" value="active" />
          <el-option label="停用" value="inactive" />
        </el-select>
        <el-button type="primary" @click="loadCoupons">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="coupons" row-key="id" border empty-text="暂无优惠券数据">
      <el-table-column label="优惠券" min-width="220">
        <template #default="{ row }">
          <strong>{{ row.name }}</strong>
          <small class="muted">{{ row.id }}</small>
        </template>
      </el-table-column>
      <el-table-column label="分类" min-width="120">
        <template #default="{ row }">
          {{ row.categoryName }}
        </template>
      </el-table-column>
      <el-table-column label="面额" min-width="100">
        <template #default="{ row }">¥{{ row.amount }}</template>
      </el-table-column>
      <el-table-column label="库存" min-width="140">
        <template #default="{ row }">
          {{ row.availableStock }} / {{ row.stock }}
          <small class="muted">已领 {{ row.claimedCount }}</small>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="有效期" min-width="180">
        <template #default="{ row }">
          {{ formatValidity(row) }}
        </template>
      </el-table-column>
      <el-table-column label="标签" min-width="160">
        <template #default="{ row }">
          <span class="flags">
            <el-tag v-if="row.isHot" type="danger" effect="plain">hot</el-tag>
            <el-tag v-if="row.isNew" type="warning" effect="plain">new</el-tag>
            <el-tag v-if="row.isVip" type="primary" effect="plain">vip</el-tag>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="220">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          <el-button link :loading="activeCouponId === row.id" @click="handleStatus(row, row.status === 'active' ? 'inactive' : 'active')">
            {{ row.status === 'active' ? '停用' : '启用' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="560px" title="优惠券详情">
      <pre class="detail-json">{{ selectedCouponDetail }}</pre>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDrawer, ElInput, ElMessage, ElOption, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { fetchAdminCouponDetail, fetchAdminCoupons, updateAdminCouponStatus } from '@/api/coupons'
import type { AdminCouponRecord } from '@/api/types'
import {
  buildAdminCouponStatusPlan,
  evaluateAdminCouponLoad,
  normalizeAdminCouponCategoryFilter,
  normalizeAdminCouponListPayload,
  normalizeAdminCouponStatusFilter
} from '../coupons-page-logic'

const coupons = ref<AdminCouponRecord[]>([])
const keyword = ref('')
const categoryFilter = ref('all')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const activeCouponId = ref('')
const detailVisible = ref(false)
const selectedCouponDetail = ref('')
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

function formatValidity(coupon: AdminCouponRecord) {
  const start = coupon.validFrom ? coupon.validFrom.slice(0, 10) : ''
  const end = coupon.validTo ? coupon.validTo.slice(0, 10) : ''
  if (start && end) {
    return `${start} - ${end}`
  }
  if (end) {
    return `至 ${end}`
  }
  if (start) {
    return `自 ${start}`
  }
  return '不限'
}

async function loadCoupons() {
  if (evaluateAdminCouponLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCoupons({
      keyword: keyword.value,
      category: normalizeAdminCouponCategoryFilter(categoryFilter.value),
      status: normalizeAdminCouponStatusFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminCouponListPayload(payload, pagination.value)
    coupons.value = normalized.coupons
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券数据加载失败'
  } finally {
    loading.value = false
  }
}

async function showDetail(coupon: AdminCouponRecord) {
  try {
    selectedCouponDetail.value = JSON.stringify(await fetchAdminCouponDetail(coupon.id), null, 2)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券详情加载失败'
  }
}

async function handleStatus(coupon: AdminCouponRecord, status: 'active' | 'inactive') {
  const plan = buildAdminCouponStatusPlan({ activeCouponId: activeCouponId.value, coupon, status })
  if (plan.status !== 'ready') {
    return
  }

  activeCouponId.value = plan.couponId
  try {
    await updateAdminCouponStatus({ couponId: plan.couponId, status: plan.nextStatus })
    ElMessage.success('优惠券状态已更新')
    await loadCoupons()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券状态更新失败'
  } finally {
    activeCouponId.value = ''
  }
}

onMounted(loadCoupons)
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
  grid-template-columns: 240px 140px 120px auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.flags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.detail-json {
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
