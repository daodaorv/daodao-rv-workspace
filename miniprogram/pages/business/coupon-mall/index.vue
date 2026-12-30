<template>
	<view class="coupon-mall">
		<!-- 顶部Banner区 -->
		<view class="banner-section">
			<swiper class="banner-swiper" :indicator-dots="true" :autoplay="true" :interval="3000" :duration="500">
				<swiper-item v-for="(banner, index) in banners" :key="index">
					<image :src="banner.image" mode="aspectFill" class="banner-image" @tap="handleBannerTap(banner.link)"></image>
				</swiper-item>
			</swiper>
		</view>

		<!-- 快捷入口 -->
		<view class="quick-entry">
			<view class="entry-item" @tap="goToNewUserZone">
				<image class="vi-icon" src="/static/icons/coupon.png" mode="aspectFit" />
				<text class="entry-text">新人专区</text>
			</view>
			<view class="entry-item" @tap="goToMemberZone">
				<image class="vi-icon" src="/static/icons/crown.png" mode="aspectFit" />
				<text class="entry-text">会员专属</text>
			</view>
			<view class="entry-item" @tap="goToExpiringSoon">
				<UIcon name="clock" size="24" color="var(--dd-action-primary)"></UIcon>
				<text class="entry-text">即将过期</text>
			</view>
		</view>

		<!-- 分类导航 -->
		<scroll-view class="category-nav" scroll-x="true" :show-scrollbar="false">
			<view
				v-for="(category, index) in categories"
				:key="index"
				class="category-item"
				:class="{ active: currentCategory === category.id }"
				@tap="selectCategory(category.id)"
			>
				<text class="category-text">{{ category.name }}</text>
			</view>
		</scroll-view>

		<!-- 热门推荐区 -->
		<view class="hot-section" v-if="hotCoupons.length > 0">
			<view class="section-header">
				<view class="header-left">
					<UIcon name="star-fill" size="20" color="var(--dd-danger)"></UIcon>
					<text class="section-title">热门推荐</text>
				</view>
			</view>
			<scroll-view class="hot-scroll" scroll-x="true" :show-scrollbar="false">
				<view class="hot-list">
					<view
						v-for="coupon in hotCoupons"
						:key="coupon.id"
						class="hot-coupon-card"
						@tap="goToCouponDetail(coupon.id)"
					>
						<view class="coupon-badge" v-if="coupon.badge">{{ coupon.badge }}</view>
						<view class="coupon-amount">
							<text class="amount-symbol">¥</text>
							<text class="amount-value">{{ coupon.amount }}</text>
						</view>
						<view class="coupon-name">{{ coupon.name }}</view>
						<view class="coupon-condition">{{ coupon.condition }}</view>
						<view class="coupon-action">
							<text class="action-price" v-if="coupon.price > 0">¥{{ coupon.price }}</text>
							<text class="action-price" v-else>免费领取</text>
						</view>
					</view>
				</view>
			</scroll-view>
		</view>

		<!-- 优惠券列表 -->
		<view class="coupon-list">
			<view class="section-header">
				<text class="section-title">全部优惠券</text>
			</view>
			<view
				v-for="coupon in filteredCoupons"
				:key="coupon.id"
				class="coupon-item"
				@tap="goToCouponDetail(coupon.id)"
			>
				<!-- 优惠券左侧 -->
				<view class="coupon-left" :class="getCouponTypeClass(coupon.type)">
					<view class="coupon-amount-large">
						<text class="amount-symbol">¥</text>
						<text class="amount-value">{{ coupon.amount }}</text>
					</view>
					<view class="coupon-type-label">{{ getCouponTypeLabel(coupon.type) }}</view>
				</view>

				<!-- 优惠券右侧 -->
				<view class="coupon-right">
					<view class="coupon-header">
						<text class="coupon-name">{{ coupon.name }}</text>
						<view class="coupon-tags">
							<text class="tag" v-if="coupon.isNew">新人专享</text>
							<text class="tag vip" v-if="coupon.isVip">会员专属</text>
							<text class="tag hot" v-if="coupon.isHot">热门</text>
						</view>
					</view>
					<view class="coupon-info">
						<text class="info-text">{{ coupon.condition }}</text>
					</view>
					<view class="coupon-scope">
						<text class="scope-text">适用：{{ coupon.scope }}</text>
					</view>
					<view class="coupon-footer">
						<view class="coupon-validity">
							<UIcon name="calendar" size="14" color="var(--dd-text-muted)"></UIcon>
							<text class="validity-text">{{ coupon.validity }}</text>
						</view>
						<view class="coupon-stock" v-if="coupon.stock">
							<text class="stock-text">剩余{{ coupon.stock }}张</text>
						</view>
					</view>
				</view>

				<!-- 操作按钮 -->
				<view class="coupon-action-btn" :class="{ available: !coupon.claimed && !coupon.soldOut }" @tap.stop="handleCouponAction(coupon)">
					<text class="btn-text" v-if="coupon.claimed">已领取</text>
					<text class="btn-text" v-else-if="coupon.soldOut">已售罄</text>
					<text class="btn-text active" v-else-if="coupon.price === 0">免费领</text>
					<text class="btn-text active" v-else>¥{{ coupon.price }}</text>
				</view>
			</view>

			<!-- 加载更多 -->
			<view class="load-status">
				{{ loadMoreStatus === 'loading' ? '加载中…' : loadMoreStatus === 'more' ? '上拉加载更多' : '没有更多了' }}
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
import UIcon from '@/uni_modules/uview-plus/components/u-icon/u-icon.vue';
import { ref, computed, onMounted } from 'vue';
import { onReachBottom, onShow } from '@dcloudio/uni-app';
import { claimCoupon as claimCouponRequest, getCouponCategories, getCoupons } from '@/api/coupon';
import { getCouponMallBanners, type BannerItem } from '@/api/content';
import { isLoggedIn } from '@/utils/auth';
import { isCouponExpiringSoon, getDefaultCouponCategories, type CouponCategoryItem, type CouponMallItem } from '@/utils/coupon';
import { logger } from '@/utils/logger';

