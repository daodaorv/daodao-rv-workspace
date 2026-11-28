<template>
  <view>
      <label v-for="field in dimensions" :key="field.key">{{ field.label }}（毫米）<input v-model="draft.dimensions[field.key]" type="number" /></label>
      <label v-for="field in numericParameters" :key="field.key">{{ field.label }}<input v-model="draft.parameters[field.key]" type="digit" /></label>
      <label>发动机排量说明<input v-model="draft.parameters.displacement" placeholder="如 3.0T" /></label>
      <label>拓展形式<input v-model="draft.parameters.expansion" placeholder="如双拓展" /></label>
      <label>上装布局（每行一项）<textarea v-model="draft.layouts" maxlength="-1" /></label>
      <label>标准设备（每行一项）<textarea v-model="draft.equipment" maxlength="-1" /></label>
      <view>准驾车型</view>
      <checkbox-group @change="draft.parameters.licenseTypes = $event.detail.value"><label v-for="code in licenseTypes" :key="code"><checkbox :value="code" :checked="draft.parameters.licenseTypes?.includes(code)" />{{ code }}</label></checkbox-group>
      <picker v-for="field in equipmentTypes" :key="field.key" :range="field.options" :value="Math.max(0, field.options.indexOf(draft.parameters[field.key]))" @change="draft.parameters[field.key] = field.options[Number($event.detail.value)]"><view>{{ field.label }}：{{ draft.parameters[field.key] || '未设置' }}</view></picker>
      <view v-for="(berth, index) in draft.berths" :key="index">
        <label>铺位名称<input v-model="berth.name" /></label>
        <label>长度（毫米）<input v-model="berth.lengthMm" type="digit" /></label>
        <label>宽度（毫米）<input v-model="berth.widthMm" type="digit" /></label>
        <button size="mini" @tap="draft.berths.splice(index, 1)">移除铺位</button>
      </view>
      <button size="mini" @tap="draft.berths.push({ name: '', lengthMm: '', widthMm: '' })">添加铺位</button>
  </view>
</template>
<script setup>
import { licenseTypes, equipmentTypes, dimensions, numericParameters } from '../utils/vehicle-specification.mjs'
defineProps({ draft: { type: Object, required: true } })
</script>
