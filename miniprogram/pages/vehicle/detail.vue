<template>
	<view class="vehicle-detail-page">
		<!-- 图片轮播 (沉浸式) -->
		<swiper class="image-swiper" 
			:indicator-dots="true" 
			:autoplay="false" 
			:circular="true"
			indicator-color="rgba(255,255,255,0.6)" 
			indicator-active-color="#FF9F29"
			:duration="500"
		>
			<swiper-item v-for="(image, index) in vehicleImages" :key="index">
				<image class="swiper-image" :src="image" mode="aspectFill"></image>
			</swiper-item>
		</swiper>

		<!-- 返回按钮 (悬浮) -->
		<view class="back-btn" :style="{ top: statusBarHeight + 8 + 'px' }" @tap="goBack">
			<u-icon name="arrow-left" size="20" color="#FFFFFF"></u-icon>
		</view>

		<scroll-view scroll-y class="detail-scroll">
			<!-- 内容容器 -->
			<view class="content-container">
				<!-- 基本信息卡片 -->
				<view class="info-card">
					<view class="header-row">
						<view class="title-wrap">
							<text class="vehicle-name">{{ vehicle.name }}</text>
							<view class="store-tag">
								<u-icon name="map-fill" size="12" color="#FF9F29"></u-icon>
								<text>{{ vehicle.storeName }}</text>
							</view>
						</view>
					</view>
					
					<view class="tags-row">
						<text v-for="(tag, index) in vehicle.tags" :key="index" class="tag">{{ tag }}</text>
					</view>
					
					<view class="divider"></view>
					
					<view class="price-row">
						<view class="price-left">
							<text class="currency">¥</text>
							<text class="price">{{ vehicle.price }}</text>
							<text class="unit">/日均</text>
						</view>
						<view class="rating-right">
							<u-icon name="star-fill" size="14" color="#FFB400"></u-icon>
							<text class="rating-score">{{ vehicle.rating }}</text>
							<text class="rating-count">(128条评价)</text>
						</view>
					</view>
				</view>

				<!-- 公告栏 -->
				<AnnouncementBar :content="vehicle.announcement" />

				<!-- 核心规格 (Grid) -->
				<view class="specs-grid">
					<view class="spec-box">
						<view class="spec-icon bg-blue">
							<u-icon name="car-fill" size="20" color="#2196F3"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.vehicleType || '房车' }}</text>
						<text class="spec-label">车型</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon bg-green">
							<u-icon name="account-fill" size="20" color="#4CAF50"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.seats }}座</text>
						<text class="spec-label">荷载</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon bg-orange">
							<u-icon name="home-fill" size="20" color="#FF9800"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.beds }}卧</text>
						<text class="spec-label">床位</text>
					</view>
					<view class="spec-box">
						<view class="spec-icon bg-purple">
							<u-icon name="setting-fill" size="20" color="#9C27B0"></u-icon>
						</view>
						<text class="spec-val">{{ vehicle.transmission }}</text>
						<text class="spec-label">排挡</text>
					</view>
				</view>

				<view v-if="vehicle.specificationRows.length" class="section-card">
					<view class="section-header"><text class="section-title">完整参数</text></view>
					<view v-for="row in vehicle.specificationRows" :key="row.label" class="parameter-row"><text>{{ row.label }}</text><text>{{ row.value }}</text></view>
				</view>

				<!-- 车辆配置 (List) -->
				<view class="section-card">
					<view class="section-header">
						<text class="section-title">车辆配置</text>
						<text class="more-link">全部配置</text>
					</view>
					<view class="features-grid">
						<view v-for="(feature, index) in vehicle.features" :key="index" class="feature-item">
							<u-icon name="checkmark-circle-fill" size="16" color="#FF9F29"></u-icon>
							<text>{{ feature }}</text>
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
						<view class="rating-summary">
							<text class="score">{{ vehicle.rating }}</text>
							<text class="total">/5.0</text>
						</view>
					</view>
					
					<view v-if="vehicle.reviews && vehicle.reviews.length" class="reviews-list">
						<view v-for="(review, index) in vehicle.reviews" :key="index" class="review-item">
							<view class="review-user">
								<image src="/static/default-avatar.png" class="user-avatar"></image>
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
					
					<view class="view-all-btn">
						<text>查看全部评价</text>
						<u-icon name="arrow-right" size="12" color="#666"></u-icon>
					</view>
				</view>

				<!-- 底部安全区占位 -->
				<view class="safe-area-placeholder"></view>
			</view>
		</scroll-view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<view class="bottom-left">
				<view class="action-item" @tap="handleShare">
					<u-icon name="share-fill" size="22" color="#333"></u-icon>
					<text>分享</text>
				</view>
				<view class="action-item">
					<u-icon name="kefu-ermai" size="22" color="#333"></u-icon>
					<text>客服</text>
				</view>
				<view class="action-item">
					<u-icon name="heart" size="22" color="#333"></u-icon>
					<text>收藏</text>
				</view>
			</view>
			<button class="book-btn" @tap="handleBook">
				<text>立即预订</text>
			</button>
		</view>

		<!-- 分享面板 -->
		<ShareSheet
			v-model:show="showShareSheet"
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
import { getVehicleTypeLabel } from '@/types/vehicle-types';
import { formatVehicleSpecification } from '@/types/vehicle-spec';
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import { getVehicleDetail } from '@/api/vehicle';
import { useShare } from '@/composables/useShare';
import { ShareScene } from '@/types/share';
import { renderRichContent } from '@/utils/rich-content';
import { handleShareSource } from '@/utils/share';
import ShareSheet from '@/components/share/ShareSheet.vue';
import PosterPreview from '@/components/share/PosterPreview.vue';
import AnnouncementBar from '@/components/common/AnnouncementBar.vue';

