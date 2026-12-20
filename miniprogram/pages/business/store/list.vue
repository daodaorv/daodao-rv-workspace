<template>
	<view class="store-list-page">
		<!-- 顶部搜索栏 -->
		<view class="search-bar">
			<u-search
				v-model="searchKeyword"
				placeholder="搜索门店名称或地址"
				:show-action="false"
				bg-color="var(--dd-line-soft)"
				@search="handleSearch"
				@clear="handleClear"
			></u-search>
		</view>

		<!-- 城市选择 -->
		<view class="city-selector">
			<scroll-view scroll-x class="city-scroll">
				<view class="city-list">
					<view
						v-for="city in cityOptions"
						:key="city.id || 'all-cities'"
						class="city-item"
						:class="{ active: selectedCityId === city.id }"
						@click="selectCity(city.id)"
					>
						<text class="city-name">{{ city.name }}</text>
						<text class="store-count">{{ city.storeCount }}家</text>
					</view>
				</view>
			</scroll-view>
		</view>

		<!-- 门店列表 -->
		<scroll-view scroll-y class="store-scroll" @scrolltolower="loadMore">
			<!-- 加载状态 -->
			<u-skeleton
				v-if="loading && stores.length === 0"
				:loading="true"
				:rows="3"
				:title="false"
				:avatar="false"
				:animate="true"
			></u-skeleton>

			<!-- 空状态 -->
			<EmptyState
				v-else-if="!loading && filteredStores.length === 0"
				mode="search"
				:text="emptyStateText"
				:buttonText="emptyStateButtonText"
				@button-click="handleEmptyAction"
			/>

			<!-- 门店列表 -->
			<view v-else class="store-list">
				<view
					v-for="store in filteredStores"
					:key="store.id"
					class="store-card"
					@click="goToDetail(store.id)"
				>
					<!-- 门店图片 -->
					<view class="store-image">
						<image :src="store.images[0]" mode="aspectFill"></image>
					</view>

					<!-- 门店信息 -->
					<view class="store-info">
						<view class="store-header">
							<text class="store-name">{{ store.name }}</text>
							<view class="rating-box">
								<u-icon name="star-fill" size="12" color="var(--dd-warning)"></u-icon>
								<text class="rating">{{ store.rating }}</text>
							</view>
						</view>

						<view class="store-address">
							<u-icon name="map-fill" size="14" color="var(--dd-text-muted)"></u-icon>
							<text class="address-text">{{ store.address }}</text>
						</view>

						<view class="store-meta">
							<view class="meta-item">
								<u-icon name="clock" size="14" color="var(--dd-text-secondary)"></u-icon>
								<text>{{ store.businessHours }}</text>
							</view>
							<view class="meta-item">
								<u-icon name="car" size="14" color="var(--dd-text-secondary)"></u-icon>
								<text>{{ store.vehicleCount }}辆车</text>
							</view>
						</view>

						<!-- 设施标签 -->
						<view v-if="store.facilities && store.facilities.length > 0" class="facilities">
							<view
								v-for="(facility, index) in store.facilities"
								:key="index"
								class="facility-tag"
							>
								<text>{{ facility }}</text>
							</view>
						</view>
					</view>

					<!-- 操作按钮 -->
					<view class="store-actions">
						<view class="action-btn" @click.stop="callStore(store.phone)">
							<u-icon name="phone" size="18" color="var(--dd-link)"></u-icon>
							<text>电话</text>
						</view>
						<view class="action-btn" @click.stop="navigateToStore(store)">
							<u-icon name="map" size="18" color="var(--dd-link)"></u-icon>
							<text>导航</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 加载更多 -->
			<view v-if="loading && stores.length > 0" class="loading-more">
				<u-loading-icon mode="circle"></u-loading-icon>
				<text>加载中...</text>
			</view>

			<!-- 没有更多 -->
			<view v-if="!hasMore && filteredStores.length > 0" class="no-more">
				<text>没有更多门店了</text>
			</view>
		</scroll-view>
	</view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getCities, getStores } from '@/api/store';
import EmptyState from '@/components/base/EmptyState.vue';
import { logger } from '@/utils/logger';

// ==================== 数据定义 ====================
const cities = ref<any[]>([]);
const stores = ref<any[]>([]);
const selectedCityId = ref('');
const requestedCityId = ref('');
const hasConsumedRouteCity = ref(false);
const searchKeyword = ref('');
const loading = ref(false);
const hasMore = ref(true);
let citiesRequestGeneration = 0;
let storesRequestGeneration = 0;

