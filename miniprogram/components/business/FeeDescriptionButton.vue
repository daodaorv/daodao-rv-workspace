<template>
  <view v-if="available" class="fee-info" role="button" :aria-label="'查看' + fee.name + '的费用说明'" @tap.stop="$emit('open', fee)">
    <u-icon name="info-circle" size="20" color="#536676" />
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { feeDescriptionBlocks, type FeeDescription } from '@/utils/fee-description'

const props = defineProps<{ fee: FeeDescription }>()
defineEmits<{ open: [fee: FeeDescription] }>()
const available = computed(() => feeDescriptionBlocks(props.fee).length > 0)
</script>

<style scoped>
.fee-info { display: inline-flex; align-items: center; justify-content: center; min-width: 60rpx; min-height: 60rpx; vertical-align: middle; }
</style>
