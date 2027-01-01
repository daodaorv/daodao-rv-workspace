<template>
	<view class="store-detail-page">
		<!-- 加载状态 -->
		<u-skeleton
			v-if="loading"
			:loading="true"
			:rows="5"
			:title="true"
			:avatar="false"
			:animate="true"
		></u-skeleton>

		<!-- 门店详情内容 -->
		<view v-else-if="store" class="detail-content">
			<!-- 门店图片轮播 -->
			<swiper class="store-swiper" indicator-dots :autoplay="true" :interval="3000">
				<swiper-item v-for="(image, index) in store.images" :key="index">
					<image :src="image" mode="aspectFill" class="swiper-image"></image>
				</swiper-item>
			</swiper>

			<!-- 门店基本信息 -->
			<view class="store-basic">
				<view class="store-header">
					<text class="store-name">{{ store.name }}</text>
					<view class="rating-box">
						<u-icon name="star-fill" size="16" color="var(--dd-warning)"></u-icon>
						<text class="rating">{{ store.rating }}</text>
						<text class="review-count">({{ store.reviewCount }}条评价)</text>
					</view>
				</view>

				<view class="info-row">
					<u-icon name="map-fill" size="16" color="var(--dd-link)"></u-icon>
					<text class="info-text">{{ store.address }}</text>
				</view>

				<view class="info-row">
					<u-icon name="phone-fill" size="16" color="var(--dd-link)"></u-icon>
					<text class="info-text">{{ store.phone }}</text>
				</view>

				<view class="info-row">
					<u-icon name="clock-fill" size="16" color="var(--dd-link)"></u-icon>
					<text class="info-text">营业时间：{{ store.businessHours }}</text>
				</view>

				<view v-if="hasOpeningDate" class="info-row">
					<u-icon name="calendar-fill" size="16" color="var(--dd-link)"></u-icon>
					<text class="info-text">开业时间：{{ store.openingDate }}</text>
				</view>
			</view>

			<!-- 门店介绍 -->
			<view v-if="hasDescription" class="section">
				<view class="section-title">门店介绍</view>
				<view class="section-content">
					<text class="description">{{ store.description }}</text>
				</view>
			</view>

			<!-- 门店设施 -->
			<view v-if="visibleFacilities.length > 0" class="section">
				<view class="section-title">门店设施</view>
				<view class="facilities-grid">
					<view v-for="(facility, index) in visibleFacilities" :key="index" class="facility-item">
						<u-icon name="checkmark-circle-fill" size="18" color="var(--dd-success)"></u-icon>
						<text>{{ facility }}</text>
					</view>
				</view>
			</view>

			<!-- 服务项目 -->
			<view v-if="visibleServices.length > 0" class="section">
				<view class="section-title">服务项目</view>
				<view class="services-list">
					<view v-for="(service, index) in visibleServices" :key="index" class="service-item">
						<u-icon name="checkmark-circle" size="16" color="var(--dd-link)"></u-icon>
						<text>{{ service }}</text>
					</view>
				</view>
			</view>

			<!-- 可用车辆 -->
			<view class="section">
				<view class="section-title">
					<text>可用车辆</text>
					<text class="vehicle-count">{{ store.vehicleCount }}辆</text>
				</view>
				<view class="vehicle-tip">
					<text>点击下方按钮查看该门店的所有可用车辆</text>
				</view>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<view class="action-group">
				<view class="action-btn" @click="callStore">
					<u-icon name="phone-fill" size="22" color="var(--dd-link)"></u-icon>
					<text>电话咨询</text>
				</view>
				<view class="action-btn" @click="navigateToStore">
					<u-icon name="map-fill" size="22" color="var(--dd-link)"></u-icon>
					<text>导航到店</text>
				</view>
			</view>
			<view class="primary-btn" @click="viewVehicles">
				<text>查看车辆</text>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import { getStoreDetail } from '@/api/store';
import { logger } from '@/utils/logger';

// ==================== 数据定义 ====================
const store = ref<any>(null);
const loading = ref(false);
const storeId = ref('');

const hasOpeningDate = computed(() =>
	typeof store.value?.openingDate === 'string' && store.value.openingDate.trim().length > 0
);
const hasDescription = computed(() =>
	typeof store.value?.description === 'string' && store.value.description.trim().length > 0
);
const visibleFacilities = computed<string[]>(() =>
	Array.isArray(store.value?.facilities)
		? store.value.facilities
				.map((item: unknown) => (typeof item === 'string' ? item.trim() : ''))
				.filter(Boolean)
		: []
);
const visibleServices = computed<string[]>(() =>
	Array.isArray(store.value?.services)
		? store.value.services
				.map((item: unknown) => (typeof item === 'string' ? item.trim() : ''))
				.filter(Boolean)
		: []
);

