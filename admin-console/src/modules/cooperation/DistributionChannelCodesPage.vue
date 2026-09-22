<template>
  <section class="page">
    <h1>分销渠道码</h1>
    <el-alert title="渠道码只记录渠道主体和分润比例，不展示平台成本或供应商底价。订单创建后会冻结渠道归因。" :closable="false" />
    <div class="toolbar"><el-select v-model="partnerId" filterable remote :remote-method="loadPartners" placeholder="搜索有效分销商或合作门店" @change="loadCodes"><el-option v-for="item in partners" :key="item.id" :label="item.name + '（' + item.partnerNo + '）'" :value="item.id" /></el-select><el-input v-model="code" placeholder="渠道码" /><el-input-number v-model="basisPoints" :min="0" :max="10000" /><el-button type="primary" :disabled="!partnerId || !code.trim()" @click="createCode">新增渠道码</el-button></div>
    <el-table :data="codes" empty-text="暂无渠道码"><el-table-column prop="code" label="渠道码" /><el-table-column prop="basisPoints" label="分润比例（基点）" /><el-table-column label="比例"><template #default="scope">{{ (scope.row.basisPoints / 100).toFixed(2) }}%</template></el-table-column><el-table-column prop="status" label="状态" /><el-table-column prop="version" label="版本" /></el-table>
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listCooperationParties, listPartnerChannelCodes, createPartnerChannelCode, type DistributionChannelCode } from '../../api/cooperation'
const partners = ref<Array<{id:string;name:string;partnerNo:string;roles:string[]}>>([]), partnerId = ref(''), codes = ref<DistributionChannelCode[]>([]), code = ref(''), basisPoints = ref(1000), error = ref('')
const loadCodes = async () => { if (!partnerId.value) return; try { codes.value = await listPartnerChannelCodes(partnerId.value) } catch (e) { error.value = e instanceof Error ? e.message : '渠道码加载失败' } }
const createCode = async () => { try { await createPartnerChannelCode(partnerId.value, { code: code.value.trim(), basisPoints: basisPoints.value }); code.value = ''; await loadCodes() } catch (e) { error.value = e instanceof Error ? e.message : '渠道码创建失败' } }
async function loadPartners(keyword='') { try { partners.value = (await listCooperationParties(keyword)).items.filter(item=>item.roles.some(role=>role==='distributor'||role==='store')) } catch (e) { error.value = e instanceof Error ? e.message : '合作方加载失败' } }
onMounted(()=>loadPartners())
</script>
<style scoped>.page{padding:24px}.toolbar{display:flex;gap:12px;align-items:center;margin:20px 0;flex-wrap:wrap}.toolbar .el-select{width:280px}.toolbar .el-input{width:180px}</style>