type CouponFilter = 'all' | 'new' | 'vip' | 'expiring';

const DEFAULT_PAGE_SIZE = 20;

const isLogin = ref(false);
const currentCategory = ref('all');
const currentFilter = ref<CouponFilter>('all');
const currentPage = ref(1);
const loadMoreStatus = ref<'more' | 'loading' | 'noMore'>('noMore');
const loading = ref(false);
const claimingCouponId = ref('');

const fallbackBanners: BannerItem[] = [
	{ id: '1', image: '/static/c1.png' },
	{ id: '2', image: '/static/c2.png' },
	{ id: '3', image: '/static/c3.png' }
];

const banners = ref<BannerItem[]>(fallbackBanners);

const categories = ref<CouponCategoryItem[]>(getDefaultCouponCategories());
const hotCoupons = ref<CouponMallItem[]>([]);
const allCoupons = ref<CouponMallItem[]>([]);

const checkLoginStatus = () => {
	isLogin.value = isLoggedIn();
};

const syncHotCoupons = () => {
	hotCoupons.value = allCoupons.value.filter((coupon) => coupon.isHot).slice(0, 6);
};

const loadBannerDecoration = async () => {
	try {
		const items = await getCouponMallBanners();
		banners.value = Array.isArray(items) && items.length > 0 ? items : fallbackBanners;
	} catch (error) {
		logger.warn('加载优惠券商城轮播失败，使用本地兜底', error);
		banners.value = fallbackBanners;
	}
};

const mergeCouponList = (list: CouponMallItem[], append: boolean) => {
	const source = append ? [...allCoupons.value, ...list] : list;
	const record = new Map<string, CouponMallItem>();

	source.forEach((coupon) => {
		if (!coupon?.id) {
			return;
		}
		record.set(coupon.id, coupon);
	});

	allCoupons.value = Array.from(record.values());
	syncHotCoupons();
};

const loadCategories = async () => {
	try {
		const categoryList = await getCouponCategories();
		if (Array.isArray(categoryList) && categoryList.length > 0) {
			categories.value = categoryList;
		}
	} catch (error) {
		logger.warn('加载优惠券分类失败，使用默认分类', error);
		categories.value = getDefaultCouponCategories();
	}
};

const loadCouponData = async (append = false) => {
	if (!isLogin.value || loading.value) {
		if (!isLogin.value) {
			allCoupons.value = [];
			hotCoupons.value = [];
			loadMoreStatus.value = 'noMore';
		}
		return;
	}

	loading.value = true;
	loadMoreStatus.value = append ? 'loading' : loadMoreStatus.value;

	try {
		const page = append ? currentPage.value : 1;
		const category = currentCategory.value !== 'all' ? currentCategory.value : undefined;
		const payload = await getCoupons({
			category,
			page,
			pageSize: DEFAULT_PAGE_SIZE
		});
		const list = Array.isArray(payload.list) ? payload.list : [];

		mergeCouponList(list, append);
		currentPage.value = payload.page + 1;
		loadMoreStatus.value = payload.hasMore ? 'more' : 'noMore';
	} catch (error) {
		logger.error('加载优惠券商城失败', error);
		loadMoreStatus.value = append ? 'more' : 'noMore';
		uni.showToast({
			title: '优惠券加载失败',
			icon: 'none'
		});
	} finally {
		loading.value = false;
	}
};

