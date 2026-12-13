<template>
  <section class="rules-page">
    <RentalSettlementNotice />
    <h1>取还车服务</h1>
    <h2>取还与停车规则</h2>
    <p>规则批准后冻结，服务单按开单时保存的金额计费。两项费用均不进租金分润池。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button type="primary" @click="open">新建规则</el-button>
    <router-link v-if="rentalCommissionEnabled" to="/finance/rental-settlements/reconciliation">查看结算总表</router-link>
    <el-table :data="items" v-loading="busy">
      <el-table-column prop="name" label="规则名称" />
      <el-table-column prop="version" label="版本" />
      <el-table-column label="取还服务费（元）"><template #default="{ row }">{{ Number(row.config.handoverPairCents) / 100 }}</template></el-table-column>
      <el-table-column label="停车费（元／天）"><template #default="{ row }">{{ Number(row.config.parkingDayCents) / 100 }}</template></el-table-column>
      <el-table-column label="状态"><template #default="{ row }">{{ row.status === 'approved' ? '已批准并冻结' : '草稿' }}</template></el-table-column>
      <el-table-column label="操作"><template #default="{ row }"><el-button v-if="row.status === 'draft'" :disabled="busy" @click="approve(row.id)">批准本版本</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="30" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="visible" title="新建取还与停车规则" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="规则名称"><el-input v-model.trim="name" maxlength="120" /></el-form-item>
        <el-form-item label="取还服务费（元／每组取还）">
          <el-input-number v-model="handoverPairYuan" :min="0" :max="1000000" :precision="2" />
          <small>举例，非默认：口头举例 375 元，不是已生效默认，请自行填写。</small>
        </el-form-item>
        <el-form-item label="停车费（元／天）">
          <el-input-number v-model="parkingDayYuan" :min="0" :max="1000000" :precision="2" />
          <small>举例，非默认：口头举例每天 10 元，不是已生效默认，请自行填写。</small>
        </el-form-item>
        <p>停车按实际进出场计费。长停按日历日边界计算，跨日满 8 小时才多计一天。</p>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存并批准</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { rentalCommissionEnabled } from '@/config/business-features'
import RentalSettlementNotice from './RentalSettlementNotice.vue'
import { approveCooperationRule, createCooperationRule, listCooperationRules, type CooperationRule } from '../../api/cooperation'

const items = ref<CooperationRule[]>([])
const page = ref(1)
const total = ref(0)
const busy = ref(false)
const saving = ref(false)
const visible = ref(false)
const error = ref('')
const formError = ref('')
const name = ref('')
const handoverPairYuan = ref<number>()
const parkingDayYuan = ref<number>()
const approvalReason = '确认取还与停车计费规则'

async function load() {
  busy.value = true
  error.value = ''
  try {
    const result = await listCooperationRules('temporary', page.value)
    items.value = result.items
    total.value = result.total
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '规则加载失败'
  } finally {
    busy.value = false
  }
}

function open() {
  name.value = ''
  handoverPairYuan.value = undefined
  parkingDayYuan.value = undefined
  formError.value = ''
  visible.value = true
}

async function approve(id: string) {
  busy.value = true
  error.value = ''
  try {
    await approveCooperationRule(id, approvalReason)
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '批准失败'
  } finally {
    busy.value = false
  }
}

async function save() {
  if (saving.value) return
  if (!name.value || typeof handoverPairYuan.value !== 'number' || typeof parkingDayYuan.value !== 'number') {
    formError.value = '请填写名称、取还服务费和停车费'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const draft = await createCooperationRule(name.value, {
      businessType: 'temporary',
      handoverPairCents: Math.round(handoverPairYuan.value * 100),
      parkingDayCents: Math.round(parkingDayYuan.value * 100),
      longStayRule: 'calendar_boundary_eight_hours',
      revenueShare: [],
    })
    visible.value = false
    await approve(draft.id)
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '规则保存失败'
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.rules-page { padding: 24px; }
.rules-page a { margin-left: 16px; }
small { margin-left: 12px; color: #055e6b; }
.el-table, .el-pagination { margin-top: 20px; }
</style>
