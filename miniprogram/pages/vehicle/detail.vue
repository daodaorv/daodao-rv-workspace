<template>
	<view class="vehicle-detail-page" :style="navigationStyle">
		<!-- 图片轮播 (沉浸式) -->
		<swiper class="image-swiper" 
			:indicator-dots="true" 
			:autoplay="false" 
			:circular="true"
			indicator-color="rgba(255,255,255,0.6)" 
			indicator-active-color="#FF8A1F"
			:duration="500"
		>
			<swiper-item v-for="(image, index) in vehicleImages" :key="index">
				<image class="swiper-image" :src="image" mode="aspectFit"></image>
			</swiper-item>
		</swiper>

		<!-- 返回按钮 (悬浮) -->
		<view class="back-btn" v-if="!nativeNavigation" aria-label="返回" @tap="goBack">
			<u-icon name="arrow-left" size="20" color="#FFFFFF"></u-icon>
		</view>

		<scroll-view scroll-y class="detail-scroll">
			<!-- 内容容器 -->
			<view class="content-container">
				<!-- 基本信息卡片 -->
				<view class="info-card">
					<view class="title-wrap">
						<text class="vehicle-name">{{ vehicle.name }}</text>
						<navigator v-if="storeDetailUrl" class="store-tag store-link" :url="storeDetailUrl" :aria-label="`查看${vehicle.storeName}详情`">
							<u-icon name="map-fill" size="12" color="var(--dd-teal-700)"></u-icon>
							<text>{{ vehicle.storeName }}</text>
							<u-icon name="arrow-right" size="12" color="var(--dd-teal-700)"></u-icon>
						</navigator>
						<view v-else class="store-tag">
							<u-icon name="map-fill" size="12" color="var(--dd-teal-700)"></u-icon>
							<text>{{ vehicle.storeName }}</text>
						</view>
					</view>
					
					<view v-if="vehicle.tags.length" class="tags-row">
						<text v-for="(tag, index) in vehicle.tags" :key="index" class="tag">{{ tag }}</text>
					</view>
					
					<view class="price-row">
						<text class="price-label">日租价格</text>
						<text v-if="vehicle.priceUnavailable" class="price-unavailable">待配置</text>
						<view v-else class="price-value">
							<text class="currency">¥</text>
							<text class="price">{{ vehicle.price }}</text>
							<text class="unit">/日</text>
						</view>
					</view>
					<text class="price-note">日租由价格策略实时计算</text>
				</view>

				<!-- 公告栏 -->
				<AnnouncementBar :content="vehicle.announcement" />

				<!-- 核心规格 (Grid) -->
				<view class="specs-grid">
					<view class="spec-box">
						<view class="spec-icon">
							<u-icon name="car-fill" size="20" color="var(--dd-teal-700)"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.type || '房车' }}</text>
						<text class="spec-label">车型</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon">
							<u-icon name="account-fill" size="20" color="var(--dd-teal-700)"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.seats }}座</text>
						<text class="spec-label">荷载</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon">
							<u-icon name="home-fill" size="20" color="var(--dd-teal-700)"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.beds }}卧</text>
						<text class="spec-label">床位</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon">
							<u-icon name="setting-fill" size="20" color="var(--dd-teal-700)"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.transmission }}</text>
						<text class="spec-label">排挡</text>
					</view>
				</view>

				<view v-if="vehicle.specificationRows.length || vehicle.features.length" class="section-card">
					<view class="section-header"><text class="section-title">车辆配置</text></view>
					<view class="parameter-table">
						<view v-for="row in vehicle.specificationRows" :key="row.label" class="parameter-row">
							<text class="parameter-label">{{ row.label }}</text>
							<text class="parameter-value">{{ row.value }}</text>
						</view>
						<view v-if="vehicle.features.length" class="parameter-row">
							<text class="parameter-label">配置清单</text>
							<text class="parameter-value">{{ vehicle.features.join('、') }}</text>
						</view>
					</view>
				</view>

				<!-- 车辆详情 (RichText) -->
				<view class="section-card">
					<view class="section-header">
						<text class="section-title">车辆详情</text>
					</view>
					<view class="rich-content">
						<rich-text v-if="safeDescriptionHtml" :nodes="safeDescriptionHtml"></rich-text>
						<view v-else class="empty-detail">
							<text>暂无车辆详情</text>
						</view>
					</view>
				</view>

				<!-- 用户评价 -->
				<view class="section-card">
					<view class="section-header">
						<text class="section-title">用户评价</text>
						<view v-if="vehicle.rating !== null" class="rating-summary">
							<text class="score">{{ vehicle.rating.toFixed(1) }}</text>
							<text class="total">/5.0</text>
						</view>
					</view>
					
					<view v-if="vehicle.reviews && vehicle.reviews.length" class="reviews-list">
						<view v-for="(review, index) in vehicle.reviews" :key="index" class="review-item">
							<view class="review-user">
								<image :src="review.userAvatar || '/static/default-avatar.png'" class="user-avatar" mode="aspectFill"></image>
								<view class="user-info">
									<text class="user-name">{{ review.userName }}</text>
									<text class="review-date">{{ review.date }}</text>
								</view>
								<view class="user-rating">
									<u-icon v-for="n in 5" :key="n" :name="n <= review.rating ? 'star-fill' : 'star'" size="12" :color="n <= review.rating ? '#FFB400' : '#DDD'"></u-icon>
								</view>
							</view>
							<text class="review-content">{{ review.content }}</text>
						</view>
					</view>
					<view v-else class="empty-reviews">
						<text>暂无评价</text>
					</view>
					
					<navigator v-if="ratingsUrl" class="view-all-btn" :url="ratingsUrl">
						<text>查看全部评价</text>
						<u-icon name="arrow-right" size="12" color="#666"></u-icon>
					</navigator>
				</view>

				<!-- 底部安全区占位 -->
				<view class="safe-area-placeholder"></view>
			</view>
		</scroll-view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<view class="bottom-left">
				<view class="action-item" @tap="handleShare">
					<image class="vi-icon" src="/static/icons/share.png" mode="aspectFit" />
					<text>分享</text>
				</view>
				<CustomerServiceEntry class="action-item" :vehicle-id="vehicle.id">
					<image class="vi-icon" src="/static/icons/customer-service.png" mode="aspectFit" />
					<text>客服</text>
				</CustomerServiceEntry>
				<view class="action-item" @tap="changeFavorite">
					<u-icon :name="favorited ? 'heart-fill' : 'heart'" size="22" :color="favorited ? '#FF4D4F' : '#333'"></u-icon>
					<text>{{ favorited ? '已收藏' : '收藏' }}</text>
				</view>
			</view>
			<button class="book-btn" @tap="handleBook">
				<text>立即预订</text>
			</button>
		</view>

		<!-- 分享面板 -->
		<ShareSheet
			:poster="available.poster" :link="available.link" v-model:show="showShareSheet"
			@select="handleShareSelect"
		/>

		<!-- 海报预览 -->
		<PosterPreview
			v-model:show="showPosterPopup"
			:poster-image="posterImage"
			@save="savePoster"
		/>
	</view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import CustomerServiceEntry from '@/components/CustomerServiceEntry.vue'
