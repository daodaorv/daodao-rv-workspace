<template>
	<view class="select-coupon-page">
		<!-- 顶部提示 -->
		<view class="tip-section">
			<u-icon name="info-circle-fill" size="16" color="#FF9F29"></u-icon>
			<text class="tip-text">选择适用于本订单的优惠券</text>
		</view>

		<!-- 订单金额信息 -->
		<view class="order-info">
			<text class="info-label">订单金额</text>
			<text class="info-value">¥{{ orderAmount }}</text>
		</view>

		<!-- 智能推荐 -->
		<view v-if="recommendedCoupon" class="recommend-section">
			<view class="recommend-header">
				<u-icon name="star-fill" size="18" color="#FF9F29"></u-icon>
				<text class="recommend-title">智能推荐</text>
				<text class="recommend-subtitle">为您推荐最优惠券</text>
			</view>
			<view
				class="recommend-card"
				:class="{ 'selected': selectedCouponId === recommendedCoupon.id }"
				@tap="selectCoupon(recommendedCoupon)"
			>
				<view class="recommend-badge">推荐</view>
				<view class="coupon-left">
					<view class="coupon-amount">
						<text v-if="recommendedCoupon.couponKind !== 'daily_rental_day'" class="amount-symbol">¥</text>
						<text class="amount-value">{{ recommendedCoupon.couponKind === 'daily_rental_day' ? (getRentalCouponDays(recommendedCoupon) + '天') : recommendedCoupon.amount }}</text>
					</view>
					<text class="coupon-condition">{{ recommendedCoupon.couponKind === 'daily_rental_day' ? '按租赁日抵扣' : ('满' + recommendedCoupon.minAmount + '元可用') }}</text>
				</view>
				<view class="coupon-right">
					<text class="coupon-name">{{ recommendedCoupon.name }}</text>
					<text class="coupon-desc">{{ recommendedCoupon.description }}</text>
					<text class="coupon-scope">适用：{{ getCouponScopeLabel(recommendedCoupon) }}</text>
					<view class="recommend-reason">
						<u-icon name="info" size="14" color="#52C41A"></u-icon>
						<text class="reason-text">{{ recommendedCoupon.recommendReason }}</text>
					</view>
				</view>
				<view class="coupon-check">
					<u-icon
						:name="selectedCouponId === recommendedCoupon.id ? 'checkmark-circle' : 'checkmark-circle'"
						size="24"
						:color="selectedCouponId === recommendedCoupon.id ? '#FF9F29' : '#DDD'">
					</u-icon>
				</view>
			</view>
		</view>

		<!-- 可用优惠券列表 -->
		<view class="coupon-section">
			<view class="section-title">可用优惠券 ({{ availableCoupons.length }})</view>
			<view v-if="availableCoupons.length === 0" class="empty-state">
				<u-icon name="gift" size="60" color="#DDD"></u-icon>
				<text class="empty-text">暂无可用优惠券</text>
				<button class="go-mall-btn" @tap="goToCouponMall">去领券</button>
			</view>
			<view v-else class="coupon-list">
				<view
					v-for="coupon in availableCoupons"
					:key="coupon.id"
					class="coupon-card"
					:class="{ 'selected': selectedCouponId === coupon.id }"
					@tap="selectCoupon(coupon)"
				>
					<view class="coupon-left">
						<view class="coupon-amount">
							<text v-if="coupon.couponKind !== 'daily_rental_day'" class="amount-symbol">¥</text>
							<text class="amount-value">{{ coupon.couponKind === 'daily_rental_day' ? (getRentalCouponDays(coupon) + '天') : coupon.amount }}</text>
						</view>
						<text class="coupon-condition">{{ coupon.couponKind === 'daily_rental_day' ? '按租赁日抵扣' : ('满' + coupon.minAmount + '元可用') }}</text>
					</view>
					<view class="coupon-right">
						<text class="coupon-name">{{ coupon.name }}</text>
						<text class="coupon-desc">{{ coupon.description }}</text>
						<text class="coupon-scope">适用：{{ getCouponScopeLabel(coupon) }}</text>
						<text class="coupon-time">有效期至 {{ formatDate(coupon.validTo) }}</text>
					</view>
					<view class="coupon-check">
						<u-icon
							:name="selectedCouponId === coupon.id ? 'checkmark-circle' : 'checkmark-circle'"
							size="24"
							:color="selectedCouponId === coupon.id ? '#FF9F29' : '#DDD'">
						</u-icon>
					</view>
				</view>
			</view>
		</view>

		<!-- 不可用优惠券列表 -->
		<view v-if="unavailableCoupons.length > 0" class="coupon-section">
			<view class="section-title">不可用优惠券 ({{ unavailableCoupons.length }})</view>
			<view class="coupon-list">
				<view
					v-for="coupon in unavailableCoupons"
					:key="coupon.id"
					class="coupon-card disabled"
				>
					<view class="coupon-left">
						<view class="coupon-amount">
							<text v-if="coupon.couponKind !== 'daily_rental_day'" class="amount-symbol">¥</text>
							<text class="amount-value">{{ coupon.couponKind === 'daily_rental_day' ? (getRentalCouponDays(coupon) + '天') : coupon.amount }}</text>
						</view>
						<text class="coupon-condition">{{ coupon.couponKind === 'daily_rental_day' ? '按租赁日抵扣' : ('满' + coupon.minAmount + '元可用') }}</text>
					</view>
					<view class="coupon-right">
						<text class="coupon-name">{{ coupon.name }}</text>
						<text class="coupon-desc">{{ coupon.description }}</text>
						<text class="coupon-scope">适用：{{ getCouponScopeLabel(coupon) }}</text>
						<text class="coupon-reason">{{ coupon.unavailableReason }}</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<button class="cancel-btn" @tap="handleCancel">不使用优惠券</button>
			<button class="confirm-btn" @tap="handleConfirm" :disabled="!selectedCouponId">确定</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger';
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getMyCoupons } from '@/api/coupon';
import { getApplicableRentalCouponDays, type CouponProductType, type UserCouponItem } from '@/utils/coupon';