const statusBarHeight = ref(0);
const pageLoadError = ref('');

const createDefaultVehicle = () => ({
	id: '',
	name: '上汽大通RG10 生活家V90',
	type: '房车类型待完善',
	seats: 6,
	beds: 4,
	transmission: '自动挡',
	specificationRows: [],
	price: 680,
	tags: ['热门', '新车', '独立卫浴'],
	rating: 4.8,
	storeName: '深圳宝安店',
	storeAddress: '深圳市宝安区XX路XX号',
	announcement: '【重要提醒】本车辆配备全新升级的智能驾驶辅助系统，首次租用客户可享受免费驾驶培训服务。春节期间租期需满7天，请提前规划行程。车辆已投保全险，但请注意高速公路限速要求。',
	features: [
		'独立卫浴', '冷暖空调', '车载冰箱', '微波炉',
		'燃气灶', '太阳能板', '倒车影像', '定速巡航'
	],
	description: '',
richContent: null,
	reviews: [
		{ userName: '张先生', date: '2024-11-20', rating: 5, content: '车况很好，配置齐全，客服态度也很好，下次还会选择这家！' },
		{ userName: '李女士', date: '2024-11-15', rating: 4, content: '整体不错，就是取车时等了一会儿，其他都挺满意的。' }
	]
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

	const nextVehicle = createDefaultVehicle();
	const store = isObjectRecord(payload.store) ? payload.store : {};
	const specifications = isObjectRecord(payload.specifications) ? payload.specifications : {};
	const ratingInfo = isObjectRecord(payload.ratingInfo) ? payload.ratingInfo : {};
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
		price: pickNumber(payload.price ?? payload.rentalPricing?.finalDailyPrice ?? payload.basePrice, vehicle.value.price),
		tags: pickStringArray(payload.tags, vehicle.value.tags),
		rating: pickNumber(ratingInfo.average ?? payload.rating, vehicle.value.rating),
		storeName: trimString(payload.storeName) || trimString(store.name) || vehicle.value.storeName,
		storeAddress: trimString(store.address) || trimString(payload.storeAddress) || vehicle.value.storeAddress,
		announcement: trimString(payload.announcement) || vehicle.value.announcement,
		features: pickStringArray(payload.features ?? payload.equipment, vehicle.value.features),
		parameters: isObjectRecord(payload.parameters) ? payload.parameters : (isObjectRecord(specifications.parameters) ? specifications.parameters : {}),
		dimensions: isObjectRecord(payload.dimensions) ? payload.dimensions : {},
		description: trimString(payload.description),
richContent: payload.richContent ?? null,
		reviews: Array.isArray(payload.reviews) && payload.reviews.length > 0 ? payload.reviews : vehicle.value.reviews
	};

	vehicle.value = {
		...nextVehicle,
		...vehicle.value,
		id: vehicle.value.id || defaultVehicle.id,
		name: vehicle.value.name || defaultVehicle.name
	};
	vehicle.value.specificationRows = formatVehicleSpecification(vehicle.value as any);

	vehicleImages.value = pickStringArray(payload.images, vehicleImages.value.length > 0 ? vehicleImages.value : fallbackVehicleImages);
};

const hydrateVehicleFromStorage = (selectedVehicle: unknown) => {
	if (!isObjectRecord(selectedVehicle)) {
		return false;
	}

	const selectedId = trimString(selectedVehicle.id);
	const selectedName = trimString(selectedVehicle.name);
	const selectedPrice = typeof selectedVehicle.price === 'number' ? selectedVehicle.price : Number(selectedVehicle.price);

	if (!selectedId || !selectedName || !Number.isFinite(selectedPrice)) {
		return false;
	}

	applyVehiclePayload({
		...selectedVehicle,
		id: selectedId,
		name: selectedName,
		price: selectedPrice
	});
	return true;
};

const safeDescriptionHtml = computed(() => {
	return renderRichContent(vehicle.value.richContent);
});