import { getVehicleTypeLabel } from '@/types/vehicle-types';
import { formatVehicleSpecification } from '@/types/vehicle-spec';
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import { getVehicleDetail, getVehicleFavorite, setVehicleFavorite } from '@/api/vehicle';
import { getToken, isLoggedIn, requireLogin } from '@/utils/auth';
import { onShow as onFavoritePageShow } from '@dcloudio/uni-app';
import { useShare } from '@/composables/useShare';
import { ShareScene } from '@/types/share';
import { renderRichContent } from '@/utils/rich-content';
import { resolveVehicleImageUrl } from '@/utils/image-url';
import { resolveShareLanding } from '@/utils/share';
import ShareSheet from '@/components/share/ShareSheet.vue';
import PosterPreview from '@/components/share/PosterPreview.vue';
import AnnouncementBar from '@/components/common/AnnouncementBar.vue';

const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

const pageLoadError = ref('');
const storeDetailUrl = computed(() => vehicle.value.storeId
	? `/pages/business/store/detail?id=${encodeURIComponent(vehicle.value.storeId)}`
	: '');
const ratingsUrl = computed(() => vehicle.value.id && vehicle.value.reviewCount > 0
	? `/pages/vehicle/ratings?id=${encodeURIComponent(vehicle.value.id)}`
	: '');

