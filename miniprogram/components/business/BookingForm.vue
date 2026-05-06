<template>
	<view class="booking-form-card">
		<!-- 顶部切换 (可选，未来扩展) -->
		<view class="form-header">
			<view class="tab-item active">国内租车</view>
			<!-- <view class="tab-item">企业用车</view> -->
		</view>

		<!-- 取车选择区域 -->
		<view class="location-selection-section">
			<view class="section-header">
				<text class="label">取车</text>
				<!-- 异地还车开关 -->
				<view class="diff-loc-switch" @tap.stop="toggleDifferentLocation">
					<text class="switch-text" :class="{ active: isDifferentLocation }">异地还车</text>
					<u-icon :name="isDifferentLocation ? 'checkmark-circle-fill' : 'checkmark-circle'"
							:color="isDifferentLocation ? '#FF9F29' : '#CCCCCC'" size="16"></u-icon>
				</view>
			</view>

			<!-- 取车城市/门店选择 -->
			<view class="city-store-row">
				<view class="city-selector" @tap.stop="openCityPicker('pickup')">
					<text class="city-name" :class="{ placeholder: !pickupCity }">
						{{ pickupCity || '选择城市' }}
					</text>
				</view>
				<view class="store-selector" @tap.stop="openStorePicker('pickup')">
					<text class="store-name" :class="{ placeholder: !pickupStore }">
						{{ pickupStore || '选择门店' }}
					</text>
				</view>
			</view>
		</view>

		<!-- 还车选择区域（异地还车时显示）-->
		<view class="location-selection-section return-section" :class="{ show: isDifferentLocation }">
			<view class="section-header">
				<text class="label">还车</text>
			</view>

			<!-- 还车城市/门店选择 -->
			<view class="city-store-row">
				<view class="city-selector" @tap.stop="openCityPicker('return')">
					<text class="city-name" :class="{ placeholder: !returnCity }">
						{{ returnCity || '选择城市' }}
					</text>
				</view>
				<view class="store-selector" @tap.stop="openStorePicker('return')">
					<text class="store-name" :class="{ placeholder: !returnStore }">
						{{ returnStore || '选择门店' }}
					</text>
				</view>
			</view>
		</view>

		<view class="divider-line"></view>

		<!-- 日期选择行 -->
		<view class="date-selection-row" @tap="openDatePicker">
			<view class="date-block">
				<view class="date-main">
					<text class="month-day">{{ formatDate(pickupDate, 'MM月DD日') }}</text>
					<text class="week">{{ formatDate(pickupDate, 'ddd') }}</text>
				</view>
				<view class="time">{{ pickupTime }}</view>
			</view>

			<view class="duration-indicator">
				<view class="line"></view>
				<view class="day-badge">{{ duration }}天</view>
				<view class="line"></view>
			</view>

			<view class="date-block right">
				<view class="date-main">
					<text class="month-day">{{ formatDate(returnDate, 'MM月DD日') }}</text>
					<text class="week">{{ formatDate(returnDate, 'ddd') }}</text>
				</view>
				<view class="time">{{ returnTime }}</view>
			</view>
		</view>

		<!-- 查询按钮 -->
		<button
			class="submit-btn"
			hover-class="submit-btn-hover"
			@tap="handleSearch"
		>
			立即去选车
		</button>

		<!-- 弹窗组件 -->
		<CityStorePicker
			ref="cityStorePicker"
			:type="pickerType"
			:title="pickerTitle"
			:data="pickerData"
			:selected-id="currentSelectedId"
			:user-location="userLocation"
			@confirm="onPickerConfirm"
		/>
	</view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import CityStorePicker from './CityStorePicker.vue';
import { getCities, getStores } from '@/api/store';
import { isNetworkUnavailableError } from '@/utils/network-error';
import {
	reverseGeocode,
	findNearestStore,
	sortStoresByDistance,
	sortStoresByName
} from '../../utils/location';
import { logger } from '@/utils/logger';

dayjs.locale('zh-cn');

// Props: 接收父组件传递的位置信息，避免重复定位
const props = defineProps<{
	initialLocation?: { lat: number; lng: number } | null;
	initialCity?: string;
}>();

const emit = defineEmits<{
	(e: 'search', params: any): void
	(e: 'open-date-picker', data: any): void
}>();

interface CityOption {
	id: string;
	name: string;
	storeCount?: number;
}

