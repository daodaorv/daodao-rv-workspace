<template>
  <section>
    <h2>费用是否进池</h2>
    <p>可分润基数等于订单收费合计减去标记为不进池的费用。取还服务费和停车费单列到结算总表。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="rows">
      <el-table-column prop="name" label="费用科目" min-width="140" />
      <el-table-column label="默认是否进池" width="140"><template #default="{ row }">{{ row.excludeFromCommission ? '不进池' : '进池' }}</template></el-table-column>
      <el-table-column label="本方案可否改" width="160"><template #default="{ row }">
        <span v-if="row.locked">固定</span>
        <el-switch v-else v-model="row.excluded" active-text="不进池" inactive-text="进池" :disabled="saving" />
      </template></el-table-column>
      <el-table-column prop="description" label="说明" min-width="260" />
    </el-table>
    <p><el-button type="primary" :disabled="loading || !rows.length" :loading="saving" @click="save">保存进池标记</el-button> <router-link to="/value-fees">打开费用中心</router-link></p>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { listCommissionFeeCatalog, listCommissionFeeRules, saveCommissionFeeRule, type CommissionFeeCatalogItem } from '@/api/commission'

const rows = ref<Array<CommissionFeeCatalogItem & { excluded: boolean; saved: boolean; version?: number }>>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const fixedFees = new Set(['rental_fee', 'insurance_fee', 'basic_service', 'store_service_fee', 'cross_store_return_fee', 'handover_fee', 'parking_fee'])

async function load() {
  loading.value = true
  try {
    const [catalog, rules] = await Promise.all([listCommissionFeeCatalog('vehicle'), listCommissionFeeRules('vehicle', 'rental')])
    rows.value = catalog.map(fee => {
      const matchedRule = rules.find(rule => rule.feeType === fee.feeType)
      const locked = fee.locked || fixedFees.has(fee.feeType)
      const excluded = locked ? (fee.excludeFromCommission ?? fee.feeType !== 'rental_fee') : (matchedRule?.excludeFromCommission ?? fee.excludeFromCommission ?? false)
      return { ...fee, locked, excluded, saved: excluded, version: matchedRule?.version }
    })
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '费用标记加载失败' }
  finally { loading.value = false }
}

async function save() {
  saving.value = true
  error.value = ''
  try {
    for (const row of rows.value.filter(item => !item.locked && item.excluded !== item.saved)) {
      const saved = await saveCommissionFeeRule({
        resourceType: 'vehicle', resourceId: 'rental', feeType: row.feeType,
        excludeFromCommission: row.excluded, expectedVersion: row.version,
      })
      row.saved = saved.excludeFromCommission
      row.version = saved.version
    }
    ElMessage.success('费用标记已保存')
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '费用标记保存失败' }
  finally { saving.value = false }
}

onMounted(load)
</script>
