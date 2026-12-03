<template>
  <section class="contract-center">
    <header class="contract-center__header">
      <h2>合同与协议中心</h2>
      <p>模板发布后用于创建合同；签署记录独立保留。隐私政策与用户协议供阅读，不发起双方电子签。</p>
    </header>
    <el-tabs :model-value="tab" @update:model-value="change">
      <el-tab-pane label="模板与协议" name="templates" />
      <el-tab-pane label="签署记录" name="records" />
      <el-tab-pane label="电子签对接" name="connection" />
    </el-tabs>
    <ContractTemplateManagerPage v-if="tab === 'templates'" />
    <ElectronicContractsPage v-else-if="tab === 'records'" />
    <ContractConnectionPanel v-else />
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
const ContractTemplateManagerPage=defineAsyncComponent(()=>import('./ContractTemplateManagerPage.vue'))
const ElectronicContractsPage=defineAsyncComponent(()=>import('./ElectronicContractsPage.vue'))
const ContractConnectionPanel=defineAsyncComponent(()=>import('./ContractConnectionPanel.vue'))
const route=useRoute(),router=useRouter()
const tab=computed(()=>['templates','records','connection'].includes(String(route.query.tab))?String(route.query.tab):'templates')
function change(value:string|number){void router.replace({path:'/system/contract-center',query:{tab:String(value)}})}
</script>
<style scoped>
.contract-center {
  min-width: 0;
  color: var(--dd-ink);
  background: var(--dd-bg);
}

.contract-center__header {
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.contract-center__header h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.contract-center__header p {
  margin: 8px 0 0;
  color: var(--dd-text-secondary);
}

.contract-center :deep(.el-tabs__item.is-active) {
  color: var(--dd-nav);
}
</style>
