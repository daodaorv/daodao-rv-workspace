<template>
  <main class="pricing-page">
    <header class="page-heading">
      <div>
        <h2>车辆价格策略</h2>
        <p>按门店城市、取车日期和车辆计算日租挂牌价。节假日数据仅供参考，调整系数须人工保存。</p>
      </div>
      <el-button type="primary" plain @click="$router.push('/brand-models')">维护品牌型号基础价 B</el-button>
    </header>

    <section class="publication-panel">
      <div>
        <h3>价格覆盖检查</h3>
        <p>启用的策略保存后即参与日租报价；缺少必要规则的日期无法报价或下单。可在此预览未来 18 个月的缺口。</p>
        <p v-if="publicationCoverage">覆盖 {{ publicationCoverage.totalVehicles }} 辆车、{{ publicationCoverage.totalDays }} 个车日；缺口 {{ publicationCoverage.missingCount }} 项</p>
      </div>
      <div class="publication-actions"><el-button type="primary" plain :loading="publicationChecking" @click="checkPublicationCoverage">检查未来 18 个月覆盖</el-button></div>
      <el-alert v-if="publicationCoverage && !publicationCoverage.covered" type="warning" :closable="false" :title="`仍有 ${publicationCoverage.missingCount} 项缺口；对应日期无法报价或下单`" />
      <el-table v-if="publicationCoverage?.missing?.length" :data="publicationCoverage.missing" max-height="240" class="publication-gaps"><el-table-column prop="vehicleCode" label="车辆编号／车牌" min-width="150" /><el-table-column prop="vehicleName" label="车辆名称" min-width="190" /><el-table-column prop="date" label="日期" width="130" /><el-table-column prop="reason" label="缺口原因" min-width="220" /></el-table>
    </section>

    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="page-error" />
    <el-tabs v-model="activeTab" type="border-card" @tab-change="onTabChange">
      <el-tab-pane label="季节与节假日 · T" name="time_factor">
        <div class="section-heading">
          <div><h3>全国季节与节假日系数</h3><p>聚美日期不自动改变价格；为每段日期手工设定 T，保存后才参与报价。</p></div>
          <el-button type="primary" @click="startCreate('time_factor')">新增 T 时段</el-button>
        </div>
        <div class="holiday-toolbar">
          <el-select v-model="holidayYear" class="year-select" @change="loadHolidays" aria-label="节假日年份">
            <el-option v-for="year in yearOptions" :key="year" :label="`${year} 年`" :value="year" />
          </el-select>
          <el-button type="primary" plain :loading="holidayLoading" @click="loadHolidays">查看节假日</el-button>
          <el-button type="primary" plain :loading="holidaySyncing" @click="syncHolidays">从聚美手动同步</el-button>
          <span class="holiday-status">{{ holidayStatus }}</span>
        </div>
        <el-table :data="holidayRanges" max-height="300" empty-text="该年份尚无已同步的节假日与补班数据">
          <el-table-column label="日期范围" min-width="220"><template #default="{ row }">{{ row.startDate === row.endDate ? row.startDate : `${row.startDate} 至 ${row.endDate}` }}</template></el-table-column>
          <el-table-column label="类型" width="100"><template #default="{ row }">{{ row.kind === 'makeup_workday' ? '补班' : '放假' }}</template></el-table-column>
          <el-table-column label="节假日"><template #default="{ row }">{{ row.holidayName || '节假日' }}</template></el-table-column>
          <el-table-column label="操作" width="150"><template #default="{ row }"><el-button v-if="row.kind === 'holiday'" link type="primary" :disabled="saving" @click="addHolidayToTimeFactor(row)">添加到 T 系数</el-button></template></el-table-column>
        </el-table>
        <div class="section-heading marker-heading">
          <div><h3>人工日期标记</h3><p>仅为运营参考，不参与公式或自动设置 T。</p></div>
          <el-button @click="startMarker()">添加特定日期</el-button>
        </div>
        <el-table :data="markers" max-height="220" empty-text="暂无人工日期标记">
          <el-table-column label="日期范围" min-width="220"><template #default="{ row }">{{ row.startDate === row.endDate ? row.startDate : `${row.startDate} 至 ${row.endDate}` }}</template></el-table-column>
          <el-table-column prop="name" label="名称" width="150" />
          <el-table-column prop="note" label="说明" />
          <el-table-column label="操作" width="150"><template #default="{ row }"><el-button link @click="startMarker(row)">编辑</el-button><el-button link type="danger" @click="removeMarker(row)">删除</el-button></template></el-table-column>
        </el-table>
        <div class="section-heading rule-heading"><h3>已保存的 T 时段</h3></div>
        <RuleTable :items="rules" :loading="loading" :cities="cities" :stores="stores" :profiles="profiles" :vehicles="vehicles" :target-labels="targetLabels" @edit="startEdit" @remove="removeRule" @remove-target="removeRuleTarget" />
      </el-tab-pane>

      <el-tab-pane label="城市系数 · C" name="city_factor">
        <div class="section-heading"><div><h3>城市系数</h3><p>普通分支使用门店所在城市的固定系数；特殊替换分支不读取 C。</p></div><el-button type="primary" @click="startCreate('city_factor')">新增城市系数</el-button></div>
        <RuleTable :items="rules" :loading="loading" :cities="cities" :stores="stores" :profiles="profiles" :vehicles="vehicles" :target-labels="targetLabels" @edit="startEdit" @remove="removeRule" @remove-target="removeRuleTarget" />
      </el-tab-pane>
      <el-tab-pane label="城市车型调整 · A" name="city_add">
        <div class="section-heading"><div><h3>城市车型调整</h3><p>按城市、品牌型号和日期段配置整百元加减项。</p></div><el-button type="primary" @click="startCreate('city_add')">新增 A 规则</el-button></div>
        <RuleTable :items="rules" :loading="loading" :cities="cities" :stores="stores" :profiles="profiles" :vehicles="vehicles" :target-labels="targetLabels" @edit="startEdit" @remove="removeRule" @remove-target="removeRuleTarget" />
      </el-tab-pane>
      <el-tab-pane label="车辆差额 · V" name="vehicle_add">
        <div class="section-heading"><div><h3>车辆级别差额</h3><p>按具体车辆和日期段配置 0、100 或 200 元；这不是第二个基础价。</p></div><el-button type="primary" @click="startCreate('vehicle_add')">新增 V 规则</el-button></div>
        <RuleTable :items="rules" :loading="loading" :cities="cities" :stores="stores" :profiles="profiles" :vehicles="vehicles" :target-labels="targetLabels" @edit="startEdit" @remove="removeRule" @remove-target="removeRuleTarget" />
      </el-tab-pane>
      <el-tab-pane label="特殊替换价 · R" name="replacement">
        <div class="section-heading"><div><h3>特殊替换分支</h3><p>匹配后仅按 R + V 算价，不再叠加 B、C、T、A。</p></div><el-button type="primary" @click="startCreate('replacement')">新增 R 规则</el-button></div>
        <RuleTable :items="rules" :loading="loading" :cities="cities" :stores="stores" :profiles="profiles" :vehicles="vehicles" :target-labels="targetLabels" @edit="startEdit" @remove="removeRule" @remove-target="removeRuleTarget" />
      </el-tab-pane>
      <el-tab-pane label="报价与覆盖预览" name="preview">
        <h3>逐日报价预览</h3><p class="muted">缺少必要规则的日期不会外推价格；正式提交订单时使用同一后端计算。</p>
        <el-form class="preview-form" label-position="top">
          <el-form-item label="车辆"><el-select v-model="previewInput.vehicleId" filterable remote :remote-method="searchVehicles" placeholder="输入车辆名称搜索"><el-option v-for="vehicle in vehicles" :key="vehicle.id" :label="vehicle.name" :value="vehicle.id" /></el-select></el-form-item>
          <el-form-item label="起始日期"><el-date-picker v-model="previewInput.startDate" value-format="YYYY-MM-DD" type="date" /></el-form-item>
          <el-form-item label="结束日期"><el-date-picker v-model="previewInput.endDate" value-format="YYYY-MM-DD" type="date" /></el-form-item>
          <el-button type="primary" :loading="previewLoading" @click="loadPreview">检查覆盖并计算</el-button>
        </el-form>
        <el-alert v-if="coverage && !coverage.covered" type="warning" :closable="false" :title="`缺少 ${coverage.missingDates?.length || 0} 天价格规则，不能报价或下单`" />
        <p v-if="coverage?.missingDates?.length" class="missing-dates">缺价日期：{{ coverage.missingDates.join('、') }}</p>
        <el-statistic v-if="preview" title="租期车辆租金" :value="preview.rentalFeeCents / 100" prefix="¥" />
        <el-table v-if="preview" :data="preview.days" row-key="date" class="preview-table">
          <el-table-column prop="date" label="日期" width="130" />
          <el-table-column label="分支" width="105"><template #default="{ row }">{{ row.branch === 'replacement' ? '特殊替换' : '普通公式' }}</template></el-table-column>
          <el-table-column label="B / R" align="right"><template #default="{ row }">¥{{ ((row.branch === 'replacement' ? row.replacementCents : row.basePriceCents) || 0) / 100 }}</template></el-table-column>
          <el-table-column label="C × T"><template #default="{ row }">{{ row.branch === 'replacement' ? '不参与' : `${(row.cityFactorBasisPoints || 0) / 10000} × ${(row.timeFactorBasisPoints || 0) / 10000}` }}</template></el-table-column>
          <el-table-column label="A" align="right"><template #default="{ row }">{{ row.branch === 'replacement' ? '不参与' : `¥${(row.cityAdjustmentCents || 0) / 100}` }}</template></el-table-column>
          <el-table-column label="V" align="right"><template #default="{ row }">¥{{ row.vehicleAdjustmentCents / 100 }}</template></el-table-column>
          <el-table-column label="挂牌价" align="right"><template #default="{ row }"><strong>¥{{ row.finalDailyPriceCents / 100 }}</strong></template></el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
    <el-pagination v-if="activeTab !== 'preview' && ruleTotal > 50" class="rule-pagination" background layout="prev, pager, next, total" :total="ruleTotal" :page-size="50" :current-page="rulePage" @current-change="changeRulePage" />

    <el-dialog v-model="ruleDialog" :title="editingRule ? '编辑价格策略' : '新增价格策略'" width="760px" destroy-on-close>
      <el-form label-position="top" class="rule-form">
        <el-form-item label="规则名称"><el-input v-model="form.name" maxlength="100" /></el-form-item>
        <el-form-item v-if="form.kind === 'city_factor'" label="城市（可多选）"><el-select v-model="form.cityIds" multiple filterable collapse-tags collapse-tags-tooltip placeholder="选择门店城市"><el-option v-for="city in cities" :key="city.id" :label="city.name" :value="city.id" /></el-select></el-form-item>
        <div v-if="form.kind === 'city_add' || form.kind === 'replacement'" class="pair-builder">
          <p class="muted">先选择城市／门店和品牌型号，再点“加入明确组合”。每个组合会在下方列出，保存时不会隐式扩大范围。</p>
          <div class="two-columns">
            <el-form-item v-if="form.kind === 'city_add'" label="待加入城市"><el-select v-model="form.draftCityIds" multiple filterable collapse-tags collapse-tags-tooltip placeholder="选择城市"><el-option v-for="city in cities" :key="city.id" :label="city.name" :value="city.id" /></el-select></el-form-item>
            <el-form-item v-else label="待加入门店"><el-select v-model="form.draftStoreIds" multiple filterable collapse-tags collapse-tags-tooltip placeholder="选择门店"><el-option v-for="store in stores" :key="store.id" :label="`${store.name} · ${store.cityName}`" :value="store.id" /></el-select></el-form-item>
            <el-form-item label="待加入品牌型号"><el-select v-model="form.draftProfileIds" multiple filterable remote :remote-method="searchProfiles" collapse-tags collapse-tags-tooltip placeholder="输入品牌或型号搜索"><el-option v-for="profile in profiles" :key="profile.id" :label="`${profile.brand} ${profile.model}`" :value="profile.id" /></el-select></el-form-item>
          </div>
          <el-button @click="addExplicitPairs">加入明确组合{{ pairCandidateCount ? `（${pairCandidateCount} 个）` : '' }}</el-button>
          <p class="pair-count">已明确选择 {{ form.pairTargets.length }} 个组合</p>
          <el-table :data="form.pairTargets" :row-key="targetKey" max-height="230" empty-text="尚未加入组合" class="pair-table"><el-table-column label="适用组合"><template #default="{ row }">{{ targetLabel(row) }}</template></el-table-column><el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="danger" @click="removeExplicitPair(row)">移除</el-button></template></el-table-column></el-table>
        </div>
        <el-form-item v-if="form.kind === 'vehicle_add'" label="车辆（可多选）"><el-select v-model="form.vehicleIds" multiple filterable remote :remote-method="searchVehicles" collapse-tags collapse-tags-tooltip placeholder="输入车辆名称搜索"><el-option v-for="vehicle in vehicles" :key="vehicle.id" :label="vehicle.name" :value="vehicle.id" /></el-select></el-form-item>
        <p v-if="form.kind !== 'time_factor'" class="scope-summary">适用对象 {{ currentTargets.length }} 个<span v-if="editingRule">；本次新增 {{ targetChanges.added }} 个，移除 {{ targetChanges.removed }} 个</span>。启用的策略保存后立即参与报价。</p>
        <div v-if="form.kind !== 'city_factor'" class="two-columns"><el-form-item label="开始日期"><el-date-picker v-model="form.startDate" value-format="YYYY-MM-DD" type="date" /></el-form-item><el-form-item label="结束日期"><el-date-picker v-model="form.endDate" value-format="YYYY-MM-DD" type="date" /></el-form-item></div>
        <el-form-item v-if="form.kind === 'city_factor' || form.kind === 'time_factor'" :label="form.kind === 'city_factor' ? '城市系数 C' : '时段系数 T'"><el-input-number v-model="form.factor" :min="0.01" :max="5" :step="0.05" :precision="2" /></el-form-item>
        <el-form-item v-if="form.kind === 'city_add'" label="调整金额 A（元，整百，可为负）"><el-input-number v-model="form.amountYuan" :min="-700" :max="200" :step="100" :precision="0" /></el-form-item>
        <el-form-item v-if="form.kind === 'vehicle_add'" label="车辆差额 V（元）"><el-select v-model="form.amountYuan"><el-option v-for="value in [0, 100, 200]" :key="value" :label="`${value} 元`" :value="value" /></el-select></el-form-item>
        <el-form-item v-if="form.kind === 'replacement'" label="一口价 R（元，以 99 结尾）"><el-input-number v-model="form.amountYuan" :min="99" :precision="0" /></el-form-item>
        <el-form-item label="生效状态"><el-switch v-model="form.active" active-text="启用" inactive-text="停用" /></el-form-item>
        <el-form-item label="调整说明"><el-input v-model="form.reason" type="textarea" :rows="2" maxlength="500" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="ruleDialog = false">取消</el-button><el-button type="primary" :loading="saving" @click="submitRule">保存</el-button></template>
    </el-dialog>

    <el-dialog v-model="markerDialog" :title="editingMarker ? '编辑特定日期' : '添加特定日期'" width="500px">
      <el-form label-position="top"><el-form-item label="日期范围（单日请选择相同起止日期）"><el-date-picker v-model="markerDateRange" value-format="YYYY-MM-DD" type="daterange" start-placeholder="开始日期" end-placeholder="结束日期" /></el-form-item><el-form-item label="名称"><el-input v-model="markerForm.name" maxlength="100" /></el-form-item><el-form-item label="说明"><el-input v-model="markerForm.note" type="textarea" maxlength="500" /></el-form-item></el-form>
      <template #footer><el-button @click="markerDialog = false">取消</el-button><el-button type="primary" :loading="saving" @click="submitMarker">保存</el-button></template>
    </el-dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { request } from '@/api/http'
