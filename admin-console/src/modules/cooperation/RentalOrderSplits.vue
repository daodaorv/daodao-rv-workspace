<template>
  <section>
    <h2>订单分账</h2>
    <p>订单完成后入账，退款按比例冲减。代交接服务费可到结算总表查询。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="filters.orderNo" clearable placeholder="平台订单号" @keyup.enter="search" />
      <el-select v-model="filters.sourceType" clearable placeholder="全部来源" @change="search">
        <el-option v-for="(label, key) in sources" :key="key" :label="label" :value="key" />
      </el-select>
      <el-select v-model="filters.partyId" filterable clearable placeholder="合作方或车主" @change="search">
        <el-option v-for="party in parties" :key="party.id" :label="party.label" :value="party.id" />
      </el-select>
      <el-select v-model="filters.mode" clearable placeholder="全部合作方式" @change="search">
        <el-option label="按订单分润点" value="points" /><el-option label="按天底价" value="floor" />
      </el-select>
      <el-select v-model="filters.status" clearable placeholder="全部入账状态" @change="search">
        <el-option label="已入账" value="posted" /><el-option label="待核对" value="review" /><el-option label="未入账" value="pending" />
      </el-select>
      <el-button @click="search">查询</el-button>
      <el-button v-if="filters.vehicleId" @click="filters.vehicleId = ''; search()">清除车辆筛选</el-button>
      <router-link to="/finance/rental-settlements/reconciliation">打开结算总表</router-link>
    </div>
    <el-table v-loading="loading" :data="items">
      <el-table-column prop="orderNo" label="平台订单号" min-width="148" />
      <el-table-column label="车辆" min-width="132"><template #default="{ row }">{{ row.vehicle.licensePlate || '未录入车牌' }} · {{ row.vehicle.name }}</template></el-table-column>
      <el-table-column label="订单收费合计" min-width="110"><template #default="{ row }">{{ money(row.orderTotalCents) }}</template></el-table-column>
      <el-table-column label="不分润费用" min-width="138"><template #default="{ row }"><div v-for="fee in row.excludedItems" :key="fee.id">{{ fee.name }} {{ money(fee.amountCents) }}</div><span v-if="!row.excludedItems.length">—</span></template></el-table-column>
      <el-table-column label="可分润基数" min-width="105"><template #default="{ row }">{{ money(row.distributableCents) }}</template></el-table-column>
      <el-table-column label="供车方锁定" min-width="120"><template #default="{ row }">{{ describe(row) }}</template></el-table-column>
      <el-table-column label="合作商或车主应得" min-width="136"><template #default="{ row }">{{ money(sumAllocation(row, ['hosting_owner', 'vehicle_source', 'vehicle_source_floor']) ?? row.hostingOwnerCents) }}</template></el-table-column>
      <el-table-column label="平台剩余" min-width="96"><template #default="{ row }">{{ money(row.platformRemainderCents) }}</template></el-table-column>
      <el-table-column label="获客方" min-width="120"><template #default="{ row }">
        <template v-if="acquisition(row)">{{ acquisition(row)?.partyRole === 'user' ? '分享用户' : '渠道' }} {{ acquisition(row)?.partyName }} {{ money(sumAllocation(row, ['user', 'distributor'])) }}</template>
        <span v-else>—</span>
      </template></el-table-column>
      <el-table-column v-if="showStore" label="履约门店分润" min-width="145"><template #default="{ row }">{{ money(sumAllocation(row, ['store'])) }}</template></el-table-column>
      <el-table-column label="平台最终所得" min-width="110"><template #default="{ row }">{{ money(sumAllocation(row, ['platform'])) }}</template></el-table-column>
      <el-table-column label="入账状态" min-width="90"><template #default="{ row }"><el-tag :type="row.status === 'posted' ? 'success' : 'info'">{{ row.status === 'posted' ? '已入账' : row.status === 'review' ? '待核对' : '未入账' }}</el-tag></template></el-table-column>
      <el-table-column label="操作" fixed="right" min-width="180"><template #default="{ row }">
        <el-button type="primary" link @click="selected = row">查看该单明细</el-button>
        <router-link :to="{ path: '/vehicles', query: { vehicleId: row.vehicle.id, panel: 'cost' } }">查看车辆成本</router-link>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <details>
      <summary>分账计算举例</summary>
      <p>直营车辆可分配 1000 元，门店按 10% 得 100 元，推广人按 5% 得 50 元，平台得 850 元。</p>
      <p>举例，非默认：订单可分配金额 1000 元，合作方按车辆成本比例 65% 得 650 元，门店按 10% 得 100 元，推广人按 5% 得 50 元，平台余款 200 元。</p>
      <p>举例，非默认：合作车辆按日结算 400 元，实际履约 12 小时应付合作方 200 元。</p>
      <p>举例，非默认：托管可分润 1000 元，车主占 70%，门店服务比例 10%，订单推广比例 5%，车主得 700 元、门店得 100 元、推广人得 50 元、平台得 150 元。</p>
    </details>
    <el-dialog :model-value="!!selected" title="订单分账明细" @update:model-value="closeDetail">
      <template v-if="selected">
        <p>{{ selected.orderNo }} · 可分润基数 {{ money(selected.distributableCents) }} · {{ selected.status === 'posted' ? '已入账' : selected.status === 'review' ? '待核对' : '未入账' }}</p>
        <el-alert v-if="selected.reviewReason" :title="selected.reviewReason" type="warning" :closable="false" />
        <template v-if="selected.unifiedBasis || selected.sourceType === 'hosting' || selected.segments?.length">
          <template v-if="selected.sourceType === 'hosting' && !selected.segments?.length">
          <p>执行车辆：{{ selected.vehicle.licensePlate || selected.vehicle.name }} 车主：{{ selected.sourceOwnerName || '待核对' }}</p>
          <p>托管合同：{{ selected.contractNo || '待核对' }} 合同快照时间：{{ selected.contractCapturedAt ? new Date(selected.contractCapturedAt).toLocaleString('zh-CN') : '待核对' }}</p>
          <p>车主比例：{{ selected.hostingOwnerBasisPoints == null ? '待核对' : selected.hostingOwnerBasisPoints / 100 + '%' }} 车主应得：{{ money(selected.hostingOwnerCents) }}</p>
          </template>
          <section v-if="selected.segments?.length" aria-label="车辆履约分段">
            <h3>车辆履约分段</h3>
            <p v-for="segment in selected.segments" :key="segment.startedAt">
              {{ segment.vehicleId }} · {{ segment.sourceType === 'hosting' ? '托管' : segment.sourceType === 'partner' ? '合作供车' : '平台直营' }} · {{ new Date(segment.startedAt).toLocaleString('zh-CN') }} 至 {{ new Date(segment.endedAt).toLocaleString('zh-CN') }}<br>
              <span v-if="segment.contractNo">合同 {{ segment.contractNo }} · </span><span v-if="segment.costRecordId">成本记录 {{ segment.costRecordId }} · </span><span v-if="segment.partyId">收款方 {{ selected.allocations.find(entry => entry.partyId === segment.partyId)?.partyName || segment.partyId }} · </span>分段基数 {{ money(segment.basisCents) }} · <span v-if="segment.basisPoints != null">{{ segment.sourceType === 'partner' ? '合作方比例' : '车主比例' }} {{ segment.basisPoints / 100 }}% · </span><span v-if="segment.dailyCents != null">固定日额 {{ money(segment.dailyCents) }} · </span>供车应付 {{ money(segment.amountCents) }}
            </p>
          </section>
          <p>方案：{{ selected.planName || '待核对' }} 版本：{{ selected.planVersion ?? '待核对' }}</p>
          <p>发车门店：{{ selected.pickupStoreName }} 还车门店：{{ selected.returnStoreName }}</p>
          <p v-for="store in selected.storeShares" :key="store.id">{{ store.name }} · {{ store.storeType === 'direct' ? '直营' : store.storeType === 'partner' ? '加盟' : '渠道商' }} · 门店服务分润 {{ money(store.amountCents) }}</p>
          <p v-if="selected.promotionRule">推广规则：{{ selected.promotionRule.ruleId }} 订单推广比例：{{ selected.promotionRule.basisPoints / 100 }}%</p>
          <p v-if="selected.unifiedBasis">门店和订单推广奖励按整单可分配金额计提。各车辆按实际履约时段结算，平台取得最终余额。</p>
        </template>
        <el-button v-if="selected.unifiedBasis && selected.status !== 'posted' && ['completed', 'settled'].includes(selected.orderStatus || '')" :loading="retrying" @click="retry(selected)">复核并重试分账</el-button>
        <el-table :data="selected.allocations">
          <el-table-column label="参与方"><template #default="{ row }">{{ row.partyName || roles[row.partyRole] || '待核对' }}</template></el-table-column>
          <el-table-column label="分润角色"><template #default="{ row }">{{ roles[row.partyRole] || '其他' }}</template></el-table-column>
          <el-table-column label="分账金额"><template #default="{ row }">{{ money(row.amountCents) }}</template></el-table-column>
          <el-table-column label="退款冲减"><template #default="{ row }">{{ money(row.adjustmentCents) }}</template></el-table-column>
          <el-table-column label="净额"><template #default="{ row }">{{ money(row.amountCents - row.adjustmentCents) }}</template></el-table-column>
        </el-table>
        <router-link :to="{ path: '/finance/rental-settlements/reconciliation', query: { keyword: selected.orderNo } }">查看结算总表</router-link>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoute } from 'vue-router'