interface SelectableCoupon extends UserCouponItem {
	unavailableReason?: string;
	recommendReason?: string;
}

const orderAmount = ref(0);
const orderRentalDays = ref<number | null>(null);
const selectedCouponId = ref('');
const productType = ref<CouponProductType>('vehicle');
const allCoupons = ref<SelectableCoupon[]>([]);

const productTypeLabels: Record<CouponProductType, string> = {
	vehicle: '房车租赁订单',
	campsite: '营地预订订单',
	tour: '旅游线路订单',
	'special-offer': '特惠套餐订单'
};

const getCouponScopeLabel = (coupon: SelectableCoupon) => {
	if (coupon.scope) return coupon.scope;
	if (Array.isArray(coupon.applicableProducts) && coupon.applicableProducts.length > 0) {
		return coupon.applicableProducts.map((key) => productTypeLabels[key] || key).join('、');
	}
	return '全品类';
};

const buildScopeReason = (coupon: SelectableCoupon) => {
	const scopeLabel = getCouponScopeLabel(coupon);
	return scopeLabel ? `仅限${scopeLabel}` : '优惠券适用范围不匹配';
};

const isCouponApplicable = (coupon: SelectableCoupon) => {
	if (!Array.isArray(coupon.applicableProducts) || coupon.applicableProducts.length === 0) {
		return true;
	}
	return coupon.applicableProducts.includes(productType.value);
};

const getRentalCouponDays = (coupon: SelectableCoupon) => {
	if (productType.value !== 'vehicle') return 0;
	return getApplicableRentalCouponDays(orderRentalDays.value ?? Number.MAX_SAFE_INTEGER, coupon.usableDays, coupon.remainingUnits);
};