import { fetchCities, fetchStores } from '@/api/store'
import { fetchAdminVehicles } from '@/api/vehicles'
import { fetchHolidayCalendar, type HolidayDay } from '@/api/holidays'
import {
  deletePriceMarker, deleteVehiclePriceRule, fetchPriceCoverage, fetchPriceMarkers, fetchPricePreview,
  fetchVehiclePriceRules, savePriceMarker, saveVehiclePriceRuleBatch, fetchOverallPriceCoverage,
  saveVehiclePriceRule, type PriceCoverage, type PriceMarker, type PricePreview, type PriceRuleKind, type PriceRuleTarget, type PriceRuleTargetLabels, type VehiclePriceRule, type VehiclePriceRuleInput, type PriceOverallCoverage
} from '@/api/vehicle-pricing'
import RuleTable from '../components/VehiclePriceRuleTable.vue'
import { groupHolidayDays, splitOverlappingTimeFactors, type HolidayRange } from '../vehicle-pricing-holidays'

const activeTab = ref<PriceRuleKind | 'preview'>('time_factor')
const error = ref('')
const loading = ref(false)
const saving = ref(false)
const rules = ref<VehiclePriceRule[]>([])
const rulePage = ref(1)
const ruleTotal = ref(0)
const cities = ref<Array<{ id: string; name: string }>>([])
const stores = ref<Array<{ id: string; name: string; cityName: string }>>([])
const profiles = ref<Array<{ id: string; brand: string; model: string }>>([])
const vehicles = ref<Array<{ id: string; name: string }>>([])
const targetLabels = ref<PriceRuleTargetLabels>({ city: {}, store: {}, brandModelProfile: {}, vehicle: {} })
const ruleDialog = ref(false)
const editingRule = ref<VehiclePriceRule | null>(null)
const yearNow = new Date().getFullYear()
const holidayYear = ref(yearNow)
const yearOptions = [yearNow, yearNow + 1, yearNow + 2]
const holidayDays = ref<HolidayDay[]>([])
const holidayStatus = ref('')
const holidayLoading = ref(false)
const holidaySyncing = ref(false)
const holidayRanges = computed(() => groupHolidayDays(holidayDays.value))
const markers = ref<PriceMarker[]>([])
const markerDialog = ref(false)
const editingMarker = ref<PriceMarker>()
const markerDateRange = ref<[string, string] | null>(null)
const markerForm = reactive({ name: '', note: '' })
const previewInput = reactive({ vehicleId: '', startDate: '', endDate: '' })
const coverage = ref<PriceCoverage | null>(null)
const preview = ref<PricePreview | null>(null)
const previewLoading = ref(false)
const publicationCoverage = ref<PriceOverallCoverage | null>(null)
const publicationChecking = ref(false)