const createDefaultVehicle = () => ({
	id: '',
	name: '上汽大通RG10 生活家V90',
	type: '房车类型待完善',
	seats: 6,
	beds: 4,
	transmission: '自动挡',
	specificationRows: [] as Array<{ label: string; value: string }>,
	price: 0,
	priceUnavailable: true,
		tags: [] as string[],
	rating: null as number | null,
		reviewCount: 0,
	storeId: '',
	storeName: '深圳宝安店',
	storeAddress: '深圳市宝安区XX路XX号',
	announcement: '【重要提醒】本车辆配备全新升级的智能驾驶辅助系统，首次租用客户可享受免费驾驶培训服务。春节期间租期需满7天，请提前规划行程。车辆已投保全险，但请注意高速公路限速要求。',
	features: [] as string[],
	parameters: {} as Record<string, unknown>,
	dimensions: {} as { lengthMm?: number; widthMm?: number; heightMm?: number },
	description: '',
	richContent: null as unknown,
	reviews: [] as Array<{ userAvatar: string; userName: string; date: string; rating: number; content: string }>
});

const fallbackVehicleImages = [
	'/static/场景推荐2.jpg',
	'/static/优惠政策.jpg',
	'/static/场景推荐2.jpg'
];

const vehicle = ref(createDefaultVehicle());
const vehicleImages = ref([...fallbackVehicleImages]);

const isObjectRecord = (value: unknown): value is Record<string, any> => {
	return !!value && typeof value === 'object' && !Array.isArray(value);
};

const trimString = (value: unknown) => {
	return typeof value === 'string' ? value.trim() : '';
};