interface StoreOption {
	id: string;
	name: string;
	address?: string;
	cityId?: string;
	latitude?: number;
	longitude?: number;
}

const cities = ref<CityOption[]>([]);
const stores = ref<Record<string, StoreOption[]>>({});

// --- State ---
const pickupCity = ref('');
const pickupCityId = ref('');
const pickupStore = ref('');
const pickupStoreId = ref('');

const returnCity = ref('');
const returnCityId = ref('');
const returnStore = ref('');
const returnStoreId = ref('');

const pickupDate = ref('');
const pickupTime = ref('10:00');
const returnDate = ref('');
const returnTime = ref('10:00');

const isDifferentLocation = ref(false);

// 定位相关状态
const userLocation = ref<{ lat: number; lng: number } | null>(null);

// --- Picker State ---
const cityStorePicker = ref<any>(null);
const pickerType = ref<'city' | 'store'>('city');
const pickerTitle = ref('');
const pickerData = ref<any[]>([]);
const currentPickerTarget = ref<'pickup' | 'return'>('pickup');
const currentSelectedId = ref('');

// --- Computed ---
const duration = computed(() => {
	if (!pickupDate.value || !returnDate.value) return 0;
	const start = dayjs(`${pickupDate.value} ${pickupTime.value}`);
	const end = dayjs(`${returnDate.value} ${returnTime.value}`);
	const diffHours = end.diff(start, 'hour');
	return Math.max(1, Math.ceil(diffHours / 24));
});

// --- Lifecycle ---
onMounted(async () => {
	await loadStoreOptions();

	const hasCache = loadFromStorage();

	// 使用父组件传递的位置信息
	if (props.initialLocation) {
		userLocation.value = props.initialLocation;
	}

	// 初始化默认位置
	if (!hasCache || !pickupCity.value) {
		await initDefaultLocation();
	} else if (userLocation.value) {
		// 有缓存且有定位，检查是否需要更新门店
		await updateNearestStoreIfNeeded();
	}
});

async function loadStoreOptions() {
	try {
		const cityList = await getCities();
		cities.value = Array.isArray(cityList) ? cityList : cityList?.list || [];

		const storeEntries = await Promise.allSettled(
			cities.value.map(async (city) => {
				const response = await getStores(city.id);
				const cityStores = Array.isArray(response) ? response : response?.list || [];
				return [city.id, cityStores] as const;
			})
		);

		stores.value = Object.fromEntries(
			storeEntries
				.filter((item): item is PromiseFulfilledResult<readonly [string, StoreOption[]]> => item.status === 'fulfilled')
				.map((item) => item.value)
		);
	} catch (error) {
		logger.error('加载城市和门店数据失败', error);
		cities.value = [];
		stores.value = {};
		if (isNetworkUnavailableError(error)) {
			return;
		}
		uni.showToast({
			title: '门店数据加载失败',
			icon: 'none'
		});
	}
}

// 监听父组件传递的位置变化
watch(() => props.initialLocation, async (newLocation) => {
	if (newLocation && !userLocation.value) {
		userLocation.value = newLocation;
		await updateNearestStoreIfNeeded();
	}
});

// 更新最近门店（如果需要）
async function updateNearestStoreIfNeeded() {
	if (!userLocation.value || !pickupCityId.value) return;

	const cityName = await reverseGeocode(userLocation.value.lat, userLocation.value.lng);

	if (cityName === pickupCity.value) {
		const cityStores = stores.value[pickupCityId.value] || [];
		if (cityStores.length > 0) {
			const nearest = findNearestStore(cityStores, userLocation.value);
			if (nearest && nearest.id !== pickupStoreId.value) {
				logger.debug('更新为最近的门店', { storeName: nearest.name });
				pickupStore.value = nearest.name;
				pickupStoreId.value = nearest.id;
				if (!isDifferentLocation.value) {
					returnStore.value = nearest.name;
					returnStoreId.value = nearest.id;
				}
				saveToStorage();
			}
		}
	} else if (cityName !== pickupCity.value) {
		logger.debug('定位城市变化', { from: pickupCity.value, to: cityName });
		await initDefaultLocation();
	}
}

// --- Methods ---