function normalizeRouteCityId(value: unknown): string {
	if (typeof value !== 'string') return '';
	const trimmed = value.trim();
	if (!trimmed) return '';
	try {
		return decodeURIComponent(trimmed).trim();
	} catch {
		return trimmed;
	}
}

// ==================== 计算属性 ====================
const totalStoreCount = computed(() =>
	cities.value.reduce((sum, city) => sum + (Number(city?.storeCount) || 0), 0)
);

const cityOptions = computed(() => [
	{ id: '', name: '全部城市', storeCount: totalStoreCount.value },
	...cities.value
]);

const hasSearchKeyword = computed(() => searchKeyword.value.trim().length > 0);

const filteredStores = computed(() => {
	const keyword = searchKeyword.value.trim().toLowerCase();
	if (!keyword) {
		return stores.value;
	}
	return stores.value.filter(store =>
		String(store?.name || '').toLowerCase().includes(keyword) ||
		String(store?.address || '').toLowerCase().includes(keyword)
	);
});

const isSearchEmpty = computed(() =>
	!loading.value && hasSearchKeyword.value && filteredStores.value.length === 0
);

const emptyStateText = computed(() =>
	isSearchEmpty.value ? '未找到匹配的门店' : '暂无门店信息'
);

const emptyStateButtonText = computed(() => {
	if (isSearchEmpty.value) {
		return '清除搜索';
	}
	return selectedCityId.value ? '查看全部城市' : '刷新门店';
});

// ==================== 生命周期 ====================
onLoad((options) => {
	requestedCityId.value = normalizeRouteCityId(options?.cityId);
	hasConsumedRouteCity.value = false;
	void loadCities();
});

// ==================== 方法定义 ====================

/**
 * 加载城市列表
 */
async function loadCities() {
	const requestId = ++citiesRequestGeneration;
	const storeBaselineGeneration = storesRequestGeneration;
	try {
		loading.value = true;
		const res = await getCities();
		if (requestId !== citiesRequestGeneration) {
			return;
		}
		cities.value = Array.isArray(res) ? res : [];

		let didResetSelectedCity = false;
		if (storesRequestGeneration === storeBaselineGeneration) {
			if (!hasConsumedRouteCity.value) {
				hasConsumedRouteCity.value = true;
				const initialCityId = requestedCityId.value;
				requestedCityId.value = '';
				const matchedCity = initialCityId
					? cities.value.find(city => city.id === initialCityId)
					: null;
				selectedCityId.value = matchedCity ? matchedCity.id : '';
			} else if (
				selectedCityId.value &&
				!cities.value.some(city => city.id === selectedCityId.value)
			) {
				selectedCityId.value = '';
				didResetSelectedCity = true;
			}
		} else if (
			selectedCityId.value &&
			!cities.value.some(city => city.id === selectedCityId.value)
		) {
			selectedCityId.value = '';
			didResetSelectedCity = true;
		}

		if (storesRequestGeneration === storeBaselineGeneration || didResetSelectedCity) {
			await loadStores();
		}
	} catch (error) {
		if (requestId !== citiesRequestGeneration || storesRequestGeneration !== storeBaselineGeneration) {
			return;
		}
		stores.value = [];
		hasMore.value = false;
		logger.error('加载城市列表失败:', error);
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
	} finally {
		if (requestId === citiesRequestGeneration && storesRequestGeneration === storeBaselineGeneration) {
			loading.value = false;
		}
	}
}

/**
 * 加载门店列表
 */
async function loadStores() {
	const requestId = ++storesRequestGeneration;
	try {
		loading.value = true;
		const res = await getStores(selectedCityId.value);
		if (requestId !== storesRequestGeneration) {
			return;
		}
		stores.value = Array.isArray(res) ? res : [];
		hasMore.value = false;
	} catch (error) {
		if (requestId !== storesRequestGeneration) {
			return;
		}
		stores.value = [];
		hasMore.value = false;
		logger.error('加载门店列表失败:', error);
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
	} finally {
		if (requestId === storesRequestGeneration) {
			loading.value = false;
		}
	}
}

/**
 * 选择城市
 */
function selectCity(cityId: string) {
	hasConsumedRouteCity.value = true;
	requestedCityId.value = '';
	if (selectedCityId.value !== cityId) {
		stores.value = [];
	}
	selectedCityId.value = cityId;
	void loadStores();
}

/**
 * 搜索门店
 */
