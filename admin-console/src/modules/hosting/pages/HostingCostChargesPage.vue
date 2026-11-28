<template>
  <section class="page"><header class="header"><div><h1>托管成本收款</h1><p>车主维修、运营等成本独立收款，不进入收益分润。</p></div><button class="btn" @click="load">刷新</button></header>
    <div class="filters"><button v-for="item in statuses" :key="item.value" class="btn" :class="{active: status === item.value}" @click="status = item.value; load()">{{ item.label }}</button></div>
    <div v-if="error" class="error">{{ error }}</div><div class="table"><div class="tr head"><span>收款单号</span><span>成本类型</span><span>金额</span><span>状态</span><span>原因</span><span>操作</span></div><div v-for="item in items" :key="item.id" class="tr"><span>{{ item.chargeNo }}</span><span>{{ item.costType }}</span><span>¥{{ Number(item.amount).toFixed(2) }}</span><span>{{ label(item.status) }}</span><span>{{ item.reason }}<small v-if="item.authorizationId" class="grant">授权凭证 {{ item.authorizationId }}<br>累计额度 ¥{{ item.authorizationLimit }}，当前剩余 ¥{{ item.authorizationRemaining }}<br>有效至 {{ item.expiresAt ? new Date(item.expiresAt).toLocaleString() : '' }}</small></span><button v-if="item.status === 'pending'" class="btn" :disabled="!!paying || !item.authorized" @click="pay(item)">{{ item.authorized ? '按车主授权收款' : '待有效授权' }}</button><span v-else>—</span></div><div v-if="!items.length" class="empty">暂无成本收款单</div></div>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchHostingCostCharges, payHostingCostChargeByWallet, type HostingCostCharge } from '@/api/hosting'
const statuses = [{value:'',label:'全部'},{value:'pending',label:'待收款'},{value:'paid',label:'已收款'}]
const status = ref(''); const items = ref<HostingCostCharge[]>([]); const error = ref(''); const paying = ref('')
const label = (value: string) => value === 'pending' ? '待收款' : value === 'paid' ? '已收款' : value
async function load() { error.value = ''; try { items.value = (await fetchHostingCostCharges(status.value ? { status: status.value } : {})).items } catch (e) { error.value = e instanceof Error ? e.message : '加载失败' } }
async function pay(item: HostingCostCharge) { if (!window.confirm(`确认从车主余额扣收 ${item.amount.toFixed(2)} 元，用于收款单 ${item.chargeNo}？`)) return; const id = item.id; paying.value = id; try { await payHostingCostChargeByWallet(id); await load() } catch (e) { error.value = e instanceof Error ? e.message : '收款失败' } finally { paying.value = '' } }
onMounted(load)
</script>
<style scoped>.grant{display:block;color:#475569;overflow-wrap:anywhere}.page{padding:24px}.header{display:flex;justify-content:space-between;align-items:center}.header h1{margin:0}.header p{color:#64748b}.filters{display:flex;gap:8px;margin:18px 0}.btn{padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff}.active{background:#166534;color:#fff}.table{border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}.tr{display:grid;grid-template-columns:1.4fr 1fr .8fr .8fr 2fr .9fr;gap:12px;padding:14px 16px;border-bottom:1px solid #e2e8f0;align-items:center}.head{font-weight:600;background:#f8fafc}.empty,.error{padding:24px;color:#64748b}.error{color:#b91c1c}</style>
