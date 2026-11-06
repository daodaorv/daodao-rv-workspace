<template>
  <section class="page">
    <header class="page-header"><div><h1>企业主订单</h1><p>统一收款、共享保证金与子订单履约</p></div><button class="btn" @click="load">刷新</button></header>
    <div v-if="error" class="error">{{ error }}</div>
    <div class="table"><div class="tr head"><span>主订单号</span><span>状态</span><span>应收</span><span>已收</span><span>子订单</span><span>共享保证金</span><span>操作</span></div><template v-for="item in items" :key="item.id"><div class="tr"><span>{{ item.masterOrderNo }}</span><span>{{ item.status }}</span><span>¥{{ money(item.actualAmount) }}</span><span>¥{{ money(item.paidAmount) }}</span><span>{{ item.subOrders?.length || 0 }}</span><span>¥{{ money(item.guaranteeAmount) }}</span><button class="link" @click="toggle(item.id)">{{ selected?.id === item.id ? '收起' : '详情' }}</button></div><div v-if="selected?.id === item.id" class="detail"><div class="detail-head"><b>订单详情</b><span>合同：{{ selected.contractStatus }} · 支付：{{ selected.paymentStatus }} · 发票：{{ selected.invoiceStatus }}</span></div><div class="actions"><button class="btn" @click="payPendingGuarantees">余额支付待处理保证金</button><button class="btn" @click="issueInvoice">生成统一发票</button></div><div v-for="sub in selected.subOrders" :key="sub.id" class="detail-row"><span>{{ sub.subOrderNo }}</span><span>{{ sub.status }} / {{ sub.inventoryStatus }}</span><span>¥{{ money(sub.actualAmount || sub.quoteAmount) }}</span></div><div v-for="g in selected.guaranteeLedgers" :key="g.id" class="detail-row"><span>{{ g.guaranteeType === 'vehicle' ? '车辆保证金' : '违章保证金' }}</span><span>{{ g.status }}</span><span>¥{{ money(g.amount) }}</span></div></div></template><div v-if="!items.length && !loading" class="empty">暂无企业主订单</div></div>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { createEnterpriseInvoice, fetchEnterpriseMasterOrderDetail, fetchEnterpriseMasterOrders, payEnterpriseGuaranteeByWallet } from '@/api/enterprise'
const items = ref<Array<{ id:string; masterOrderNo:string; status:string; actualAmount:number; paidAmount:number; guaranteeAmount:number; subOrders:Array<unknown> }>>([])
const loading = ref(false); const error = ref('')
const selected = ref<Awaited<ReturnType<typeof fetchEnterpriseMasterOrderDetail>> | null>(null)
const money = (value:number) => (value / 100).toFixed(2)
async function load() { loading.value = true; error.value = ''; try { items.value = (await fetchEnterpriseMasterOrders({ page: 1, pageSize: 50 })).items } catch (e) { error.value = e instanceof Error ? e.message : '加载失败' } finally { loading.value = false } }
async function toggle(id: string) { if (selected.value?.id === id) { selected.value = null; return } try { selected.value = await fetchEnterpriseMasterOrderDetail(id) } catch (e) { error.value = e instanceof Error ? e.message : '详情加载失败' } }
async function payPendingGuarantees() { if (!selected.value) return; for (const item of selected.value.guaranteeLedgers.filter((row) => row.status === 'pending')) await payEnterpriseGuaranteeByWallet(item.id); selected.value = await fetchEnterpriseMasterOrderDetail(selected.value.id) }
async function issueInvoice() { if (!selected.value) return; await createEnterpriseInvoice(selected.value.id); selected.value = await fetchEnterpriseMasterOrderDetail(selected.value.id) }
onMounted(load)
</script>
<style scoped>.page{padding:24px}.page-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}.page-header h1{margin:0}.page-header p{color:#64748b}.btn,.link{padding:8px 16px;border:1px solid #cbd5e1;border-radius:8px;background:#fff}.link{padding:4px 10px;color:#2563eb}.table{border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}.tr{display:grid;grid-template-columns:2fr 1fr 1fr 1fr 1fr 1fr 80px;padding:14px 16px;border-bottom:1px solid #e2e8f0}.head{font-weight:600;background:#f8fafc}.detail{padding:16px 24px;background:#f8fafc;border-bottom:1px solid #e2e8f0}.detail-head,.actions,.detail-row{display:flex;justify-content:space-between;gap:16px;align-items:center;padding:8px 0}.actions{justify-content:flex-start}.empty,.error{padding:24px;color:#64748b}.error{color:#b91c1c}</style>