const refreshCouponData = async () => {
	if (!isLogin.value) {
		allCoupons.value = [];
		hotCoupons.value = [];
		loadMoreStatus.value = 'noMore';
		return;
	}

	await Promise.all([loadCategories(), loadCouponData(false)]);
};

onMounted(() => {
	checkLoginStatus();
	loadBannerDecoration();
	refreshCouponData();
});

onShow(() => {
	checkLoginStatus();
	loadBannerDecoration();
	refreshCouponData();
});

const filteredCoupons = computed(() => {
	if (!isLogin.value) {
		return [] as CouponMallItem[];
	}

	let result = [...allCoupons.value];

	if (currentFilter.value === 'new') {
		result = result.filter((coupon) => coupon.isNew);
	} else if (currentFilter.value === 'vip') {
		result = result.filter((coupon) => coupon.isVip);
	} else if (currentFilter.value === 'expiring') {
		result = result.filter((coupon) => isCouponExpiringSoon(coupon.validTo));
	}

	if (currentCategory.value !== 'all') {
		result = result.filter((coupon) => coupon.type === currentCategory.value);
	}

	return result;
});

const handleBannerTap = (link?: string) => {
	const route = typeof link === 'string' ? link.trim() : '';
	if (!route) {
		return;
	}

	uni.navigateTo({ url: route });
};

const goToNewUserZone = () => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/business/coupon-mall/index' });
		return;
	}
	currentFilter.value = 'new';
	currentCategory.value = 'all';
	uni.showToast({
		title: '已筛选新人专区',
		icon: 'none'
	});
};

const goToMemberZone = () => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/business/coupon-mall/index' });
		return;
	}
	currentFilter.value = 'vip';
	currentCategory.value = 'all';
	uni.showToast({
		title: '已筛选会员专属',
		icon: 'none'
	});
};

const goToExpiringSoon = () => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/profile-sub/coupons?tab=expiring' });
		return;
	}
	currentFilter.value = 'expiring';
	currentCategory.value = 'all';
	uni.showToast({
		title: '已筛选即将过期',
		icon: 'none'
	});
};

const selectCategory = async (categoryId: string) => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/business/coupon-mall/index' });
		return;
	}
	currentCategory.value = categoryId;
	currentFilter.value = 'all';
	currentPage.value = 1;
	await loadCouponData(false);
};

const goToCouponDetail = (couponId: string) => {
	if (!isLogin.value) {
		uni.navigateTo({ url: `/pages/auth/login?redirect=/pages/business/coupon-mall/detail?id=${couponId}` });
		return;
	}
	uni.navigateTo({
		url: `/pages/business/coupon-mall/detail?id=${couponId}`
	});
};

const claimCoupon = async (coupon: CouponMallItem) => {
	if (!coupon.id || claimingCouponId.value) {
		return;
	}

	claimingCouponId.value = coupon.id;
	uni.showLoading({
		title: coupon.price > 0 ? '提交购买中...' : '领取中...'
	});

	try {
		await claimCouponRequest(coupon.id, coupon.price > 0 ? { payAmount: coupon.price } : undefined);
		coupon.claimed = true;
		uni.showToast({
			title: coupon.price > 0 ? '购买成功' : '领取成功',
			icon: 'success'
		});
		refreshCouponData();
	} catch (error) {
		logger.error('领取优惠券失败', error);
		uni.showToast({
			title: coupon.price > 0 ? '购买失败' : '领取失败',
			icon: 'none'
		});
	} finally {
		claimingCouponId.value = '';
		uni.hideLoading();
	}
};

const handleCouponAction = (coupon: CouponMallItem) => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/business/coupon-mall/index' });
		return;
	}

	if (!coupon?.id) {
		uni.showToast({
			title: '优惠券信息异常',
			icon: 'none'
		});
		return;
	}

	if (coupon.claimed) {
		uni.showToast({
			title: '已领取该优惠券',
			icon: 'none'
		});
		return;
	}

	if (coupon.soldOut) {
		uni.showToast({
			title: '优惠券已售罄',
			icon: 'none'
		});
		return;
	}

	const actionText = coupon.price === 0 ? '免费领取' : `支付¥${coupon.price}购买`;

	uni.showModal({
		title: '确认操作',
		content: `确定${actionText}该优惠券吗？`,
		success: (res: { confirm: boolean; cancel: boolean }) => {
			if (res.confirm) {
				claimCoupon(coupon);
			}
		}
	});
};