const pickNumber = (value: unknown, fallback: number) => {
	return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const pickStringArray = (value: unknown, fallback: string[]) => {
	if (!Array.isArray(value)) {
		return fallback;
	}

	const normalized = value
		.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
		.map((item) => item.trim());

	return normalized.length > 0 ? normalized : fallback;
};

const resolveVehicleId = (payload: Record<string, any>) => {
	const id = trimString(payload.id) || trimString(payload.vehicleId);
	return id || vehicle.value.id;
};

const applyVehiclePayload = (payload: unknown) => {
	if (!isObjectRecord(payload)) {
		return;
	}

	const store = isObjectRecord(payload.store) ? payload.store : {};
	const specifications = isObjectRecord(payload.specifications) ? payload.specifications : {};
	const ratingInfo = isObjectRecord(payload.ratingInfo) ? payload.ratingInfo : {};
	const reviewCount = pickNumber(ratingInfo.count ?? payload.reviewCount, 0);
	const reviewAverage = pickNumber(ratingInfo.average, 0);
	const resolvedId = resolveVehicleId(payload);
	const defaultVehicle = createDefaultVehicle();

	vehicle.value = {
		...vehicle.value,
		id: resolvedId,
		name: trimString(payload.name) || vehicle.value.name,
		type: getVehicleTypeLabel(payload.typeCode || payload.type),
		seats: pickNumber(payload.seats, vehicle.value.seats),
		beds: pickNumber(payload.beds ?? payload.sleepCapacity, vehicle.value.beds),
		transmission: trimString(payload.transmission) || trimString(specifications.transmission) || vehicle.value.transmission,
		price: pickNumber(payload.price ?? payload.rentalPricing?.finalDailyPrice, 0),
		priceUnavailable: payload.priceUnavailable === true || (payload.price == null && payload.rentalPricing?.finalDailyPrice == null),
		tags: pickStringArray(payload.tags, []),
		rating: reviewCount > 0 && reviewAverage >= 1 && reviewAverage <= 5 ? reviewAverage : null,
		reviewCount,
		storeId: trimString(payload.storeId) || trimString(store.id),
		storeName: trimString(payload.storeName) || trimString(store.name) || vehicle.value.storeName,
		storeAddress: trimString(store.address) || trimString(payload.storeAddress) || vehicle.value.storeAddress,
		announcement: trimString(payload.announcement) || vehicle.value.announcement,
		features: pickStringArray(payload.features, []),
		parameters: isObjectRecord(payload.parameters) ? payload.parameters : (isObjectRecord(specifications.parameters) ? specifications.parameters : {}),
		dimensions: isObjectRecord(payload.dimensions) ? payload.dimensions : {},
		description: trimString(payload.description),
		richContent: payload.richContent ?? null,
		reviews: Array.isArray(payload.reviews) ? payload.reviews.filter(isObjectRecord).map(review => ({
			userAvatar: trimString(review.userAvatar),
			userName: trimString(review.userName),
			date: trimString(review.date),
			rating: pickNumber(review.rating, 0),
			content: trimString(review.content)
		})) : []
	};

	vehicle.value = {
		...defaultVehicle,
		...vehicle.value,
		id: vehicle.value.id || defaultVehicle.id,
		name: vehicle.value.name || defaultVehicle.name
	};
	vehicle.value.specificationRows = formatVehicleSpecification(vehicle.value);

	const primaryImage = trimString(payload.image);
	vehicleImages.value = pickStringArray(payload.images, primaryImage ? [primaryImage] : fallbackVehicleImages)
		.map((image) => resolveVehicleImageUrl(image));
};

const hydrateVehicleFromStorage = (selectedVehicle: unknown) => {
	if (!isObjectRecord(selectedVehicle)) {
		return false;
	}

	const selectedId = trimString(selectedVehicle.id);
	const selectedName = trimString(selectedVehicle.name);
	const selectedPrice = typeof selectedVehicle.price === 'number' ? selectedVehicle.price : Number(selectedVehicle.price);

	if (!selectedId || !selectedName) {
		return false;
	}

	applyVehiclePayload({
		...selectedVehicle,
		id: selectedId,
		name: selectedName,
		price: Number.isFinite(selectedPrice) ? selectedPrice : 0,
		priceUnavailable: selectedVehicle.priceUnavailable === true || !Number.isFinite(selectedPrice)
	});
	return true;
};

const safeDescriptionHtml = computed(() => {
	return renderRichContent(vehicle.value.richContent);
});

const shareTicket = ref('');
const vehicleDetailReady = ref(false);
const {
	available,
	showShareSheet,
	showPosterPopup,
	posterImage,
	openShareSheet,
	handleShareSelect,
	savePoster,
	getShareContent
} = useShare(() => ({
	title: `【叨叨房车】${vehicle.value.name}`,
		desc: `${vehicle.value.priceUnavailable ? '日租价格待配置' : `日租¥${vehicle.value.price}`}，${vehicle.value.type}，${vehicle.value.seats}座${vehicle.value.beds}卧`,
	imageUrl: vehicleImages.value[0],
	path: '/pages/vehicle/detail',
	scene: ShareScene.VEHICLE,
	businessId: vehicleDetailReady.value ? vehicle.value.id : '',
	query: {
		id: vehicle.value.id
	}
}));

const goToVehicleList = () => {
	uni.redirectTo({
		url: '/pages/vehicle/list'
	});
};

const loadVehicleDetailFlow = async (options: Record<string, any>) => {
	pageLoadError.value = '';

	const selectedVehicle = uni.getStorageSync('selected_vehicle');
	const routeVehicleId = trimString(options.id);
	const matchingSelection = isObjectRecord(selectedVehicle) && (!routeVehicleId || trimString(selectedVehicle.id) === routeVehicleId) ? selectedVehicle : undefined;
	const hasStorageVehicle = hydrateVehicleFromStorage(matchingSelection);
	const targetVehicleId = routeVehicleId || vehicle.value.id;

	if (!targetVehicleId) {
		pageLoadError.value = '未找到车辆信息';
		uni.showToast({
			title: pageLoadError.value,
			icon: 'none',
			duration: 2000
		});
		return;
	}

	if (!vehicle.value.id) {
		vehicle.value.id = targetVehicleId;
	}

	try {
		const searchParams = matchingSelection && isObjectRecord(matchingSelection.searchParams) ? matchingSelection.searchParams : {};
		const startDate = trimString(searchParams.pickupDate);
		const vehicleData = await getVehicleDetail(targetVehicleId, startDate || undefined);
		applyVehiclePayload(vehicleData);
		vehicleDetailReady.value = true;
		logger.debug('加载车辆详情(真实接口)', {
			id: vehicle.value.id,
			name: vehicle.value.name,
			storeName: vehicle.value.storeName
		});
		return;
	} catch (error) {
		logger.warn('车辆详情真实接口加载失败', {
			vehicleId: targetVehicleId,
			error
		});
	}

	if (hasStorageVehicle) {
		vehicle.value.priceUnavailable = true;
		uni.showToast({
			title: '车辆详情更新失败，已展示缓存信息',
			icon: 'none',
			duration: 2000
		});
		return;
	}

	pageLoadError.value = '车辆详情暂时无法加载';
	uni.showModal({
		title: '提示',
		content: '车辆详情暂时无法加载，请稍后重试或返回列表重新选择车辆。',
		showCancel: false,
		confirmText: '返回列表',
		success: () => {
			goToVehicleList();
		}
	});
};

onLoad(async (options: any) => {
	const routeOptions = await resolveShareLanding(options, '/pages/vehicle/detail');
	if (!routeOptions) return;
	shareTicket.value = routeOptions.shareTicket || '';

	await loadVehicleDetailFlow(routeOptions);
	void refreshFavorite();

	if (routeOptions.share_from) {
		logger.info('来自分享', {
			scene: routeOptions.share_scene,
			from: routeOptions.share_from,
			businessId: routeOptions.share_id
		});
	}
});

onShareAppMessage(() => {
	return getShareContent();
});

const handleShare = () => {
	openShareSheet();
};

const favorited = ref<boolean | null>(null);
let favoriteBusy = false;
let favoriteRevision = 0;

async function refreshFavorite() {
	const version = ++favoriteRevision;
	const id = vehicle.value.id;
	const token = getToken();
	favorited.value = null;
	if (!vehicleDetailReady.value || !id || !isLoggedIn() || pageLoadError.value) return;
	try {
		const result = await getVehicleFavorite(id);
		if (version === favoriteRevision && id === vehicle.value.id && token === getToken()) {
			favorited.value = result.favorited;
		}
	} catch {
		// 点击收藏时会重新读取账号状态。
	}
}

async function changeFavorite() {
	const id = vehicle.value.id;
	if (favoriteBusy) return;
	if (!vehicleDetailReady.value || !id || pageLoadError.value) {
		uni.showToast({ title: '请先加载车辆详情', icon: 'none' });
		return;
	}
	if (!requireLogin(`/pages/vehicle/detail?id=${encodeURIComponent(id)}`)) return;
	favoriteBusy = true;
	const token = getToken();
	const version = ++favoriteRevision;
	try {
		const previous = favorited.value ?? (await getVehicleFavorite(id)).favorited;
		if (id !== vehicle.value.id || token !== getToken() || version !== favoriteRevision) return;
		if (previous) {
			const choice = await uni.showModal({ title: '取消收藏', content: '确定取消收藏这辆房车吗？' });
			if (!choice.confirm || token !== getToken() || version !== favoriteRevision) return;
		}
		const result = await setVehicleFavorite(id, !previous);
		if (version !== favoriteRevision || token !== getToken()) return;
		favorited.value = result.favorited;
		uni.showToast({ title: result.favorited ? '已收藏' : '已取消收藏', icon: 'none' });
	} catch {
		if (version === favoriteRevision) {
			favorited.value = null;
			uni.showToast({ title: '收藏操作失败，请重试', icon: 'none' });
		}
	} finally {
		favoriteBusy = false;
	}
}

onFavoritePageShow(() => {
	if (!favoriteBusy) void refreshFavorite();
});

const goBack = () => {
	uni.navigateBack({
		fail: () => {
			goToVehicleList();
		}
	});
};

const handleBook = () => {
	if (!vehicle.value.id || !vehicle.value.name || pageLoadError.value || vehicle.value.priceUnavailable) {
		uni.showToast({
			title: pageLoadError.value || (vehicle.value.priceUnavailable ? '该日期价格未配置，请重新选择' : '车辆信息不完整，请返回重试'),
			icon: 'none',
			duration: 2000
		});
		return;
	}

	const selectedVehicle = uni.getStorageSync('selected_vehicle');
	const searchParams = isObjectRecord(selectedVehicle) && trimString(selectedVehicle.id) === vehicle.value.id && isObjectRecord(selectedVehicle.searchParams)
		? selectedVehicle.searchParams
		: {};

	uni.setStorageSync('order_booking_data', {
		vehicle: { ...vehicle.value, images: [...vehicleImages.value] },
		shareTicket: shareTicket.value,
		searchParams
	});

	logger.debug('跳转到订单确认页', {
		vehicleId: vehicle.value.id,
		storeName: vehicle.value.storeName,
		hasSearchParams: Object.keys(searchParams).length > 0
	});

	uni.navigateTo({
		url: `/pages/order/confirm?vehicleId=${vehicle.value.id}`
	});
};
</script>

<style scoped lang="scss">
.vehicle-detail-page {
	position: relative;
	min-height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

/* 沉浸式轮播 */
.image-swiper {
	width: 100%;
	height: 56.25vw;
	min-height: 360rpx;
	max-height: 620rpx;
	background-color: $uni-bg-color-grey;
}

.swiper-image {
	width: 100%;
	height: 100%;
	display: block;
	background-color: #f5f5f5;
}

.back-btn {
	position: absolute;
	top: calc(var(--navigation-top) + var(--navigation-row) / 2);
	left: max(16rpx, var(--navigation-left));
	translate: 0 -50%;
	/* #ifdef H5 */
	top: calc(var(--navigation-top) + 8px);
	translate: none;
	/* #endif */
	z-index: 100;
	width: max(88rpx, 44px);
	height: max(88rpx, 44px);
	background-color: rgba(0, 0, 0, 0.65);
	backdrop-filter: blur(8px);
	border-radius: $uni-radius-circle;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.2s ease;

	&:active {
		transform: scale(0.95);
	}
}

.detail-scroll {
	flex: 1;
	height: 0;
	margin-top: -48rpx;
	position: relative;
	z-index: 10;
}

.content-container {
	padding: 0 $uni-spacing-lg;
}

/* 信息卡片 */
.info-card {
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-xl $uni-spacing-lg;
	border: 1px solid $uni-border-color;
	box-shadow: $uni-shadow-card;
	margin-bottom: $uni-spacing-md;
}

.title-wrap {
	min-width: 0;
}

.vehicle-name {
	font-size: $uni-font-size-xl;
	font-weight: 800;
	color: $uni-text-color;
	line-height: 1.3;
	display: block;
	margin-bottom: $uni-spacing-sm;
}

.store-tag {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	background-color: $dd-teal-50;
	padding: 6rpx 16rpx;
	border-radius: $uni-radius-xs;

	text {
		font-size: $uni-font-size-xs;
		color: $uni-color-secondary;
		font-weight: 500;
	}
}

.store-link {
	min-height: 76rpx;
}

.share-btn {
	width: 72rpx;
	height: 72rpx;
	background-color: $uni-bg-color-grey;
	border-radius: $uni-radius-circle;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.2s ease;

	&:active {
		transform: scale(0.95);
	}
}

.tags-row {
	display: flex;
	flex-wrap: wrap;
	gap: $uni-spacing-sm;
	margin-top: $uni-spacing-md;
}

.tag {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-secondary;
	background-color: $uni-bg-color-grey;
	padding: 8rpx 20rpx;
	border-radius: $uni-radius-xs;
}

.price-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 16rpx;
	margin-top: 24rpx;
	padding: 12rpx 20rpx;
	background: $dd-orange-50;
	border-radius: $uni-radius-sm;
}

.price-value {
	display: flex;
	align-items: baseline;
	color: $uni-color-primary;
}

.currency {
	font-size: $uni-font-size-base;
	font-weight: bold;
}

.price {
	font-size: $dd-mini-price;
	font-weight: 800;
	font-family: 'DIN Alternate', sans-serif;
	margin: 0 4rpx;
}

.unit {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-placeholder;
}

.price-note {
	display: block;
	margin-top: 8rpx;
	font-size: $uni-font-size-sm;
	color: $uni-text-color-secondary;
	text-align: right;
}

.price-label,
.price-unavailable {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-secondary;
}

/* 规格 Grid */
.specs-grid {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: $uni-spacing-md;
	margin-bottom: $uni-spacing-md;
}

.spec-box {
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-md 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	box-shadow: $uni-shadow-card;
	transition: transform 0.2s ease;

	&:active {
		transform: scale(0.98);
	}
}

.spec-icon {
	width: 80rpx;
	height: 80rpx;
	border-radius: $uni-radius-circle;
	display: flex;
	align-items: center;
	justify-content: center;
	margin-bottom: $uni-spacing-sm;
	background-color: $dd-teal-100;
}

.spec-val {
	font-size: $uni-font-size-sm;
	font-weight: bold;
	color: $uni-text-color;
	margin-bottom: 4rpx;
}

.spec-label {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-placeholder;
}

/* 通用 Section */
.section-card {
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-lg;
	margin-bottom: $uni-spacing-md;
	box-shadow: $uni-shadow-card;
}

.section-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: $uni-spacing-lg;
}

