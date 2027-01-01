<template>
  <view class="vehicle-detail">
    <image :src="vehicle.image" class="header-img" mode="aspectFill"></image>

    <view class="info-section">
      <text class="vehicle-name">{{ vehicle.name }}</text>
      <text class="plate">{{ vehicle.plate }}</text>
      <view class="status-badge" :class="vehicle.status">{{ vehicle.statusText }}</view>
    </view>

    <HostingCostPayments v-if="vehicleId" :vehicle-id="vehicleId" />
    <view class="data-section">
      <view class="data-item">
        <text class="data-label">今日收益</text>
        <text class="data-value">¥{{ vehicle.todayIncome }}</text>
      </view>
      <view class="data-item">
        <text class="data-label">本月收益</text>
        <text class="data-value">¥{{ vehicle.monthIncome }}</text>
      </view>
      <view class="data-item">
        <text class="data-label">累计收益</text>
        <text class="data-value">¥{{ vehicle.totalIncome }}</text>
      </view>
    </view>

    <view class="detail-section">
      <view class="detail-item">
        <text class="label">当前位置</text>
        <text class="value">{{ vehicle.location }}</text>
      </view>
      <view class="detail-item">
        <text class="label">保险状态</text>
        <text class="value">{{ vehicle.insurance }}</text>
      </view>
      <view class="detail-item">
        <text class="label">下次维保</text>
        <text class="value">{{ vehicle.nextMaintenance }}</text>
      </view>
    </view>

  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import HostingCostPayments from './HostingCostPayments.vue';
import { onLoad } from '@dcloudio/uni-app';
import { logger } from '@/utils/logger';
import { getVehicleDetail } from '@/api/hosting';

const createEmptyVehicle = () => ({
  id: '',
  name: '',
  plate: '',
  image: '/static/logo.png',
  status: '',
  statusText: '',
  todayIncome: 0,
  monthIncome: 0,
  totalIncome: 0,
  location: '',
  insurance: '',
  nextMaintenance: ''
});

const vehicle = ref<any>(createEmptyVehicle());
const loading = ref(false);
const vehicleId = ref('');
const pageLoadError = ref('');

const trimString = (value: unknown) => {
  return typeof value === 'string' ? value.trim() : '';
};

const pickNumber = (value: unknown) => {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};

const goToHostingCenter = () => {
  uni.redirectTo({
    url: '/pages/hosting/index'
  });
};

const loadVehicleDetail = async (id: string) => {
  loading.value = true;
  pageLoadError.value = '';

  try {
    const data: any = await getVehicleDetail(id);
    const resolvedId = trimString(data?.id) || trimString(data?.vehicleId) || id;
    const resolvedName = trimString(data?.name);

    if (!resolvedId || !resolvedName) {
      throw new Error('车辆详情数据不完整');
    }

    vehicle.value = {
      ...createEmptyVehicle(),
      ...data,
      id: resolvedId,
      name: resolvedName,
      plate: trimString(data.plate) || '未知车牌',
      image: trimString(data.image) || '/static/logo.png',
      status: trimString(data.status),
      statusText: trimString(data.statusText) || '状态待更新',
      todayIncome: pickNumber(data.todayIncome),
      monthIncome: pickNumber(data.monthIncome),
      totalIncome: pickNumber(data.totalIncome),
      location: trimString(data.location) || '待同步位置信息',
      insurance: trimString(data.insurance) || '待同步保险信息',
      nextMaintenance: trimString(data.nextMaintenance) || '待同步维保信息'
    };

    logger.debug('成功加载托管车辆详情', { id, vehicle: vehicle.value });
  } catch (error: unknown) {
    pageLoadError.value = error instanceof Error ? error.message : '加载失败';
    logger.error('加载托管车辆详情失败', { id, error });
    uni.showModal({
      title: '提示',
      content: '车辆详情暂时无法加载，请稍后重试或返回托管中心查看其他车辆。',
      showCancel: false,
      confirmText: '返回托管中心',
      success: () => {
        goToHostingCenter();
      }
    });
  } finally {
    loading.value = false;
  }
};

onLoad(async (options: any) => {
  const id = trimString(options?.id);

  if (!id) {
    logger.error('托管车辆详情缺少车辆ID参数', { options });
    uni.showModal({
      title: '提示',
      content: '缺少车辆参数，请返回托管中心重新选择车辆。',
      showCancel: false,
      confirmText: '返回托管中心',
      success: () => {
        goToHostingCenter();
      }
    });
    return;
  }

  vehicleId.value = id;
  await loadVehicleDetail(id);
});
</script>

<style scoped lang="scss">
.vehicle-detail {
  min-height: 100vh;
  background: $uni-bg-color;
  padding-bottom: 120rpx;
}

.header-img {
  width: 100%;
  height: 400rpx;
}

.info-section {
  background: $uni-bg-color-card;
  padding: $uni-spacing-xl;
  border: 1rpx solid $uni-border-color;
  box-shadow: $uni-shadow-card;
}

.vehicle-name {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-sm;
}

.plate {
  display: block;
  font-size: $uni-font-size-base;
  color: $uni-text-color-placeholder;
  margin-bottom: $uni-spacing-lg;
}

.status-badge {
  display: inline-block;
  padding: $uni-spacing-sm $uni-spacing-xl;
  border-radius: $uni-radius-sm;
  font-size: $uni-font-size-xs;

  &.renting {
    background: rgba($uni-color-success, 0.12);
    color: $uni-color-success;
  }
}

.data-section {
  display: flex;
  background: $uni-bg-color-card;
  margin-top: $uni-spacing-xl;
  padding: $uni-spacing-xl;
  border: 1rpx solid $uni-border-color;
  box-shadow: $uni-shadow-card;
}

.data-item {
  flex: 1;
  text-align: center;
}

.data-label {
  display: block;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
  margin-bottom: $uni-spacing-lg;
}

.data-value {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  color: $uni-color-primary;
  font-family: 'DIN Alternate', sans-serif;
}

.detail-section {
  background: $uni-bg-color-card;
  margin-top: $uni-spacing-xl;
  padding: $uni-spacing-xl;
  border: 1rpx solid $uni-border-color;
  box-shadow: $uni-shadow-card;
}

.detail-item {
  display: flex;
  justify-content: space-between;
  padding: $uni-spacing-xl 0;
  border-bottom: 1rpx solid $uni-border-color-light;
  transition: all 0.2s ease;

  &:last-child {
    border-bottom: none;
  }
}

.label {
  font-size: $uni-font-size-base;
  color: $uni-text-color;
}

.value {
  font-size: $uni-font-size-base;
  color: $uni-text-color-secondary;
}

.action-btn {
  position: fixed;
  bottom: $uni-spacing-xl;
  left: $uni-spacing-xl;
  right: $uni-spacing-xl;
  height: 88rpx;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);
  border-radius: $uni-radius-btn;
  font-size: $uni-font-size-lg;
  font-weight: 600;
  border: none;
  box-shadow: $uni-shadow-glow;
  transition: all 0.2s ease;

  &:active {
    transform: scale(0.98);
    opacity: 0.9;
  }
}
.action-btn:not([disabled]):hover,
.action-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