const getCouponTypeClass = (type: string) => {
	const classMap: Record<string, string> = {
		discount: 'type-discount',
		rate: 'type-rate',
		daily: 'type-daily',
		service: 'type-service',
		special: 'type-special'
	};
	return classMap[type] || '';
};

const getCouponTypeLabel = (type: string) => {
	const labelMap: Record<string, string> = {
		discount: '满减券',
		rate: '折扣券',
		daily: '日租抵扣',
		service: '服务费减免',
		special: '特殊券'
	};
	return labelMap[type] || '优惠券';
};

onReachBottom(() => {
	if (loadMoreStatus.value === 'more') {
		loadCouponData(true);
	}
});
</script>

<style scoped lang="scss">
.load-status {
	padding: 24rpx 0;
	text-align: center;
	font-size: 28rpx;
	color: var(--dd-text-secondary);
}

.coupon-mall {
	min-height: 100vh;
	background-color: var(--dd-bg);
}

// Banner区域
.banner-section {
	width: 100%;
	height: 320rpx;
	background-color: var(--dd-surface);
}

.banner-swiper {
	width: 100%;
	height: 100%;
}

.banner-image {
	width: 100%;
	height: 100%;
}


// 快捷入口
.quick-entry {
	display: flex;
	justify-content: space-around;
	padding: $uni-spacing-xl $uni-spacing-lg;
	background-color: var(--dd-surface);
	margin: 0 $uni-spacing-lg $uni-spacing-lg;
	border-radius: $uni-radius-lg;
	box-shadow: var(--dd-shadow-card);
}

.entry-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: $uni-spacing-md;
	transition: all 0.2s ease;

	&:active {
		transform: scale(0.95);
		opacity: 0.8;
	}
}

.entry-text {
	font-size: $uni-font-size-sm;
	color: var(--dd-ink);
}

// 分类导航
.category-nav {
	white-space: nowrap;
	padding: $uni-spacing-lg $uni-spacing-lg $uni-spacing-lg 0;
	background-color: var(--dd-surface);
	margin-bottom: $uni-spacing-lg;
}

.category-item {
	display: inline-block;
	padding: $uni-spacing-md $uni-spacing-xl;
	margin-left: $uni-spacing-lg;
	border: 1px solid transparent;
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
	border-radius: $uni-radius-btn;
	transition: all 0.3s ease;

	&.active {
		background-color: var(--dd-teal-50);
		border-color: var(--dd-nav);
		color: var(--dd-nav);
		font-weight: 500;
	}
}

// 热门推荐区
.hot-section {
	margin-bottom: $uni-spacing-lg;
}

.section-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	padding: $uni-spacing-lg;
}

.header-left {
	display: flex;
	align-items: center;
	gap: $uni-spacing-md;
}

.section-title {
	font-size: $uni-font-size-lg;
	font-weight: bold;
	color: var(--dd-ink);
}

.hot-scroll {
	white-space: nowrap;
}

.hot-list {
	display: inline-flex;
	gap: $uni-spacing-lg;
	padding: 0 $uni-spacing-lg $uni-spacing-lg;
}

.hot-coupon-card {
	position: relative;
	width: 280rpx;
	padding: $uni-spacing-xl $uni-spacing-lg;
	background: var(--dd-surface);
	border-radius: $uni-radius-lg;
	display: inline-flex;
	flex-direction: column;
	align-items: center;
	gap: $uni-spacing-md;
	box-shadow: var(--dd-shadow-card);
	transition: all 0.3s ease;

	&:active {
		transform: scale(0.98);
	}
}

.coupon-badge {
	position: absolute;
	top: $uni-spacing-md;
	right: $uni-spacing-md;
	padding: $uni-spacing-xs $uni-spacing-md;
	background-color: var(--dd-danger);
	color: var(--dd-surface);
	font-size: $uni-font-size-xs;
	border-radius: $uni-radius-btn;
}

.coupon-amount {
	display: flex;
	align-items: baseline;
	color: var(--dd-orange-700);
}

.amount-symbol {
	font-size: $uni-font-size-lg;
	font-weight: bold;
}

.amount-value {
	font-size: 56rpx;
	font-weight: bold;
	font-family: 'DIN Alternate', sans-serif;
}

.coupon-name {
	font-size: $uni-font-size-base;
	color: var(--dd-ink);
	text-align: center;
}

.coupon-condition {
	font-size: $uni-font-size-sm;
	color: var(--dd-text-secondary);
	text-align: center;
}