import { listRentalParties, listRentalOrderAllocations, retryRentalOrderSplit, type RentalOrderAllocation } from '@/api/rental-settlements'

const sources = { self_operated: '自营', hosting: '托管', partner: '合作供车' }
const roles: Record<string, string> = { hosting_owner: '托管车主', user: '分享用户', distributor: '渠道', vehicle_source: '供车合作商', vehicle_source_floor: '供车合作商底价', store: '履约门店', operator: '经营方', platform: '平台' }
const route = useRoute()
const filters = ref({ orderNo: '', sourceType: '', partyId: String(route.query.partyId || ''), mode: '', status: '', vehicleId: String(route.query.vehicleId || '') })
const items = ref<RentalOrderAllocation[]>([])
const parties = ref<Array<{id: string; label: string}>>([])
const error = ref('')
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const selected = ref<RentalOrderAllocation>()
const retrying = ref(false)
async function retry(order: RentalOrderAllocation) {
  if (retrying.value) return
  const input = await ElMessageBox.prompt('请输入本次复核依据', '复核订单分账', { inputPattern: /^.{2,300}$/, inputErrorMessage: '请输入 2 至 300 字的复核依据' }).catch(() => null)
  if (!input) return
  retrying.value = true
  try {
    const result = await retryRentalOrderSplit(order.id, input.value)
    await load()
    selected.value = items.value.find(item => item.id === order.id)
    if (result.posted) ElMessage.success('分账已入账')
    else ElMessage.warning(result.reason || '分账依据仍待核对')
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '分账重试失败') }
  finally { retrying.value = false }
}
const money = (value?: number | null) => typeof value === 'number' ? (value / 100).toFixed(2) + ' 元' : '—'
const showStore = computed(() => items.value.some(item => item.allocations.some(row => row.partyRole === 'store')))
const acquisition = (item: RentalOrderAllocation) => item.allocations.find(row => ['user', 'distributor'].includes(row.partyRole))