// ==================== 生命周期 ====================
onMounted(() => {
	// 获取路由参数
	const pages = getCurrentPages();
	const currentPage = pages[pages.length - 1];
	storeId.value = (currentPage as any).options.id || '';

	if (storeId.value) {
		loadStoreDetail();
	}
});

// ==================== 方法定义 ====================

/**
 * 加载门店详情
 */
async function loadStoreDetail() {
	try {
		loading.value = true;
		const res = await getStoreDetail(storeId.value);
		store.value = res;
	} catch (error) {
		logger.error('加载门店详情失败:', error);
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
	} finally {
		loading.value = false;
	}
}

/**
 * 拨打门店电话
 */
function callStore() {
	if (!store.value) return;
	uni.makePhoneCall({
		phoneNumber: store.value.phone
	});
}

/**
 * 导航到门店
 */
function navigateToStore() {
	if (!store.value) return;
	uni.openLocation({
		latitude: store.value.latitude,
		longitude: store.value.longitude,
		name: store.value.name,
		address: store.value.address
	});
}

/**
 * 查看车辆列表
 */
function viewVehicles() {
	if (!store.value) return;
	uni.navigateTo({
		url: `/pages/vehicle/list?pickupStoreId=${storeId.value}&pickupStore=${encodeURIComponent(store.value.name || '')}&pickupCityId=${encodeURIComponent(store.value.cityId || '')}&pickupCity=${encodeURIComponent(store.value.cityName || '')}&returnStoreId=${storeId.value}&returnStore=${encodeURIComponent(store.value.name || '')}&returnCityId=${encodeURIComponent(store.value.cityId || '')}&returnCity=${encodeURIComponent(store.value.cityName || '')}`
	});
}
</script>

<style lang="scss" scoped>
.store-detail-page {
	min-height: 100vh;
	background-color: var(--dd-bg);
	padding-bottom: 120rpx;
}

/* 门店图片轮播 */
.store-swiper {
	width: 100%;
	height: 500rpx;
}

.swiper-image {
	width: 100%;
	height: 100%;
}

/* 门店基本信息 */
.store-basic {
	margin-inline: 20rpx;
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius-lg);
	background-color: var(--dd-surface);
	padding: 32rpx;
	margin-bottom: 20rpx;
}

.store-header {
	margin-bottom: 24rpx;
}

.store-name {
	font-size: 36rpx;
	font-weight: 600;
	color: var(--dd-ink);
	margin-bottom: 12rpx;
	display: block;
}

.rating-box {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.rating {
	font-size: 28rpx;
	color: var(--dd-warning);
	font-weight: 500;
}

.review-count {
	font-size: 24rpx;
	color: var(--dd-text-muted);
}

.info-row {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-bottom: 16rpx;

	&:last-child {
		margin-bottom: 0;
	}
}

.info-text {
	flex: 1;
	font-size: 26rpx;
	color: var(--dd-text-secondary);
	line-height: 1.5;
}

/* 通用区块样式 */
.section {
	margin-inline: 20rpx;
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius-lg);
	background-color: var(--dd-surface);
	padding: 32rpx;
	margin-bottom: 20rpx;
}

.section-title {
	font-size: 32rpx;
	font-weight: 600;
	color: var(--dd-ink);
	margin-bottom: 24rpx;
	display: flex;
	justify-content: space-between;
	align-items: center;
}

.vehicle-count {
	font-size: 28rpx;
	color: var(--dd-link);
	font-weight: 500;
}

.section-content {
	font-size: 28rpx;
	color: var(--dd-text-secondary);
	line-height: 1.8;
}

.description {
	display: block;
}

/* 设施网格 */
.facilities-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: 24rpx;
}

.facility-item {
	display: flex;
	align-items: center;
	gap: 12rpx;
	font-size: 26rpx;
	color: var(--dd-ink);
}

/* 服务列表 */
.services-list {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.service-item {
	display: flex;
	align-items: center;
	gap: 12rpx;
	font-size: 26rpx;
	color: var(--dd-ink);
}

/* 车辆提示 */
.vehicle-tip {
	padding: 24rpx;
	background-color: var(--dd-teal-50);
	border-radius: 12rpx;
	font-size: 26rpx;
	color: var(--dd-text-secondary);
	text-align: center;
}

/* 底部操作栏 */
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	padding: 20rpx;
	background-color: var(--dd-surface);
	box-shadow: 0 -2rpx 12rpx rgba(0, 0, 0, 0.08);
	z-index: 100;
}

.action-group {
	display: flex;
	gap: 32rpx;
	margin-right: 20rpx;
}

.action-btn {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
	font-size: 22rpx;
	color: var(--dd-link);
}

.primary-btn {
	flex: 1;
	min-height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--dd-action-primary);
	box-sizing: border-box;
	border-radius: var(--dd-radius);
	font-size: var(--dd-mini-button);
	font-weight: 500;
	color: var(--dd-action-primary-text);
}
.primary-btn:not([disabled]):hover,
.primary-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