async function checkPublicationCoverage() {
  publicationChecking.value = true
  publicationCoverage.value = null
  try { publicationCoverage.value = await fetchOverallPriceCoverage() }
  catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '检查价格覆盖失败') }
  finally { publicationChecking.value = false }
}

type PairTarget = { cityId: string; brandModelProfileId: string } | { storeId: string; brandModelProfileId: string }
type RuleForm = { kind: PriceRuleKind; name: string; startDate: string; endDate: string; cityIds: string[]; vehicleIds: string[]; draftCityIds: string[]; draftStoreIds: string[]; draftProfileIds: string[]; pairTargets: PairTarget[]; factor: number; amountYuan: number; active: boolean; reason: string }
const form = reactive<RuleForm>({ kind: 'time_factor', name: '', startDate: '', endDate: '', cityIds: [], vehicleIds: [], draftCityIds: [], draftStoreIds: [], draftProfileIds: [], pairTargets: [], factor: 1, amountYuan: 0, active: true, reason: '' })

async function loadRuleList() {
  if (activeTab.value === 'preview') return
  loading.value = true
  error.value = ''
  try {
    const result = await fetchVehiclePriceRules(activeTab.value, rulePage.value)
    rules.value = result.items
    targetLabels.value = result.targetLabels || { city: {}, store: {}, brandModelProfile: {}, vehicle: {} }
    ruleTotal.value = result.pagination.total
  }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '加载价格规则失败' }
  finally { loading.value = false }
}