.coupon-action {
	margin-top: $uni-spacing-md;
	padding: $uni-spacing-md $uni-spacing-xl;
	background-color: var(--dd-action-primary);
	color: var(--dd-action-primary-text);
	font-size: $uni-font-size-sm;
	border-radius: $uni-radius-btn;
	transition: all 0.2s ease;

	&:active {
		opacity: 0.8;
	}
}
.coupon-action:not([disabled]):hover,
.coupon-action:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.action-price {
	color: var(--dd-surface);
}

// 优惠券列表
.coupon-list {
	padding: 0 $uni-spacing-lg $uni-spacing-lg;
}

.coupon-item {
	position: relative;
	display: flex;
	background-color: var(--dd-surface);
	border-radius: $uni-radius-lg;
	margin-bottom: $uni-spacing-lg;
	overflow: hidden;
	box-shadow: var(--dd-shadow-card);
	transition: all 0.3s ease;

	&:active {
		transform: scale(0.99);
	}
}

.coupon-left {
	width: 200rpx;
	padding: $uni-spacing-xl $uni-spacing-lg;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: $uni-spacing-md;
	position: relative;

	&::after {
		content: '';
		position: absolute;
		right: 0;
		top: 50%;
		transform: translateY(-50%);
		width: 2rpx;
		height: 80%;
		background: linear-gradient(to bottom, transparent 0%, transparent 45%, var(--dd-line-soft) 45%, var(--dd-line-soft) 55%, transparent 55%, transparent 100%);
		background-size: 2rpx 20rpx;
	}

	&.type-discount {
		background: var(--dd-orange-100);
	}

	&.type-rate {
		background: var(--dd-teal-100);
	}

	&.type-daily {
		background: var(--dd-warning-soft);
	}

	&.type-service {
		background: var(--dd-success-soft);
	}

	&.type-special {
		background: var(--dd-teal-50);
	}
}

.coupon-amount-large {
	display: flex;
	align-items: baseline;
	color: var(--dd-danger);

	.amount-symbol {
		font-size: $uni-font-size-lg;
		font-weight: bold;
	}

	.amount-value {
		font-size: 64rpx;
		font-weight: bold;
		font-family: 'DIN Alternate', sans-serif;
	}
}

.coupon-type-label {
	font-size: $uni-font-size-sm;
	color: var(--dd-text-secondary);
}

.coupon-right {
	flex: 1;
	padding: $uni-spacing-lg;
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-md;
}

.coupon-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
}

.coupon-name {
	font-size: $uni-font-size-md;
	font-weight: 500;
	color: var(--dd-ink);
	flex: 1;
}

.coupon-tags {
	display: flex;
	gap: $uni-spacing-sm;
	flex-shrink: 0;
}

.tag {
	padding: 4rpx $uni-spacing-md;
	font-size: $uni-font-size-xs;
	color: var(--dd-danger);
	background-color: var(--dd-danger-soft);
	border-radius: $uni-radius-xs;

	&.vip {
		color: var(--dd-warning);
		background-color: var(--dd-warning-soft);
	}

	&.hot {
		color: var(--dd-orange-700);
		background-color: var(--dd-orange-100);
	}
}

.coupon-info {
	font-size: $uni-font-size-sm;
	color: var(--dd-text-secondary);
}

.coupon-scope {
	font-size: $uni-font-size-sm;
	color: var(--dd-text-muted);
}

.coupon-footer {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-top: $uni-spacing-sm;
}

.coupon-validity {
	display: flex;
	align-items: center;
	gap: $uni-spacing-sm;
}

.validity-text {
	font-size: $uni-font-size-sm;
	color: var(--dd-text-muted);
}

.coupon-stock {
	font-size: $uni-font-size-sm;
	color: var(--dd-orange-700);
}

.coupon-action-btn {
	position: absolute;
	right: $uni-spacing-lg;
	bottom: $uni-spacing-lg;
	padding: $uni-spacing-md $uni-spacing-lg;
	background-color: var(--dd-line-soft);
	border-radius: $uni-radius-btn;
	font-size: $uni-font-size-sm;
	color: var(--dd-text-secondary);
	transition: all 0.2s ease;

	&:active {
		background-color: var(--dd-line);
	}

	&.available {
		background-color: var(--dd-action-primary);
		color: var(--dd-action-primary-text);
		font-weight: 500;
		&:not([disabled]):hover,
		&:not([disabled]):active {
			color: var(--dd-action-primary-interactive-text);
			background: var(--dd-orange-700);
		}
	}
}

.vi-icon { width: 44rpx; height: 44rpx; flex-shrink: 0; }
</style>
