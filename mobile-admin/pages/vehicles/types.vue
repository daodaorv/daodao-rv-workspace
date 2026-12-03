<template>
  <view class="screen direction-b-screen">
    <view v-if="identityError" class="error">
      {{ identityError }}
      <button class="action action-secondary" size="mini" @tap="loadIdentity">重新加载</button>
    </view>
    <view v-else-if="!identity">正在核对权限…</view>
    <view v-else-if="!identity.permissions.includes('vehicles.manage')">当前账号没有操作权限</view>
    <template v-else>
      <view v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" class="card">
        <view class="section-title">{{ group.label }}</view>
        <view v-for="item in group.options" :key="item.value" class="type-row">{{ item.label }}</view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { VEHICLE_TYPE_GROUPS } from '../../utils/vehicle-types.mjs'

const { identity, identityError, loadIdentity } = useStaffIdentity()
</script>

<style scoped>
.type-row {
  padding: 16rpx 0;
  border-top: 1px solid var(--dd-line-soft);
}

.direction-b-screen .action-secondary {
  display: inline-flex;
  margin: 8rpx 12rpx 8rpx 0;
  font-size: var(--dd-mobile-support);
}
</style>