async function loadOptions() {
  try {
    const [cityItems, storeItems, profileItems, vehicleItems] = await Promise.all([
      fetchCities(),
      fetchStores(),
      request<{ items: Array<{ id: string; brand: string; model: string }> }>('/admin/v1/brand-models?page=1&pageSize=50'),
      fetchAdminVehicles({ page: 1, pageSize: 50, businessForm: 'rental' })
    ])
    cities.value = cityItems
    stores.value = storeItems.map(({ id, name, cityName }) => ({ id, name, cityName }))
    profiles.value = profileItems.items
    vehicles.value = vehicleItems.vehicles.map(({ id, name }) => ({ id, name }))
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '加载城市和车辆选项失败' }
}

async function searchProfiles(keyword: string) {
  const query = new URLSearchParams({ page: '1', pageSize: '50', keyword: keyword.trim() })
  try {
    const found = (await request<{ items: Array<{ id: string; brand: string; model: string }> }>(`/admin/v1/brand-models?${query}`)).items
    profiles.value = [...new Map([...profiles.value.filter(item => form.draftProfileIds.includes(item.id) || form.pairTargets.some(target => target.brandModelProfileId === item.id)), ...found].map(item => [item.id, item])).values()]
  }
  catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '搜索品牌型号失败') }
}