const {
	showShareSheet,
	showPosterPopup,
	posterImage,
	openShareSheet,
	handleShareSelect,
	savePoster,
	getShareContent
} = useShare({
	title: `【叨叨房车】${vehicle.value.name}`,
	desc: `日均¥${vehicle.value.price}起，${vehicle.value.type}，${vehicle.value.seats}座${vehicle.value.beds}卧`,
	imageUrl: vehicleImages.value[0],
	path: '/pages/vehicle/detail',
	scene: ShareScene.VEHICLE,
	businessId: vehicle.value.id || 'demo_vehicle',
	query: {
		id: vehicle.value.id || 'demo_vehicle'
	}
});

const goToVehicleList = () => {
	uni.redirectTo({
		url: '/pages/vehicle/list'
	});
};

const loadVehicleDetailFlow = async (options: Record<string, any>) => {
	pageLoadError.value = '';

	const selectedVehicle = uni.getStorageSync('selected_vehicle');
	const hasStorageVehicle = hydrateVehicleFromStorage(selectedVehicle);
	const routeVehicleId = trimString(options.id);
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
		const vehicleData = await getVehicleDetail(targetVehicleId);
		applyVehiclePayload(vehicleData);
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
	const sys = uni.getSystemInfoSync();
	statusBarHeight.value = sys.statusBarHeight || 0;
	const routeOptions = isObjectRecord(options) ? options : {};

	handleShareSource(routeOptions);
	await loadVehicleDetailFlow(routeOptions);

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

const goBack = () => {
	uni.navigateBack({
		fail: () => {
			goToVehicleList();
		}
	});
};

const handleBook = () => {
	if (!vehicle.value.id || !vehicle.value.name || pageLoadError.value) {
		uni.showToast({
			title: pageLoadError.value || '车辆信息不完整，请返回重试',
			icon: 'none',
			duration: 2000
		});
		return;
	}

	const selectedVehicle = uni.getStorageSync('selected_vehicle');
	const searchParams = isObjectRecord(selectedVehicle) && isObjectRecord(selectedVehicle.searchParams)
		? selectedVehicle.searchParams
		: {};

	uni.setStorageSync('order_booking_data', {
		vehicle: vehicle.value,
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
	min-height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

/* 沉浸式轮播 */
.image-swiper {
	width: 100%;
	height: 600rpx;
	background-color: $uni-bg-color-grey;
}

.swiper-image {
	width: 100%;
	height: 100%;
}

.back-btn {
	position: fixed;
	left: $uni-spacing-lg;
	z-index: 100;
	width: 72rpx;
	height: 72rpx;
	background-color: rgba(0, 0, 0, 0.35);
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
	box-shadow: $uni-shadow-float;
	margin-bottom: $uni-spacing-md;
}

.header-row {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	margin-bottom: $uni-spacing-md;
}

.title-wrap {
	flex: 1;
	margin-right: $uni-spacing-md;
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
	background-color: rgba(255, 159, 41, 0.1);
	padding: 6rpx 16rpx;
	border-radius: $uni-radius-xs;

	text {
		font-size: $uni-font-size-xs;
		color: $uni-color-primary;
		font-weight: 500;
	}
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
	margin-bottom: $uni-spacing-md;
}

.tag {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-secondary;
	background-color: $uni-bg-color-grey;
	padding: 8rpx 20rpx;
	border-radius: $uni-radius-xs;
}

.divider {
	height: 1rpx;
	background-color: $uni-border-color-light;
	margin-bottom: $uni-spacing-md;
}

.price-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
}

.price-left {
	display: flex;
	align-items: baseline;
	color: $uni-color-error;
}

.currency {
	font-size: $uni-font-size-base;
	font-weight: bold;
}

.price {
	font-size: 56rpx;
	font-weight: 800;
	font-family: 'DIN Alternate', sans-serif;
	margin: 0 4rpx;
}

.unit {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-placeholder;
}

.rating-right {
	display: flex;
	align-items: center;
	gap: 6rpx;
}

.rating-score {
	font-size: $uni-font-size-md;
	font-weight: bold;
	color: $uni-text-color;
}

.rating-count {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-placeholder;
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

	&.bg-blue {
		background-color: rgba(33, 150, 243, 0.1);
	}

	&.bg-green {
		background-color: rgba(76, 175, 80, 0.1);
	}

	&.bg-orange {
		background-color: rgba(255, 152, 0, 0.1);
	}

	&.bg-purple {
		background-color: rgba(156, 39, 176, 0.1);
	}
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
	background: $uni-color-primary-gradient;
	border-radius: $uni-radius-btn;
	color: $uni-text-color-inverse;
	font-size: $uni-font-size-md;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: $uni-shadow-glow;
	transition: transform 0.2s ease, opacity 0.2s ease;

	&:active {
		transform: scale(0.98);
		opacity: 0.9;
	}

	&::after {
		border: none;
	}
}
</style>


