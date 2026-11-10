<template>
  <div class="page">
    <section class="toolbar">
      <div><p class="eyebrow">钱包资金</p><h2>充值奖励方案</h2><p class="muted">配置充值本金、奖励额度和生效时间；已生效方案只影响新充值。</p></div>
      <div class="toolbar__actions"><el-button type="primary" @click="openCreate">新增方案</el-button><el-button @click="load">刷新</el-button></div>
    </section>
    <el-table v-loading="loading" :data="rows" border>
      <el-table-column prop="name" label="方案" min-width="180" />
      <el-table-column label="门槛" width="120"><template #default="{ row }">¥{{ (row.thresholdAmount / 100).toFixed(2) }}</template></el-table-column>
      <el-table-column label="奖励" width="120"><template #default="{ row }">{{ row.rewardType === 'percentage' ? `${row.rewardAmount}%` : `¥${(row.rewardAmount / 100).toFixed(2)}` }}</template></el-table-column>
      <el-table-column prop="status" label="状态" width="110" />
      <el-table-column label="操作" width="220"><template #default="{ row }"><el-button link @click="setStatus(row, row.status === 'published' ? 'paused' : 'published')">{{ row.status === 'published' ? '暂停' : '发布' }}</el-button><el-button link type="info" @click="setStatus(row, 'ended')">结束</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="visible" title="新增充值奖励方案" width="520px">
      <el-form label-width="110px"><el-form-item label="方案名称"><el-input v-model="form.name" /></el-form-item><el-form-item label="充值门槛（元）"><el-input-number v-model="form.threshold" :min="1" :precision="2" /></el-form-item><el-form-item label="奖励类型"><el-select v-model="form.rewardType"><el-option label="固定金额" value="fixed" /><el-option label="百分比" value="percentage" /></el-select></el-form-item><el-form-item label="奖励值"><el-input-number v-model="form.reward" :min="0.01" :precision="2" /></el-form-item><el-form-item label="开始时间"><el-date-picker v-model="form.startsAt" type="datetime" /></el-form-item></el-form>
      <template #footer><el-button @click="visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="create">保存</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { request } from '@/api/http'

type Campaign = { id: string; name: string; thresholdAmount: number; rewardType: string; rewardAmount: number; status: string }
const rows = ref<Campaign[]>([])
const loading = ref(false)
const saving = ref(false)
const visible = ref(false)
const form = reactive({ name: '', threshold: 1000, rewardType: 'fixed', reward: 300, startsAt: new Date() })
async function load() { loading.value = true; try { rows.value = await request<Campaign[]>('/admin/v1/finance/wallet-recharge-campaigns') } finally { loading.value = false } }
function openCreate() { Object.assign(form, { name: '', threshold: 1000, rewardType: 'fixed', reward: 300, startsAt: new Date() }); visible.value = true }
async function create() { saving.value = true; try { await request('/admin/v1/finance/wallet-recharge-campaigns', { method: 'POST', body: JSON.stringify({ name: form.name, thresholdCents: Math.round(form.threshold * 100), rewardType: form.rewardType, rewardCents: form.rewardType === 'fixed' ? Math.round(form.reward * 100) : form.reward, startsAt: form.startsAt.toISOString() }) }); visible.value = false; await load() } finally { saving.value = false } }
async function setStatus(row: Campaign, status: string) { await request(`/admin/v1/finance/wallet-recharge-campaigns/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); await load() }
onMounted(load)
</script>