async function searchVehicles(keyword: string) {
  try {
    const found = (await fetchAdminVehicles({ page: 1, pageSize: 50, businessForm: 'rental', keyword: keyword.trim() })).vehicles.map(({ id, name }) => ({ id, name }))
    vehicles.value = [...new Map([...vehicles.value.filter(item => form.vehicleIds.includes(item.id) || item.id === previewInput.vehicleId), ...found].map(item => [item.id, item])).values()]
  }
  catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '搜索车辆失败') }
}

async function loadHolidays() {
  holidayLoading.value = true
  holidayStatus.value = ''
  try {
    const year = holidayYear.value
    const calendar = await fetchHolidayCalendar(`${year}-01-01`, `${year}-12-31`)
    holidayDays.value = calendar.days
    const status = calendar.yearStatuses.find((item) => item.year === year)
    holidayStatus.value = status?.status === 'ready' && status.fetchedAt ? `最近同步：${status.fetchedAt.slice(0, 10)}` : ''
  } catch (cause) {
    holidayDays.value = []
    error.value = cause instanceof Error ? cause.message : '加载节假日失败'
  } finally { holidayLoading.value = false }
}

async function syncHolidays() {
  holidaySyncing.value = true
  try {
    await request(`/admin/v1/holidays/sync?year=${holidayYear.value}`, { method: 'POST' })
    await loadHolidays()
    ElMessage.success('节假日已同步；价格系数未自动修改')
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '同步失败') }
  finally { holidaySyncing.value = false }
}

async function loadMarkers() {
  try { markers.value = (await fetchPriceMarkers()).items }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '加载日期标记失败' }
}

function onTabChange() {
  error.value = ''
  rulePage.value = 1
  if (activeTab.value !== 'preview') void loadRuleList()
  if (activeTab.value === 'time_factor') { void loadHolidays(); void loadMarkers() }
}

function changeRulePage(page: number) { rulePage.value = page; void loadRuleList() }

function startCreate(kind: PriceRuleKind) {
  editingRule.value = null
  Object.assign(form, { kind, name: '', startDate: '', endDate: '', cityIds: [], vehicleIds: [], draftCityIds: [], draftStoreIds: [], draftProfileIds: [], pairTargets: [], factor: 1, amountYuan: 0, active: true, reason: '' })
  ruleDialog.value = true
}

