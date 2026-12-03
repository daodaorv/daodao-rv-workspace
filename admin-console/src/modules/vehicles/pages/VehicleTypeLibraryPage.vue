<template>
  <section class="type-library">
    <h2>车型库</h2>
    <p>车型仅用于分类和筛选。品牌型号、座位、卧位、图片及配置在品牌库或车辆库维护。</p>
    <el-table :data="VEHICLE_TYPE_OPTIONS" row-key="value">
      <el-table-column prop="label" label="车型" />
      <el-table-column prop="group" label="类别" />
    </el-table>
  </section>
</template>
<script setup lang="ts">
import { VEHICLE_TYPE_OPTIONS } from '@/shared/vehicle-types'
</script>
<style scoped>
.type-library {
  min-width: 0;
  padding: 24px;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.type-library h2 { font-size: var(--dd-pc-title); }
.type-library p { margin: 16px 0; color: var(--dd-text-secondary); }

.type-library :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
}

.type-library :deep(.el-table th) { font-size: var(--dd-pc-support); }
</style>
