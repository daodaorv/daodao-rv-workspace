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
<style scoped>.type-library{padding:24px}.type-library p{color:#667085;margin:16px 0}</style>