async function addHolidayToTimeFactor(range: HolidayRange) {
  saving.value = true
  try {
    const rules = await fetchAllTimeRules()
    if (rules.some(rule => rule.active && rule.startDate === range.startDate && rule.endDate === range.endDate)) {
      ElMessage.info('该假期日期已有 T 规则，请在下方编辑系数')
      return
    }
    const split = splitOverlappingTimeFactors(rules, range.startDate, range.endDate)
    if (split.delete.length) {
      try { await ElMessageBox.confirm(`该假期与 ${split.delete.length} 条已有 T 规则相交。将拆分原时段，假期先使用 1.00 系数；启用后立即影响对应日期报价。是否添加？`, '添加假期 T 系数', { type: 'warning' }) }
      catch { return }
    }
    await saveVehiclePriceRuleBatch({
      create: [...split.create, {
        kind: 'time_factor', name: `${range.holidayName}时段`, startDate: range.startDate, endDate: range.endDate,
        targets: [],
        factorBasisPoints: 10000, amountCents: null, active: true, reason: `${range.holidayName}手工调价参考`
      }], update: [], delete: split.delete
    })
    ElMessage.success('假期 T 规则已保存（系数 1.00）；启用后立即参与报价')
    publicationCoverage.value = null
    await loadRuleList()
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '添加假期 T 规则失败') }
  finally { saving.value = false }
}

function targetKey(target: PriceRuleTarget) {
  return ['cityId', 'storeId', 'brandModelProfileId', 'vehicleId'].map(key => key in target ? String(target[key as keyof PriceRuleTarget]) : '').join('|')
}

const pairCandidateCount = computed(() =>
  (form.kind === 'city_add' ? form.draftCityIds.length : form.draftStoreIds.length) * form.draftProfileIds.length)
const currentTargets = computed<PriceRuleTarget[]>(() => {
  if (form.kind === 'time_factor') return []
  if (form.kind === 'city_factor') return form.cityIds.map(cityId => ({ cityId }))
  if (form.kind === 'vehicle_add') return form.vehicleIds.map(vehicleId => ({ vehicleId }))
  return [...form.pairTargets]
})
const targetChanges = computed(() => {
  const before = new Set((editingRule.value?.targets || []).map(targetKey))
  const after = new Set(currentTargets.value.map(targetKey))
  return { added: [...after].filter(key => !before.has(key)).length, removed: [...before].filter(key => !after.has(key)).length }
})

function targetLabel(target: PriceRuleTarget) {
  if ('vehicleId' in target) return `车辆：${targetLabels.value.vehicle[target.vehicleId] || vehicles.value.find(item => item.id === target.vehicleId)?.name || target.vehicleId}`
  const profile = 'brandModelProfileId' in target ? profiles.value.find(item => item.id === target.brandModelProfileId) : null
  const modelName = 'brandModelProfileId' in target ? targetLabels.value.brandModelProfile[target.brandModelProfileId] || (profile ? `${profile.brand} ${profile.model}` : target.brandModelProfileId) : ''
  if ('storeId' in target) return `门店：${targetLabels.value.store[target.storeId] || stores.value.find(item => item.id === target.storeId)?.name || target.storeId} · 型号：${modelName}`
  return `城市：${targetLabels.value.city[target.cityId] || cities.value.find(item => item.id === target.cityId)?.name || target.cityId}${modelName ? ` · 型号：${modelName}` : ''}`
}

function addExplicitPairs() {
  if (!pairCandidateCount.value) { ElMessage.warning('请先选择城市／门店和品牌型号'); return }
  if (pairCandidateCount.value > 500) { ElMessage.warning('一次最多加入 500 个组合，请缩小选择范围'); return }
  const additions: PairTarget[] = form.kind === 'city_add'
    ? form.draftCityIds.flatMap(cityId => form.draftProfileIds.map(brandModelProfileId => ({ cityId, brandModelProfileId })))
    : form.draftStoreIds.flatMap(storeId => form.draftProfileIds.map(brandModelProfileId => ({ storeId, brandModelProfileId })))
  const combined = new Map([...form.pairTargets, ...additions].map(target => [targetKey(target), target]))
  form.pairTargets = [...combined.values()]
  form.draftCityIds = []; form.draftStoreIds = []; form.draftProfileIds = []
}

function removeExplicitPair(target: PairTarget) { form.pairTargets = form.pairTargets.filter(item => targetKey(item) !== targetKey(target)) }

function startEdit(rule: VehiclePriceRule) {
  editingRule.value = rule
  Object.assign(form, {
    kind: rule.kind, name: rule.name, startDate: rule.startDate || '', endDate: rule.endDate || '',
    cityIds: rule.kind === 'city_factor' ? rule.targets.filter((item): item is { cityId: string } => 'cityId' in item).map(item => item.cityId) : [],
    vehicleIds: rule.kind === 'vehicle_add' ? rule.targets.filter((item): item is { vehicleId: string } => 'vehicleId' in item).map(item => item.vehicleId) : [],
    pairTargets: rule.kind === 'city_add' || rule.kind === 'replacement' ? rule.targets.filter((item): item is PairTarget => 'brandModelProfileId' in item) : [],
    draftCityIds: [], draftStoreIds: [], draftProfileIds: [],
    factor: (rule.factorBasisPoints || 10000) / 10000, amountYuan: (rule.amountCents || 0) / 100,
    active: rule.active, reason: rule.reason
  })
  ruleDialog.value = true
}