.section-title {
	font-size: $uni-font-size-md;
	font-weight: bold;
	color: $uni-text-color;
	position: relative;
	padding-left: $uni-spacing-md;

	&::before {
		content: '';
		position: absolute;
		left: 0;
		top: 50%;
		transform: translateY(-50%);
		width: 8rpx;
		height: 28rpx;
		background-color: $uni-color-primary;
		border-radius: 4rpx;
	}
}

.more-link {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-placeholder;
}

/* 配置列表 */
.features-grid {
	display: grid;
	grid-template-columns: repeat(2, 1fr);
	gap: $uni-spacing-md;
}

.feature-item {
	display: flex;
	align-items: center;
	gap: $uni-spacing-sm;
	font-size: $uni-font-size-base;
	color: $uni-text-color-secondary;
}

.parameter-table {
	border-radius: 20rpx;
	overflow: hidden;
	background: $dd-line;
}

.parameter-row {
	display: flex;
	align-items: stretch;
	min-height: 84rpx;
	margin-bottom: 2rpx;
	background: #fff;
	&:last-child { margin-bottom: 0; }
}

.parameter-label {
	width: 35%;
	box-sizing: border-box;
	padding: 20rpx 18rpx;
	background: $uni-bg-color-grey;
	color: $uni-text-color-secondary;
	font-size: $uni-font-size-sm;
	font-weight: 500;
}