const getUnavailableReason = (coupon: SelectableCoupon) => {
	if (coupon.couponKind !== 'daily_rental_day' && orderAmount.value < coupon.minAmount) {
		return `订单金额需满${coupon.minAmount}元`;
	}
	if (coupon.status !== 'available') {
		return '优惠券已使用或过期';
	}
	if (!isCouponApplicable(coupon)) {
		return buildScopeReason(coupon);
	}
	if (coupon.couponKind === 'daily_rental_day' && getRentalCouponDays(coupon) <= 0) return '暂无可抵扣租赁日';
	return '';
};

const availableCoupons = computed(() => {
	return allCoupons.value.filter((coupon) => !getUnavailableReason(coupon));
});

const recommendedCoupon = computed(() => {
	if (availableCoupons.value.length === 0 || orderAmount.value <= 0) return null;

	const couponsWithScore = availableCoupons.value.filter(coupon => coupon.couponKind !== 'daily_rental_day').map((coupon) => {
		const discountAmount = coupon.amount;
		const discountRate = (discountAmount / orderAmount.value) * 100;
		const thresholdDiff = orderAmount.value - coupon.minAmount;
		const score = discountAmount * 0.6 + discountRate * 0.3 + (thresholdDiff > 0 ? 100 / (thresholdDiff + 1) : 0) * 0.1;

		let recommendReason = '';
		if (discountRate >= 20) {
			recommendReason = `优惠力度最大，可省${discountAmount}元`;
		} else if (thresholdDiff < 100) {
			recommendReason = `刚好满足使用条件，可省${discountAmount}元`;
		} else {
			recommendReason = `性价比最高，可省${discountAmount}元`;
		}

		return {
			...coupon,
			recommendReason,
			score
		};
		});

	couponsWithScore.sort((a, b) => b.score - a.score);
	return couponsWithScore[0];
});

const unavailableCoupons = computed(() => {
	return allCoupons.value
		.map((coupon) => ({
			...coupon,
			unavailableReason: getUnavailableReason(coupon)
		}))
		.filter((coupon) => Boolean(coupon.unavailableReason));
});

onLoad((options: any) => {
	if (options.amount) {
		const parsedAmount = Number.parseFloat(options.amount);
		orderAmount.value = Number.isFinite(parsedAmount) ? parsedAmount : 0;
	}
	if (options.selectedId) {
		selectedCouponId.value = String(options.selectedId);
	}
	if (options.productType && ['vehicle', 'campsite', 'tour', 'special-offer'].includes(options.productType)) {
		productType.value = options.productType;
	}
	if (options.rentalDays != null && /^\d+$/.test(String(options.rentalDays))) {
		const days = Number(options.rentalDays);
		if (Number.isSafeInteger(days)) orderRentalDays.value = days;
	}
	loadCoupons();
});

const loadCoupons = async () => {
	try {
		uni.showLoading({ title: '加载中...' });
		const payload = await getMyCoupons({ status: 'unused', page: 1, pageSize: 100 });
		allCoupons.value = Array.isArray(payload.list)
			? payload.list.filter((coupon) => coupon && typeof coupon === 'object' && coupon.id)
			: [];
	} catch (error) {
		logger.error('加载优惠券失败:', error);
		allCoupons.value = [];
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
	} finally {
		uni.hideLoading();
	}
};

const selectCoupon = (coupon: SelectableCoupon) => {
	if (!coupon?.id) {
		return;
	}
	if (selectedCouponId.value === coupon.id) {
		selectedCouponId.value = '';
	} else {
		selectedCouponId.value = coupon.id;
	}
};