// 初始化默认位置
async function initDefaultLocation() {
	let defaultCity = '北京';
	let defaultCityId = '1';

	// 如果有定位，尝试匹配城市
	if (userLocation.value) {
		const cityName = await reverseGeocode(
			userLocation.value.lat,
			userLocation.value.lng
		);
		const city = cities.value.find(c => c.name === cityName);
		if (city) {
			defaultCity = city.name;
			defaultCityId = city.id;
		}
	}

	// 设置城市
	pickupCity.value = defaultCity;
	pickupCityId.value = defaultCityId;

	// 获取门店列表并选择最近的
	const cityStores = stores.value[defaultCityId] || [];
	if (cityStores.length > 0) {
		let selectedStore = cityStores[0];

		// 如果有定位，选择最近的门店
		if (userLocation.value) {
			const nearest = findNearestStore(cityStores, userLocation.value);
			if (nearest) selectedStore = nearest;
		}

		pickupStore.value = selectedStore.name;
		pickupStoreId.value = selectedStore.id;
	}

	// 设置默认日期
	const now = dayjs();
	pickupDate.value = now.add(2, 'hour').format('YYYY-MM-DD');
	returnDate.value = now.add(2, 'day').add(2, 'hour').format('YYYY-MM-DD');

	saveToStorage();
}

const formatDate = (date: string, template: string) => {
	if (!date) return '';
	return dayjs(date).format(template);
};

// Picker Handlers
const openCityPicker = (target: 'pickup' | 'return') => {
	logger.debug('openCityPicker 被调用', { target });
	currentPickerTarget.value = target;
	pickerType.value = 'city';
	pickerTitle.value = target === 'pickup' ? '选择取车城市' : '选择还车城市';
	pickerData.value = cities.value;
	currentSelectedId.value = target === 'pickup' ? pickupCityId.value : returnCityId.value;
	cityStorePicker.value?.open();
};

const openStorePicker = (target: 'pickup' | 'return') => {
	logger.debug('openStorePicker 被调用', { target });

	const cityId = target === 'pickup' ? pickupCityId.value : returnCityId.value;
	if (!cityId) {
		uni.showToast({ title: '请先选择城市', icon: 'none' });
		return;
	}

	currentPickerTarget.value = target;
	pickerType.value = 'store';
	pickerTitle.value = target === 'pickup' ? '选择取车门店' : '选择还车门店';

	// 获取门店列表
	const cityStores = stores.value[cityId] || [];

	// 根据是否有定位进行排序
	if (userLocation.value) {
		pickerData.value = sortStoresByDistance(cityStores, userLocation.value);
	} else {
		pickerData.value = sortStoresByName(cityStores);
	}

	currentSelectedId.value = target === 'pickup' ? pickupStoreId.value : returnStoreId.value;
	cityStorePicker.value?.open();
};

const onPickerConfirm = (item: any) => {
	if (pickerType.value === 'city') {
		if (currentPickerTarget.value === 'pickup') {
			pickupCity.value = item.name;
			pickupCityId.value = item.id;

			// 自动填充门店
			const cityStores = stores.value[item.id] || [];
			if (cityStores.length > 0) {
				let selectedStore = cityStores[0];

				// 如果有定位，选择最近的门店
				if (userLocation.value) {
					const nearest = findNearestStore(cityStores, userLocation.value);
					if (nearest) selectedStore = nearest;
				}

				pickupStore.value = selectedStore.name;
				pickupStoreId.value = selectedStore.id;

				// 如果未开启异地还车，还车门店也跟随变化
				if (!isDifferentLocation.value) {
					returnStore.value = selectedStore.name;
					returnStoreId.value = selectedStore.id;
				}
			} else {
				// 如果该城市没有门店，清空门店信息
				pickupStore.value = '';
				pickupStoreId.value = '';
			}

			// 如果未开启异地还车，还车城市跟随变化
			if (!isDifferentLocation.value) {
				returnCity.value = item.name;
				returnCityId.value = item.id;
			}
		} else {
			returnCity.value = item.name;
			returnCityId.value = item.id;

			// 自动填充还车门店
			const cityStores = stores.value[item.id] || [];
			if (cityStores.length > 0) {
				let selectedStore = cityStores[0];

				// 如果有定位，选择最近的门店
				if (userLocation.value) {
					const nearest = findNearestStore(cityStores, userLocation.value);
					if (nearest) selectedStore = nearest;
				}

				returnStore.value = selectedStore.name;
				returnStoreId.value = selectedStore.id;
			} else {
				returnStore.value = '';
				returnStoreId.value = '';
			}
		}
	} else {
		if (currentPickerTarget.value === 'pickup') {
			pickupStore.value = item.name;
			pickupStoreId.value = item.id;
			if (!isDifferentLocation.value) {
				returnStore.value = item.name;
				returnStoreId.value = item.id;
			}
		} else {
			returnStore.value = item.name;
			returnStoreId.value = item.id;
		}
	}
	saveToStorage();
};