.parameter-value {
	flex: 1;
	box-sizing: border-box;
	padding: 20rpx 22rpx;
	color: $uni-text-color;
	font-size: $uni-font-size-sm;
	word-break: break-all;
	line-height: 1.5;
}

/* 评价 */
.rating-summary {
	display: flex;
	align-items: baseline;
	gap: 4rpx;

	.score {
		font-size: $uni-font-size-xl;
		font-weight: bold;
		color: #FFB400;
		font-family: 'DIN Alternate', sans-serif;
	}

	.total {
		font-size: $uni-font-size-sm;
		color: $uni-text-color-placeholder;
	}
}

.reviews-list {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-lg;
}

.review-item {
	border-bottom: 1rpx solid $uni-border-color-light;
	padding-bottom: $uni-spacing-lg;

	&:last-child {
		border-bottom: none;
		padding-bottom: 0;
	}
}

.review-user {
	display: flex;
	align-items: center;
	margin-bottom: $uni-spacing-sm;
}

.user-avatar {
	width: 72rpx;
	height: 72rpx;
	border-radius: $uni-radius-circle;
	margin-right: $uni-spacing-sm;
	background-color: $uni-bg-color-grey;
}

.user-info {
	flex: 1;
	display: flex;
	flex-direction: column;
}

.user-name {
	font-size: $uni-font-size-sm;
	color: $uni-text-color;
	font-weight: 500;
}