function validateRule() {
  if (!form.name.trim() || !form.reason.trim()) return '请填写策略名称和调整说明'
  if (form.kind !== 'city_factor' && (!form.startDate || !form.endDate || form.endDate < form.startDate)) return '请填写有效的日期范围'
  if (form.kind !== 'time_factor' && !currentTargets.value.length) return '请至少选择一个适用对象'
  if (form.kind === 'city_add' && (form.amountYuan < -700 || form.amountYuan > 200 || form.amountYuan % 100 !== 0)) return 'A 必须为 -700 至 200 元的整百数'
  if (['city_factor', 'time_factor'].includes(form.kind) && (!Number.isFinite(form.factor) || form.factor < 0.01 || form.factor > 5)) return '系数须在 0.01 至 5.00 之间'
  if (form.kind === 'replacement' && (!Number.isInteger(form.amountYuan) || form.amountYuan < 99 || form.amountYuan % 100 !== 99)) return '特殊替换价 R 必须是以 99 结尾的整数元'
  return ''
}

function buildRule(): VehiclePriceRuleInput {
  const kind = form.kind
  const coefficient = kind === 'city_factor' || kind === 'time_factor'
  const amount = kind === 'city_add' || kind === 'vehicle_add' || kind === 'replacement'
  return {
    kind, name: form.name.trim(), startDate: kind === 'city_factor' ? null : form.startDate,
    endDate: kind === 'city_factor' ? null : form.endDate, targets: currentTargets.value,
    factorBasisPoints: coefficient ? Math.round(form.factor * 10000) : null,
    amountCents: amount ? Math.round(form.amountYuan * 100) : null,
    active: form.active, reason: form.reason.trim()
  }
}

async function fetchAllTimeRules() {
  const result: VehiclePriceRule[] = []
  for (let page = 1; ; page++) {
    const batch = await fetchVehiclePriceRules('time_factor', page)
    result.push(...batch.items)
    if (result.length >= batch.pagination.total) return result
  }
}

async function submitRule() {
  const invalid = validateRule()
  if (invalid) { ElMessage.warning(invalid); return }
  saving.value = true
  try {
    const input = buildRule()
    if (editingRule.value && targetChanges.value.added + targetChanges.value.removed > 0) {
      try { await ElMessageBox.confirm(`本次将新增 ${targetChanges.value.added} 个适用对象，移除 ${targetChanges.value.removed} 个。确认保存这条策略？`, '确认适用范围', { type: 'warning' }) }
      catch { return }
    }
    if (form.kind === 'time_factor' && !editingRule.value && form.active) {
      const oldRules = await fetchAllTimeRules()
      const split = splitOverlappingTimeFactors(oldRules, form.startDate, form.endDate)
      if (split.delete.length) {
        try { await ElMessageBox.confirm(`新时段与 ${split.delete.length} 条已有 T 策略相交。保存时将拆分原时段并保留剩余日期；启用后立即影响报价。是否继续？`, '调整 T 时段', { type: 'warning' }) }
        catch { return }
        await saveVehiclePriceRuleBatch({ create: [...split.create, input], update: [], delete: split.delete })
      } else {
        await saveVehiclePriceRule(input)
      }
    } else {
      await saveVehiclePriceRule(input, editingRule.value || undefined)
    }
    ruleDialog.value = false
    ElMessage.success(input.active ? '价格策略已保存并生效' : '价格策略已保存为停用状态')
    await loadRuleList()
    publicationCoverage.value = null
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '保存失败') }
  finally { saving.value = false }
}

async function removeRule(rule: VehiclePriceRule) {
  try { await ElMessageBox.confirm(`确认删除规则「${rule.name}」？`, '删除价格规则', { type: 'warning' }) }
  catch { return }
  try { await deleteVehiclePriceRule(rule.id); ElMessage.success('规则已删除，报价已更新'); await loadRuleList(); publicationCoverage.value = null }
  catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '删除失败') }
}

async function removeRuleTarget(rule: VehiclePriceRule, target: PriceRuleTarget) {
  if (rule.targets.length <= 1) return
  try { await ElMessageBox.confirm(`确认从「${rule.name}」移除「${targetLabel(target)}」？其他对象仍保留在这条策略中。`, '移除适用对象', { type: 'warning' }) }
  catch { return }
  try {
    const targets = rule.targets.filter(item => targetKey(item) !== targetKey(target))
    await saveVehiclePriceRule({ name: rule.name, kind: rule.kind, startDate: rule.startDate, endDate: rule.endDate,
      factorBasisPoints: rule.factorBasisPoints, amountCents: rule.amountCents, active: rule.active, reason: rule.reason, targets }, rule)
    publicationCoverage.value = null
    await loadRuleList()
    ElMessage.success('适用对象已移除，报价已更新')
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '移除适用对象失败') }
}

