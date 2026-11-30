<template>
	<view class="vehicle-list-page">
		<view v-if="searchParams.pickupStore || rentalPeriod" class="search-summary">
			<text v-if="searchParams.pickupStore">{{ searchParams.pickupStore }}</text>
			<text v-if="rentalPeriod">{{ rentalPeriod }}</text>
		</view>
		<!-- 筛选栏 -->
		<VehicleFilter @filter="handleFilter" @sort="handleSort" />

		<!-- 列表内容 -->
		<scroll-view scroll-y class="list-scroll">
			<view class="list-container">
				<!-- 骨架屏加载 -->
				<u-skeleton
					v-if="loading"
					:loading="true"
					:rows="3"
					:title="false"
					:avatar="false"
					:animate="true"
					:rowsHeight="[380, 120, 60]"
				></u-skeleton>

				<!-- 错误状态 -->
				<ErrorState
					v-else-if="error"
					:message="errorMessage"
					@retry="loadVehicles"
				/>

				<!-- 空状态 -->
				<EmptyState
					v-else-if="!loading && groupedVehicles.length === 0"
					mode="car"
					text="暂无符合条件的房车"
					buttonText="重置筛选"
					@button-click="resetFilter"
				/>

				<!-- 按门店分组 -->
				<template v-else>
					<view v-for="(group, index) in groupedVehicles" :key="index" class="store-group">
						<!-- 门店头 (Sticky Header) -->
						<view class="store-header">
							<view class="store-left">
								<view class="icon-box">
									<u-icon name="map-fill" size="14" color="var(--dd-nav)"></u-icon>
								</view>
								<text class="store-name">{{ group.storeName }}</text>
							</view>
							<text class="vehicle-count">{{ group.vehicles.length }}辆可用</text>
						</view>

						<view class="vehicle-list">
							<VehicleCard
								v-for="vehicle in group.vehicles"
								:key="vehicle.id"
								:data="vehicle"
								:showFavoriteButton="true"
								@click="goToDetail"
							/>
						</view>
					</view>

					<!-- 底部安全区 -->
					<view class="safe-area-bottom"></view>
				</template>
			</view>
		</scroll-view>
	</view>
</template>

<script setup lang="ts">
import { normalizeVehicleType, getVehicleTypeLabel } from '@/types/vehicle-types';
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getVehicles } from '@/api/vehicle'
import VehicleCard, { type VehicleCardData } from '@/components/business/vehicle/VehicleCard.vue'
import VehicleFilter from '@/components/business/vehicle/VehicleFilter.vue'
import EmptyState from '@/components/base/EmptyState.vue'
import ErrorState from '@/components/base/ErrorState.vue'

// 页面状态
const loading = ref(false)
const error = ref(false)
const errorMessage = ref('')

// 搜索参数
const searchParams = ref<any>({});
const rentalPeriod = computed(() => {
	const { pickupDate, returnDate } = searchParams.value;
	return pickupDate && returnDate ? `${pickupDate} 至 ${returnDate}` : '';
});

// Mock数据 (初始化为空，由 loadVehicles 动态生成)
const allVehicles = ref<VehicleCardData[]>([]);

// 筛选条件
const filterConditions = ref({
	type: '',
	price: '',
	brand: ''
});

const sortOrder = ref<'default' | 'asc' | 'desc'>('default');

// 筛选后的车辆
const filteredVehicles = computed(() => {
	// 确保 allVehicles.value 是数组
	if (!Array.isArray(allVehicles.value)) {
		return [];
	}

	let result = [...allVehicles.value];

	// 车型筛选
	if (filterConditions.value.type) {
		result = result.filter(v => normalizeVehicleType(v.type) === filterConditions.value.type);
	}

	// 价格筛选
	if (filterConditions.value.price) {
		const [min, max] = filterConditions.value.price.split('-').map(Number);
		result = result.filter(v => {
			const p = Number(v.price);
			return p >= min && p <= max;
		});
	}

	// 品牌筛选
	if (filterConditions.value.brand) {
		result = result.filter(v => v.brand === filterConditions.value.brand);
	}

	// 排序
	if (sortOrder.value === 'asc') {
		result.sort((a, b) => Number(a.price) - Number(b.price));
	} else if (sortOrder.value === 'desc') {
		result.sort((a, b) => Number(b.price) - Number(a.price));
	}

	return result;
});

// 按门店分组
const groupedVehicles = computed(() => {
	const groups: any[] = [];
	const storeMap = new Map();

	filteredVehicles.value.forEach((vehicle: any) => {
		if (!storeMap.has(vehicle.storeId)) {
			storeMap.set(vehicle.storeId, {
				storeId: vehicle.storeId,
				storeName: vehicle.storeName,
				vehicles: []
			});
			groups.push(storeMap.get(vehicle.storeId));
		}
		storeMap.get(vehicle.storeId).vehicles.push(vehicle);
	});

	return groups;
});