.review-date {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-placeholder;
}

.user-rating {
	display: flex;
	gap: 4rpx;
}

.review-content {
	font-size: $uni-font-size-base;
	color: $uni-text-color-secondary;
	line-height: 1.6;
}

.empty-reviews {
	padding: $uni-spacing-xl 0;
	text-align: center;
	color: $uni-text-color-placeholder;
	font-size: $uni-font-size-base;
}

.empty-detail {
	padding: $uni-spacing-xl 0;
	text-align: center;
	color: $uni-text-color-placeholder;
	font-size: $uni-font-size-base;
}

.rich-content {
	width: 100%;
	overflow: hidden;
	word-break: break-word;
	line-height: 1.7;
	:deep(img) {
		display: block;
		max-width: 100% !important;
		height: auto !important;
		box-sizing: border-box;
		object-fit: contain;
		margin: 0 auto $uni-spacing-md;
	}
	:deep(video) {
		display: block;
		width: 100% !important;
		max-width: 100%;
		height: auto;
	}
	:deep(p) { max-width: 100%; margin: 0 0 $uni-spacing-sm; }
}

.view-all-btn {
	margin-top: $uni-spacing-lg;
	height: 88rpx;
	background-color: $uni-bg-color-grey;
	border-radius: $uni-radius-btn;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: $uni-spacing-xs;
	font-size: $uni-font-size-sm;
	color: $uni-text-color-secondary;
	transition: background-color 0.2s ease;

	&:active {
		background-color: $uni-border-color;
	}
}