function startMarker(marker?: PriceMarker) {
  editingMarker.value = marker
  markerDateRange.value = marker ? [marker.startDate, marker.endDate] : null
  Object.assign(markerForm, { name: marker?.name || '', note: marker?.note || '' })
  markerDialog.value = true
}

async function submitMarker() {
  if (!markerDateRange.value?.[0] || !markerDateRange.value?.[1] || !markerForm.name.trim()) { ElMessage.warning('请填写日期范围和名称'); return }
  saving.value = true
  try {
    await savePriceMarker({ startDate: markerDateRange.value[0], endDate: markerDateRange.value[1], name: markerForm.name.trim(), note: markerForm.note.trim() }, editingMarker.value)
    markerDialog.value = false
    await loadMarkers()
    ElMessage.success('日期标记已保存；价格系数未自动修改')
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '保存失败') }
  finally { saving.value = false }
}

async function removeMarker(marker: PriceMarker) {
  try { await ElMessageBox.confirm(`确认删除日期标记「${marker.name}」？`, '删除日期标记', { type: 'warning' }) }
  catch { return }
  try { await deletePriceMarker(marker.id); await loadMarkers() }
  catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '删除失败') }
}

async function loadPreview() {
  if (!previewInput.vehicleId || !previewInput.startDate || !previewInput.endDate || previewInput.endDate < previewInput.startDate) { ElMessage.warning('请选择车辆和有效日期范围'); return }
  coverage.value = null
  preview.value = null
  previewLoading.value = true
  try {
    coverage.value = await fetchPriceCoverage(previewInput)
    if (coverage.value.covered) preview.value = await fetchPricePreview(previewInput)
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : '报价预览失败') }
  finally { previewLoading.value = false }
}

onMounted(() => { void loadOptions(); void loadRuleList(); void loadHolidays(); void loadMarkers() })
</script>

<style scoped>
.pricing-page{padding:24px;max-width:1500px;margin:0 auto}.page-heading,.section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.page-heading{margin-bottom:20px}.page-heading h2,.section-heading h3{margin:0 0 7px}.page-heading p,.section-heading p,.muted{margin:0;color:var(--dd-text-secondary)}.page-error{margin-bottom:16px}.section-heading{margin:8px 0 16px}.holiday-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:18px 0}.year-select{width:145px}.holiday-status{color:var(--dd-text-secondary);font-size:13px}.marker-heading,.rule-heading{margin-top:26px}.rule-pagination{justify-content:flex-end;margin-top:14px}.preview-form,.two-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}.preview-form{grid-template-columns:repeat(4,minmax(0,1fr));align-items:end;margin:20px 0}.preview-form .el-button{margin-bottom:18px}.rule-form .el-select,.preview-form .el-select,.rule-form .el-date-editor,.preview-form .el-date-editor{width:100%}.missing-dates{color:var(--dd-warning);line-height:1.7;overflow-wrap:anywhere}.preview-table{margin-top:16px}@media(max-width:900px){.preview-form{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.pricing-page{padding:12px}.page-heading,.section-heading{flex-direction:column}.preview-form,.two-columns{grid-template-columns:1fr}}
.publication-panel{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px;margin-bottom:20px;border:1px solid var(--dd-line);border-radius:var(--dd-radius);background:var(--dd-surface)}.publication-panel h3{margin:0 0 8px}.publication-panel p{margin:4px 0;color:var(--dd-text-secondary)}.publication-actions{display:flex;gap:10px;flex-wrap:wrap}.publication-panel .el-alert,.publication-gaps{width:100%}@media(max-width:600px){.publication-actions{width:100%}}
.batch-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:14px;color:var(--dd-text-secondary);font-size:13px}.rule-form .muted{margin:0 0 16px;line-height:1.5}

.page-heading h2 { font-size: var(--dd-pc-title); }

.publication-panel h3,
.section-heading h3 { font-size: var(--dd-pc-section); }

.holiday-toolbar .el-button { margin-left: 0; }

.pricing-page :deep(.el-tabs--border-card) {
  --el-border-color: var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}
.pricing-page :deep(.el-tabs--border-card > .el-tabs__header) { background: var(--dd-line-soft); }
.pricing-page :deep(.el-tabs__item.is-active),
.pricing-page :deep(.el-tabs__item:hover) { color: var(--dd-nav); }
.pricing-page :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
}
.pricing-page :deep(.el-table th) { font-size: var(--dd-pc-support); }
</style>
