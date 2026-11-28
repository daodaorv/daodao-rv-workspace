<template>
  <view class="page">
    <view v-if="identityError" class="error">
      {{ identityError }}
      <button size="mini" @tap="loadIdentity">重新加载</button>
    </view>
    <view v-else-if="!identity">正在核对权限…</view>
    <view v-else-if="!identity.permissions.includes('vehicles.manage')">当前账号没有操作权限</view>
    <template v-else>
      <view v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" class="card">
        <view class="title">{{ group.label }}</view>
        <view v-for="item in group.options" :key="item.value">{{ item.label }}</view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { VEHICLE_TYPE_GROUPS } from '../../utils/vehicle-types.mjs'

const { identity, identityError, loadIdentity } = useStaffIdentity()
</script>