// Date Picker Handlers
const openDatePicker = () => {
	logger.debug('openDatePicker 被调用');
	emit('open-date-picker', {
		pickupDate: pickupDate.value,
		returnDate: returnDate.value,
		time: pickupTime.value
	});
};

const onDateConfirm = (data: any) => {
	logger.debug('日期选择确认', data);
	pickupDate.value = data.pickupDate;
	returnDate.value = data.returnDate;
	pickupTime.value = data.time;
	returnTime.value = data.time;
	saveToStorage();
};

const toggleDifferentLocation = () => {
	isDifferentLocation.value = !isDifferentLocation.value;
	if (!isDifferentLocation.value) {
		// 清空还车信息
		returnCity.value = '';
		returnCityId.value = '';
		returnStore.value = '';
		returnStoreId.value = '';
	} else {
		// 开启时，默认还车地点等于取车地点
		returnCity.value = pickupCity.value;
		returnCityId.value = pickupCityId.value;
		returnStore.value = pickupStore.value;
		returnStoreId.value = pickupStoreId.value;
	}
	saveToStorage();
};

const handleSearch = () => {
	// 验证
	if (!pickupCityId.value || !pickupStoreId.value) {
		uni.showToast({ title: '请选择取车城市和门店', icon: 'none' });
		return;
	}
	if (!pickupDate.value || !returnDate.value) {
		uni.showToast({ title: '请选择取还车时间', icon: 'none' });
		return;
	}
	if (isDifferentLocation.value && (!returnCityId.value || !returnStoreId.value)) {
		uni.showToast({ title: '请选择还车城市和门店', icon: 'none' });
		return;
	}

	const params = {
		pickupCity: pickupCity.value,
		pickupCityId: pickupCityId.value,
		pickupStore: pickupStore.value,
		pickupStoreId: pickupStoreId.value,
		pickupDate: pickupDate.value,
		pickupTime: pickupTime.value,
		returnDate: returnDate.value,
		returnTime: returnTime.value,
		isDifferentLocation: isDifferentLocation.value,
		returnCity: isDifferentLocation.value ? returnCity.value : pickupCity.value,
		returnCityId: isDifferentLocation.value ? returnCityId.value : pickupCityId.value,
		returnStore: isDifferentLocation.value ? returnStore.value : pickupStore.value,
		returnStoreId: isDifferentLocation.value ? returnStoreId.value : pickupStoreId.value,
		duration: duration.value
	};

	logger.debug('搜索参数', params);
	emit('search', params);
};

// Storage
const saveToStorage = () => {
	const data = {
		pickupCity: pickupCity.value,
		pickupCityId: pickupCityId.value,
		pickupStore: pickupStore.value,
		pickupStoreId: pickupStoreId.value,
		pickupDate: pickupDate.value,
		pickupTime: pickupTime.value,
		returnDate: returnDate.value,
		returnTime: returnTime.value,
		isDifferentLocation: isDifferentLocation.value,
		returnCity: returnCity.value,
		returnCityId: returnCityId.value,
		returnStore: returnStore.value,
		returnStoreId: returnStoreId.value
	};
	uni.setStorageSync('booking_form_data', data);
};

const loadFromStorage = (): boolean => {
	const data = uni.getStorageSync('booking_form_data');
	if (data) {
		pickupCity.value = data.pickupCity;
		pickupCityId.value = data.pickupCityId;
		pickupStore.value = data.pickupStore;
		pickupStoreId.value = data.pickupStoreId;
		pickupDate.value = data.pickupDate;
		pickupTime.value = data.pickupTime;
		returnDate.value = data.returnDate;
		returnTime.value = data.returnTime;
		isDifferentLocation.value = data.isDifferentLocation;
		returnCity.value = data.returnCity;
		returnCityId.value = data.returnCityId;
		returnStore.value = data.returnStore;
		returnStoreId.value = data.returnStoreId;
		return true;
	}
	return false;
};

defineExpose({ onDateConfirm });
</script>