onLoad((options: any) => {
	// 解码 URL 参数
	const decodedParams: any = {};
	if (options) {
		Object.keys(options).forEach(key => {
			try {
				decodedParams[key] = decodeURIComponent(options[key]);
			} catch (e) {
				decodedParams[key] = options[key];
			}
		});
	}
	searchParams.value = decodedParams;
	logger.debug('搜索参数(已解码):', searchParams.value);
	loadVehicles();
});

// 加载车辆数据
let loadVersion = 0;
const loadVehicles = async () => {
	const version = ++loadVersion;
	loading.value = true;
	error.value = false;

	try {
		const result = await getVehicles({
            type: filterConditions.value.type || undefined,
			pickupCity: searchParams.value.pickupCityId || searchParams.value.pickupCity || '',
			pickupStoreId: searchParams.value.pickupStoreId || searchParams.value.storeId || searchParams.value.pickupStore || '',
			pickupDate: searchParams.value.pickupDate || '',
			returnDate: searchParams.value.returnDate || '',
			returnCity: searchParams.value.returnCityId || searchParams.value.returnCity || '',
			returnStoreId: searchParams.value.returnStoreId || searchParams.value.storeId || searchParams.value.returnStore || ''
		});

		if (version !== loadVersion) return;
		const list = Array.isArray(result) ? result : result?.list || result?.vehicles || [];
		allVehicles.value = list.map((item: any) => ({
			...item,
			id: String(item.id),
			name: item.name || item.vehicleName,
			image: item.image || item.images?.[0],
			type: getVehicleTypeLabel(item.typeCode || item.type || item.vehicleType),
			seats: item.seats ?? item.specifications?.seats ?? item.specs?.seats,
			beds: item.beds ?? item.specifications?.beds ?? item.specs?.beds,
			price: item.priceUnavailable ? undefined : (item.price ?? item.rentalPricing?.finalDailyPrice),
			priceUnavailable: item.priceUnavailable === true || (item.price == null && item.rentalPricing?.finalDailyPrice == null),
			storeId: String(item.storeId || item.store?.id || searchParams.value.pickupStoreId || ''),
			storeName: item.storeName || item.store?.name || searchParams.value.pickupStore || '门店待确认'
		})) as VehicleCardData[];

		logger.debug('车辆数据加载成功', {
			city: searchParams.value.pickupCityId || searchParams.value.pickupCity,
			store: searchParams.value.pickupStoreId || searchParams.value.pickupStore,
			count: allVehicles.value.length
		});
	} catch (e: any) {
		if (version !== loadVersion) return;
		error.value = true;
		errorMessage.value = e.message || '加载失败，请重试';
		logger.error('加载车辆列表失败', e);
	} finally {
		if (version === loadVersion) loading.value = false;
	}
};

const handleFilter = (conditions: any) => {
	const previousType = filterConditions.value.type;
	filterConditions.value = conditions;
	if (previousType !== conditions.type) void loadVehicles();
};

const handleSort = (order: 'default' | 'asc' | 'desc') => {
	sortOrder.value = order;
};

const resetFilter = () => {
	filterConditions.value = { type: '', price: '', brand: '' };
	sortOrder.value = 'default';
	void loadVehicles();
};

const goToDetail = (vehicle: VehicleCardData) => {
	// 将车辆完整信息存储到本地，供详情页使用
	uni.setStorageSync('selected_vehicle', {
		...vehicle,
		searchParams: searchParams.value // 同时传递搜索参数
	});

	uni.navigateTo({
		url: `/pages/vehicle/detail?id=${vehicle.id}`
	});
};
</script>

<style scoped lang="scss">
.vehicle-list-page {
	height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.search-summary {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx 24rpx;
	padding: 16rpx 24rpx 0;
	color: var(--dd-nav);
	font-size: var(--dd-mini-support);
}

.list-scroll {
	flex: 1;
	height: 0;
}

.list-container {
	padding: 8rpx 24rpx 24rpx;
}

.store-group {
	margin-bottom: 48rpx;
}

.store-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 20rpx 0;
	margin-bottom: 16rpx;
	position: sticky;
	top: 0;
	background-color: $uni-bg-color;
	z-index: 10;
}

.store-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.icon-box {
	width: 40rpx;
	height: 40rpx;
	background: var(--dd-teal-100);
	border-radius: var(--dd-radius-sm);
	display: flex;
	align-items: center;
	justify-content: center;
}

.store-name {
	font-size: var(--dd-mini-title);
	font-weight: bold;
	color: $uni-text-color;
}

.vehicle-count {
	font-size: var(--dd-mini-support);
	color: var(--dd-nav);
	background-color: var(--dd-teal-100);
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
}

.vehicle-list {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.safe-area-bottom {
	height: env(safe-area-inset-bottom);
}
</style>