function handleSearch() {
	logger.debug('搜索关键词:', searchKeyword.value);
}

/**
 * 清除搜索
 */
function handleClear() {
	searchKeyword.value = '';
}

/**
 * 空态操作：搜索无结果时清除搜索；单城无门店时切换全部城市；全城无门店时刷新
 */
function handleEmptyAction() {
	if (isSearchEmpty.value) {
		handleClear();
		return;
	}
	if (selectedCityId.value) {
		searchKeyword.value = '';
		selectCity('');
		return;
	}
	void loadCities();
}

/**
 * 加载更多
 */
function loadMore() {
	if (!hasMore.value || loading.value) return;
}

/**
 * 跳转到门店详情
 */
function goToDetail(storeId: string) {
	uni.navigateTo({
		url: `/pages/business/store/detail?id=${storeId}`
	});
}

/**
 * 拨打门店电话
 */
function callStore(phone: string) {
	uni.makePhoneCall({
		phoneNumber: phone
	});
}

/**
 * 导航到门店
 */
function navigateToStore(store: any) {
	uni.openLocation({
		latitude: store.latitude,
		longitude: store.longitude,
		name: store.name,
		address: store.address
	});
}
</script>

<style lang="scss" scoped>
.store-list-page {
	display: flex;
	flex-direction: column;
	height: 100vh;
	background-color: var(--dd-bg);
}

/* 搜索栏 */
.search-bar {
	padding: 20rpx;
	background-color: var(--dd-surface);
}

/* 城市选择器 */
.city-selector {
	background-color: var(--dd-surface);
	border-bottom: 1rpx solid var(--dd-line);
}

.city-scroll {
	white-space: nowrap;
}

.city-list {
	display: inline-flex;
	padding: 20rpx;
}

.city-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 16rpx 24rpx;
	margin-right: 20rpx;
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius);
	background: var(--dd-surface);

	&.active {
		background: var(--dd-teal-50);
		border-color: var(--dd-nav);

		.city-name,
		.store-count {
			color: var(--dd-nav);
		}
	}
}

.city-name {
	font-size: 28rpx;
	color: var(--dd-ink);
	margin-bottom: 4rpx;
}

.store-count {
	font-size: 22rpx;
	color: var(--dd-text-muted);
}

/* 门店列表滚动区 */
.store-scroll {
	flex: 1;
	padding: 20rpx;
}

.store-list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

/* 门店卡片 */
.store-card {
	background-color: var(--dd-surface);
	border-radius: 16rpx;
	overflow: hidden;
	border: 1px solid var(--dd-line);
	box-shadow: var(--dd-shadow-card);
}

.store-image {
	position: relative;
	width: 100%;
	height: 320rpx;

	image {
		width: 100%;
		height: 100%;
	}
}

/* 门店信息 */
.store-info {
	padding: 24rpx;
}

.store-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 16rpx;
}

.store-name {
	font-size: 32rpx;
	font-weight: 600;
	color: var(--dd-ink);
}

.rating-box {
	display: flex;
	align-items: center;
	gap: 4rpx;
}

.rating {
	font-size: 24rpx;
	color: var(--dd-warning);
	font-weight: 500;
}

.store-address {
	display: flex;
	align-items: flex-start;
	gap: 8rpx;
	margin-bottom: 16rpx;
}

.address-text {
	flex: 1;
	font-size: 26rpx;
	color: var(--dd-text-secondary);
	line-height: 1.5;
}

.store-meta {
	display: flex;
	gap: 32rpx;
	margin-bottom: 16rpx;
}

.meta-item {
	display: flex;
	align-items: center;
	gap: 8rpx;
	font-size: 24rpx;
	color: var(--dd-text-secondary);
}

/* 设施标签 */
.facilities {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.facility-tag {
	padding: 8rpx 16rpx;
	background-color: var(--dd-teal-50);
	border-radius: 8rpx;
	font-size: 22rpx;
	color: var(--dd-link);
}

/* 操作按钮 */
.store-actions {
	display: flex;
	border-top: 1rpx solid var(--dd-line);
}

.action-btn {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 24rpx;
	gap: 8rpx;
	font-size: 24rpx;
	color: var(--dd-link);

	&:first-child {
		border-right: 1rpx solid var(--dd-line);
	}
}

/* 加载状态 */
.loading-more,
.no-more {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 40rpx;
	font-size: 24rpx;
	color: var(--dd-text-muted);
	gap: 16rpx;
}
</style>