function sumAllocation(item: RentalOrderAllocation, desiredRoles: string[]) {
  const rows = item.allocations.filter(row => desiredRoles.includes(row.partyRole))
  return rows.length ? rows.reduce((sum, row) => sum + row.amountCents - row.adjustmentCents, 0) : undefined
}
function describe(item: RentalOrderAllocation) {
  if (item.segments?.length) return `按实际履约分段（${item.segments.length} 段）`
  if (item.sourceType === 'partner' && item.unifiedBasis) return '按执行车辆租赁成本'
  if (item.sourceType === 'hosting') return item.hostingOwnerBasisPoints == null ? '托管' : '托管 · ' + item.hostingOwnerBasisPoints / 100 + '%'
  if (item.sourceType === 'self_operated') return '自营'
  const terms = item.terms
  if (!terms) return '待填写'
  return terms.mode === 'points' ? '平台 ' + terms.platformBasisPoints / 100 + '%' : money(terms.dailyCents) + '／天'
}
async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await listRentalOrderAllocations({ ...filters.value, page: page.value, pageSize: 20 })
    items.value = result.items
    total.value = result.total
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '订单分账加载失败' }
  finally { loading.value = false }
}
async function loadParties() {
  try {
    parties.value = (await listRentalParties('filter')).items
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '来源主体加载失败' }
}
function closeDetail(open: boolean) { if (!open) selected.value = undefined }
function search() { page.value = 1; void load() }
onMounted(() => { void load(); void loadParties() })
</script>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
.toolbar .el-input, .toolbar .el-select { width: 168px; }
a { color: #055e6b; }
.el-pagination, details { margin-top: 16px; }
</style>
