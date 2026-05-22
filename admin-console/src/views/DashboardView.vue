<template>
  <section class="dashboard-grid">
    <article v-for="item in cards" :key="item.label" class="summary-card">
      <p>{{ item.label }}</p>
      <strong>{{ item.value }}</strong>
      <span>{{ item.tip }}</span>
    </article>
  </section>
</template>

<script setup lang="ts">
const cards = [
  { label: '待处理订单', value: '18', tip: '取车与还车现场记录汇总' },
  { label: '待审核内容', value: '7', tip: '社区、会员、优惠券' },
  { label: '托管核验', value: '5', tip: '现场核验待回传' },
  { label: '异常单', value: '3', tip: '事故与故障处理中' }
]
</script>