.safe-area-placeholder {
	height: 200rpx;
}

/* 底部栏 */
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	width: 100%;
	background-color: $uni-bg-color-card;
	padding: $uni-spacing-md $uni-spacing-lg;
	padding-bottom: calc(#{$uni-spacing-md} + env(safe-area-inset-bottom));
	box-shadow: 0 -4rpx 20rpx rgba(0, 0, 0, 0.05);
	display: flex;
	align-items: center;
	justify-content: space-between;
	z-index: 99;
	box-sizing: border-box;
}

.bottom-left {
	display: flex;
	gap: $uni-spacing-xl;
}

.action-item {
	min-width: 44px;
	min-height: 44px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4rpx;
	font-size: $uni-font-size-xs;
	color: $uni-text-color-secondary;
	transition: opacity 0.2s ease;

	&:active {
		opacity: 0.7;
	}
}

.book-btn {
	margin: 0;
	flex: 1;
	margin-left: $uni-spacing-xl;
	height: 96rpx;
	background: $uni-color-primary;
	border-radius: $uni-radius-btn;
	color: var(--dd-action-primary-text);
	font-size: $uni-font-size-md;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.2s ease;

	&:active {
		transform: scale(0.98);
		background: $dd-orange-700;
	}

	&::after {
		border: none;
	}
}
.book-btn:not([disabled]):hover,
.book-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.vi-icon { width: 44rpx; height: 44rpx; flex-shrink: 0; }
</style>