<style scoped lang="scss">
.booking-form-card {
	background-color: #FFFFFF;
	border-radius: $uni-radius-lg;
	padding: 32rpx;
	box-shadow: $uni-shadow-float;
	position: relative;
	overflow: hidden;
}

.form-header {
	display: flex;
	margin-bottom: 32rpx;

	.tab-item {
		font-size: 32rpx;
		font-weight: bold;
		color: $uni-text-color-secondary;
		margin-right: 40rpx;
		position: relative;
		transition: all 0.3s;

		&.active {
			color: $uni-text-color;
			font-size: 36rpx;

			&::after {
				content: '';
				position: absolute;
				bottom: -8rpx;
				left: 0;
				width: 40rpx;
				height: 6rpx;
				background-color: $uni-color-primary;
				border-radius: 3rpx;
			}
		}
	}
}

// 位置选择区域
.location-selection-section {
	padding: 16rpx 0;

	&.return-section {
		max-height: 0;
		overflow: hidden;
		opacity: 0;
		transition: all 0.3s ease-in-out;

		&.show {
			max-height: 200rpx;
			opacity: 1;
			padding: 16rpx 0;
		}
	}
}

.section-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 12rpx;

	.label {
		font-size: 24rpx;
		color: $uni-text-color-secondary;
	}
}

// 城市门店选择行
.city-store-row {
	display: flex;
	gap: 0;
	background: $uni-bg-color; // 整体背景 wrap
	border-radius: 12rpx;
	padding: 8rpx;
	align-items: center;

	.city-selector {
		flex: 0 0 35%;
		padding: 20rpx 16rpx;
		cursor: pointer;
		background: transparent; // 去除背景
		position: relative;
		
		// 分割线
		&::after {
			content: '';
			position: absolute;
			right: 0;
			top: 50%;
			transform: translateY(-50%);
			width: 1px;
			height: 24rpx;
			background-color: #E5E6EB;
		}

		.city-name {
			font-size: 32rpx;
			font-weight: bold;
			color: $uni-text-color;

			&.placeholder {
				color: $uni-text-color-placeholder;
				font-size: 28rpx;
				font-weight: normal;
			}
		}
	}

	.store-selector {
		flex: 1;
		padding: 20rpx 24rpx; // 增加左内边距
		cursor: pointer;
		background: transparent; // 去除背景

		.store-name {
			font-size: 28rpx;
			color: $uni-text-color;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;

			&.placeholder {
				color: $uni-text-color-placeholder;
			}
		}
	}
}

// 异地还车开关
.diff-loc-switch {
	display: flex;
	align-items: center;
	gap: 8rpx;
	padding: 4rpx 12rpx;
	background-color: $uni-bg-color;
	border-radius: 20rpx;
	cursor: pointer;

	.switch-text {
		font-size: 24rpx;
		color: $uni-text-color-secondary;

		&.active {
			color: $uni-color-primary;
			font-weight: 500;
		}
	}
}

.divider-line {
	height: 1rpx;
	background-color: $uni-border-color-light;
	margin: 0 0 24rpx;
}

.date-selection-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 40rpx;
}

.date-block {
	display: flex;
	flex-direction: column;

	.date-main {
		display: flex;
		align-items: baseline;
		gap: 8rpx;
		margin-bottom: 4rpx;
	}

	.month-day {
		font-size: 36rpx;
		font-weight: bold;
		color: $uni-text-color;
		font-family: 'DIN Alternate', sans-serif;
	}

	.week {
		font-size: 24rpx;
		color: $uni-text-color-secondary;
	}

	.time {
		font-size: 24rpx;
		color: $uni-text-color-placeholder;
	}

	&.right {
		align-items: flex-end;
	}
}

.duration-indicator {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	padding: 0 20rpx;

	.line {
		height: 1rpx;
		flex: 1;
		background-color: #E5E6EB;
	}

	.day-badge {
		font-size: 20rpx;
		color: $uni-text-color-secondary;
		background-color: $uni-bg-color;
		padding: 4rpx 16rpx;
		border-radius: 20rpx;
	}
}

.submit-btn {
	background: $uni-color-primary-gradient;
	color: #FFFFFF;
	font-size: 34rpx;
	font-weight: bold;
	height: 96rpx;
	line-height: 96rpx;
	border-radius: $uni-radius-btn;
	box-shadow: $uni-shadow-glow;
	border: none;

	&::after {
		border: none;
	}
}

.submit-btn-hover {
	opacity: 0.9;
	transform: scale(0.99);
}
</style>