const formatDate = (dateStr: string) => {
	const date = new Date(dateStr);
	if (Number.isNaN(date.getTime())) {
		return '以券面时间为准';
	}
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}.${month}.${day}`;
};

const goToCouponMall = () => {
	uni.navigateTo({
		url: '/pages/business/coupon-mall/index'
	});
};

const handleCancel = () => {
	selectedCouponId.value = '';
	uni.$emit('couponSelected', null);
	uni.navigateBack();
};

const handleConfirm = () => {
	if (!selectedCouponId.value) {
		uni.showToast({
			title: '请选择优惠券',
			icon: 'none'
		});
		return;
	}

	const selectedCoupon = availableCoupons.value.find((coupon) => coupon.id === selectedCouponId.value);
	if (!selectedCoupon) {
		uni.showToast({
			title: '优惠券不可用',
			icon: 'none'
		});
		return;
	}

	uni.$emit('couponSelected', selectedCoupon);
	uni.navigateBack();
};
</script>

<style scoped lang="scss">
.select-coupon-page {
	min-height: 100vh;
	background-color: $uni-bg-color;
	padding-bottom: 180rpx;
}

// 顶部提示
.tip-section {
	display: flex;
	align-items: center;
	gap: $uni-spacing-sm;
	padding: $uni-spacing-lg $uni-spacing-lg;
	background-color: rgba(255, 159, 41, 0.08);
	border-bottom: 1rpx solid rgba(255, 159, 41, 0.2);
}

.tip-text {
	font-size: $uni-font-size-sm;
	color: $uni-text-color-secondary;
}

// 订单金额信息
.order-info {
	display: flex;
	justify-content: space-between;
	align-items: center;
	padding: $uni-spacing-lg;
	background-color: $uni-bg-color-card;
	margin-bottom: $uni-spacing-md;
	box-shadow: $uni-shadow-card;
}

.info-label {
	font-size: $uni-font-size-base;
	color: $uni-text-color-secondary;
}

.info-value {
	font-size: 40rpx;
	font-weight: bold;
	color: $uni-color-primary;
	font-family: 'DIN Alternate', sans-serif;
}

// 智能推荐区域
.recommend-section {
	margin: 0 $uni-spacing-lg $uni-spacing-lg;
	padding: $uni-spacing-lg;
	background: linear-gradient(135deg, rgba(255, 159, 41, 0.08) 0%, rgba(255, 184, 77, 0.12) 100%);
	border-radius: $uni-radius-lg;
	border: 2rpx solid rgba(255, 159, 41, 0.2);
}

.recommend-header {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	margin-bottom: $uni-spacing-md;
}

.recommend-title {
	font-size: $uni-font-size-md;
	font-weight: bold;
	color: $uni-color-primary;
}

.recommend-subtitle {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-placeholder;
	margin-left: auto;
}

.recommend-card {
	position: relative;
	display: flex;
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-md;
	overflow: hidden;
	box-shadow: 0 4rpx 12rpx rgba(255, 159, 41, 0.15);
	transition: all 0.3s ease;

	&.selected {
		border: 2rpx solid $uni-color-primary;
		box-shadow: 0 4rpx 16rpx rgba(255, 159, 41, 0.3);
	}
}

.recommend-badge {
	position: absolute;
	top: 0;
	left: 0;
	padding: 6rpx 16rpx;
	background: $uni-color-primary-gradient;
	color: $uni-text-color-inverse;
	font-size: $uni-font-size-xs;
	font-weight: bold;
	border-radius: $uni-radius-md 0 $uni-radius-md 0;
	z-index: 1;
}

.recommend-reason {
	display: flex;
	align-items: center;
	gap: 6rpx;
	margin-top: $uni-spacing-xs;
}

.reason-text {
	font-size: $uni-font-size-xs;
	color: $uni-color-success;
	font-weight: 500;
}

// 优惠券区域
.coupon-section {
	margin-bottom: $uni-spacing-lg;
}

.section-title {
	padding: $uni-spacing-lg $uni-spacing-lg $uni-spacing-md;
	font-size: $uni-font-size-base;
	font-weight: bold;
	color: $uni-text-color;
}

// 空状态
.empty-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 80rpx 0;
	background-color: $uni-bg-color-card;
	margin: 0 $uni-spacing-lg;
	border-radius: $uni-radius-lg;
}

.empty-text {
	font-size: $uni-font-size-base;
	color: $uni-text-color-placeholder;
	margin: $uni-spacing-lg 0 $uni-spacing-xl;
}

.go-mall-btn {
	padding: $uni-spacing-md $uni-spacing-xl;
	background: $uni-color-primary-gradient;
	color: $uni-text-color-inverse;
	border-radius: $uni-radius-btn;
	font-size: $uni-font-size-base;
	font-weight: 500;
	border: none;
	box-shadow: $uni-shadow-glow;
	transition: all 0.2s ease;

	&:active {
		transform: scale(0.98);
		opacity: 0.9;
	}

	&::after {
		border: none;
	}
}

// 优惠券列表
.coupon-list {
	padding: 0 $uni-spacing-lg;
}

.coupon-card {
	display: flex;
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	margin-bottom: $uni-spacing-lg;
	overflow: hidden;
	box-shadow: $uni-shadow-card;
	position: relative;
	transition: all 0.3s ease;

	&.selected {
		border: 2rpx solid $uni-color-primary;
		box-shadow: 0 4rpx 16rpx rgba(255, 159, 41, 0.2);
	}

	&.disabled {
		opacity: 0.5;
	}
}

.coupon-left {
	width: 200rpx;
	background: $uni-color-primary-gradient;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: $uni-spacing-lg $uni-spacing-lg;
	position: relative;

	&::after {
		content: '';
		position: absolute;
		right: -12rpx;
		top: 50%;
		transform: translateY(-50%);
		width: 24rpx;
		height: 24rpx;
		background-color: $uni-bg-color;
		border-radius: 50%;
	}
}

.coupon-amount {
	color: $uni-text-color-inverse;
	display: flex;
	align-items: baseline;
	margin-bottom: $uni-spacing-xs;
}

.amount-symbol {
	font-size: $uni-font-size-base;
	font-weight: 600;
}

.amount-value {
	font-size: 56rpx;
	font-weight: bold;
	font-family: 'DIN Alternate', sans-serif;
}

.coupon-condition {
	color: rgba(255, 255, 255, 0.9);
	font-size: $uni-font-size-xs;
}

.coupon-right {
	flex: 1;
	padding: $uni-spacing-lg;
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-xs;
}

.coupon-name {
	font-size: $uni-font-size-md;
	font-weight: 600;
	color: $uni-text-color;
}

.coupon-desc {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-secondary;
}

.coupon-scope {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-placeholder;
}

.coupon-time {
	font-size: $uni-font-size-xs;
	color: $uni-text-color-placeholder;
	margin-top: $uni-spacing-xs;
}

.coupon-reason {
	font-size: $uni-font-size-xs;
	color: $uni-color-error;
	margin-top: $uni-spacing-xs;
}

.coupon-check {
	position: absolute;
	right: $uni-spacing-lg;
	top: 50%;
	transform: translateY(-50%);
}

// 底部操作栏
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	right: 0;
	display: flex;
	gap: $uni-spacing-lg;
	padding: $uni-spacing-md $uni-spacing-lg;
	padding-bottom: calc(#{$uni-spacing-md} + env(safe-area-inset-bottom));
	background: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 1) 100%);
	backdrop-filter: blur(20rpx);
	border-top: 1rpx solid $uni-border-color-light;
	box-shadow: 0 -4rpx 20rpx rgba(0, 0, 0, 0.05);
	z-index: 100;
}

.cancel-btn {
	flex: 1;
	height: 96rpx;
	line-height: 96rpx;
	font-size: $uni-font-size-md;
	background-color: $uni-bg-color-grey;
	color: $uni-text-color-secondary;
	border-radius: $uni-radius-btn;
	border: none;
	transition: all 0.2s ease;

	&:active {
		background-color: $uni-border-color;
	}

	&::after {
		border: none;
	}
}

.confirm-btn {
	flex: 1;
	height: 96rpx;
	line-height: 96rpx;
	font-size: $uni-font-size-md;
	background: $uni-color-primary-gradient;
	color: $uni-text-color-inverse;
	border-radius: $uni-radius-btn;
	font-weight: 600;
	box-shadow: $uni-shadow-glow;
	border: none;
	transition: all 0.2s ease;

	&:active {
		transform: scale(0.98);
		opacity: 0.9;
	}

	&::after {
		border: none;
	}

	&:disabled {
		opacity: 0.5;
		box-shadow: none;
	}
}
</style>
