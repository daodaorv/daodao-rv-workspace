<template>
	<view class="order-list-page" :style="navigationStyle">
		<!-- 自定义导航栏 -->
		<view class="custom-navbar" v-if="!nativeNavigation">
			<view class="navbar-content">
				<view class="nav-back" @tap="goBack">
					<u-icon name="arrow-left" size="20" color="#333"></u-icon>
				</view>
				<text class="nav-title">我的订单</text>
				<view class="nav-placeholder"></view>
			</view>
		</view>

		<!-- 头部导航 (Sticky) -->
		<view class="header-sticky">
			<!-- 状态标签栏 -->
			<view class="status-tabs">
				<scroll-view scroll-x class="tabs-scroll" :show-scrollbar="false">
					<view class="tabs-wrapper">
						<view 
							v-for="(item, index) in statusList" 
							:key="index"
							class="tab-item"
							:class="{ active: currentStatus === item.value }"
							@tap="switchStatus(item.value)"
						>
							<text>{{ item.label }}</text>
							<view v-if="currentStatus === item.value" class="active-line"></view>
						</view>
					</view>
				</scroll-view>
			</view>
		</view>

		<!-- 订单列表 -->
		<scroll-view 
			scroll-y 
			class="list-scroll"
			@scrolltolower="loadMore"
			refresher-enabled
			:refresher-triggered="refreshing"
			@refresherrefresh="onRefresh"
		>
			<view class="list-container">
				<view 
					v-for="order in orders" 
					:key="order.id"
					class="order-card"
					:class="order.cancellationRequestStatus === 'pending' ? 'status-cancellation-review' : `status-${normalizeStatus(order.status)}`"
					@tap="goToDetail(order)"
				>
					<!-- 左侧状态条 -->
					<view class="status-bar"></view>
					
					<view class="card-content">
						<!-- 头部：车辆信息 & 状态 -->
						<view class="card-header">
							<text class="vehicle-name">{{ order.isSpecialOffer ? '特惠 · ' : '' }}{{ order.vehicleName }}</text>
							<text class="status-text">
								{{ order.cancellationRequestStatus === 'pending' ? '取消待审核' : order.statusText }}
							</text>
						</view>
						
						<!-- 中部：图文详情 -->
						<view class="card-body">
							<image class="vehicle-img" :src="order.vehicleImage" mode="aspectFill"></image>
							<view class="info-box">
								<view class="info-row">
									<u-icon name="clock" size="14" color="#86909C"></u-icon>
									<text class="info-text">
										{{ formatDate(order.pickupTime) }} - {{ formatDate(order.returnTime) }}
									</text>
								</view>
								<view class="info-row">
									<u-icon name="map-fill" size="14" color="#86909C"></u-icon>
									<text class="info-text">{{ order.pickupStoreName }}</text>
								</view>
								<view class="price-row">
									<text class="label">总价</text>
									<text class="amount">¥{{ order.totalAmount }}</text>
								</view>
							</view>
						</view>

						<view
							v-if="order.paymentReviewSummary"
							class="review-banner"
							:class="`tone-${order.paymentReviewSummary.tone}`"
						>
							<text class="review-banner-title">{{ order.paymentReviewSummary.title }}</text>
							<text v-if="order.paymentReviewSummary.remark" class="review-banner-remark">
								审核意见：{{ order.paymentReviewSummary.remark }}
							</text>
						</view>
						
						<!-- 底部：操作按钮 -->
						<view class="card-footer" v-if="getOrderActions(order).length > 0">
							<view 
								v-for="(action, idx) in getOrderActions(order)"
								:key="idx"
								class="action-btn"
								:class="{ primary: action.primary }"
								@tap.stop="handleAction(action, order)"
							>
								{{ action.text }}
							</view>
						</view>
					</view>
				</view>

				<!-- 空状态 -->
				<view v-if="!loading && orders.length === 0" class="empty-state">
					<u-icon name="order" size="64" color="#E5E6EB"></u-icon>
					<text class="empty-text">暂无相关订单</text>
				</view>
				
				<!-- 加载更多 -->
				<view v-if="loading" class="loading-more">
					<u-loading-icon mode="circle" color="#999"></u-loading-icon>
				</view>
			</view>
		</scroll-view>
	</view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import { logger } from '@/utils/logger';
import { ref } from 'vue';
import dayjs from 'dayjs';
import { onLoad, onReady, onShow } from '@dcloudio/uni-app';
import { specialOrderIdentity } from '@/utils/special-offer';
import { rebookRental } from './rebook-rental';
import { getOrderRatingAction } from './rating-navigation';
import { takeOrderListFilterReset } from '@/utils/order-list-navigation';
import { getUserOrders, cancelOrder, hideOrder, unhideOrder } from '@/api/order';
import { requireLogin, isLoggedIn, buildRedirectUrl } from '@/utils/auth';
import { getStatusName, normalizeStatus, canPayOrder, canCancelOrder, isOrderInProgress } from '@/utils/orderStatus';
import { buildTransferProofRetryUrl, getTransferProofReviewSummary } from './payment-review';

const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

const statusList = [
	{ label: '全部', value: 'all' },
	{ label: '待支付', value: 'pending' },
	{ label: '已支付', value: 'paid' },
	{ label: '待取车', value: 'ready' },
	{ label: '使用中', value: 'in_use' },
	{ label: '已完成', value: 'completed' },
	{ label: '已取消', value: 'cancelled' },
	{ label: '已隐藏', value: 'hidden' }
];

const hideableOrderStatuses = new Set(['completed', 'cancelled', 'refunded']);

const currentStatus = ref('all');
const refreshing = ref(false);
const loading = ref(false);
const orders = ref<any[]>([]);
const page = ref(1);
const pageSize = 20;
const hasMore = ref(true);
let firstShowSeen = false;


const goBack = () => {
	uni.navigateBack();
};

const loadOrders = async (append = false) => {
	// 检查登录状态
	if (!isLoggedIn()) {
		orders.value = [];
		page.value = 1;
		hasMore.value = false;
		return;
	}

	if (!append) {
		page.value = 1;
		hasMore.value = true;
	}

	loading.value = true;
	try {
		const params: any = {
			page: page.value,
			limit: pageSize,
			visibility: currentStatus.value === 'hidden' ? 'hidden' : 'visible'
		};
		if (!['all', 'hidden'].includes(currentStatus.value)) {
			params.status = normalizeStatus(currentStatus.value);
		}

		const res: any = await getUserOrders(params);
		const list = Array.isArray(res?.orders) ? res.orders : (Array.isArray(res?.list) ? res.list : []);
		const nextOrders = list.map((order: any) => ({
				id: order.id,
				...specialOrderIdentity(order),
				orderNo: order.orderNo || order.order_no,
				customerHiddenAt: order.customerHiddenAt ?? null,
				cancellationRequestStatus: order.cancellationRequestStatus ?? null,
				vehicleName: order.vehicle?.name || '未知车辆',
				vehicleImage: order.vehicle?.images?.[0] || '/static/logo.png',
				status: typeof order.status === 'string' ? order.status : order.status?.code,
				statusText: getStatusName(typeof order.status === 'string' ? order.status : order.status?.code),
				pickupTime: order.pickupTime || order.startDate,
				returnTime: order.returnTime || order.endDate,
				pickupStoreName: order.pickupStore?.name || '未知门店',
				totalAmount: order.actualAmount ?? order.totalAmount ?? 0,
				vehicleId: order.vehicleId || order.vehicle?.id || '',
				hasRated: order.hasRated,
				ratingId: order.ratingId ?? null,
				storePhone: order.pickupStore?.phone || '',
				paymentSummary: order.paymentSummary ?? null,
				transferProofSubmitted: Boolean(order.transferProofSubmitted),
				latestTransferProofReviewStatus: order.latestTransferProofReviewStatus ?? null,
				latestTransferProofReviewRemark: order.latestTransferProofReviewRemark ?? null,
				paymentReviewSummary: getTransferProofReviewSummary(order)
			}));
		orders.value = append ? orders.value.concat(nextOrders) : nextOrders;

		const pagination = res?.pagination;
		if (pagination && typeof pagination.current === 'number' && typeof pagination.pages === 'number') {
			hasMore.value = pagination.current < pagination.pages;
		} else {
			hasMore.value = list.length >= pageSize;
		}
	} catch (error) {
		if (append) {
			page.value = Math.max(1, page.value - 1);
		}
		logger.error('加载订单列表失败:', error);
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
	} finally {
		loading.value = false;
		refreshing.value = false;
	}
};

const switchStatus = (status: string) => {
	currentStatus.value = status;
	loadOrders();
};

const onRefresh = () => {
	refreshing.value = true;
	loadOrders();
};

const loadMore = async () => {
	if (loading.value || !hasMore.value) {
		return;
	}

	page.value += 1;
	await loadOrders(true);
};

const formatDate = (dateStr: string) => {
	return dayjs(dateStr).format('MM月DD日 HH:mm');
};

const getOrderActions = (order: any) => {
	const status = order.status;
	const paymentReviewSummary = order.paymentReviewSummary;
	const normalizedStatus = normalizeStatus(status);

	if (order.customerHiddenAt) {
		return [{ text: '恢复记录', primary: false, code: 'unhide' }];
	}

	if (hideableOrderStatuses.has(normalizedStatus)) {
		const actions = [{ text: '隐藏记录', primary: false, code: 'hide' }];
		if (normalizedStatus === 'completed') {
			const ratingAction = getOrderRatingAction(order);
			if (ratingAction) actions.push({ text: ratingAction.text, primary: false, code: 'rating' });
			actions.push({ text: '再次预订', primary: true, code: 'rebook' });
		}
		return actions;
	}

	if (order.cancellationRequestStatus === 'pending') return [];

	if (paymentReviewSummary?.actionText && canPayOrder(status)) {
		return [
			{ text: '取消订单', primary: false, code: 'cancel' },
			{ text: paymentReviewSummary.actionText, primary: true, code: 'retry_transfer' }
		];
	}

	// 待支付状态
	if (canPayOrder(status)) {
		return [
			{ text: '取消订单', primary: false, code: 'cancel' },
			{ text: '去支付', primary: true, code: 'pay' }
		];
	}

	// 租赁中状态
	if (isOrderInProgress(status)) {
		if (order.isSpecialOffer) return [{ text: '车辆异常', primary: false, code: 'report' }];
		return [
			{ text: '车辆异常', primary: false, code: 'report' },
			{ text: '续租', primary: true, code: 'renew' }
		];
	}

	return [];
};

// 按钮处理函数
const handleAction = (action: any, order: any) => {
	switch (action.code) {
		case 'pay':
			handlePay(order);
			break;
		case 'retry_transfer':
			handleRetryTransfer(order);
			break;
		case 'cancel':
			handleCancel(order);
			break;
		case 'contact':
			handleContact(order);
			break;
		case 'renew':
			handleRenew(order);
			break;
		case 'report':
			handleReport(order);
			break;
		case 'hide':
			handleHide(order);
			break;
		case 'unhide':
			handleUnhide(order);
			break;
		case 'rebook':
			handleRebook(order);
			break;
		case 'rating': {
			const ratingAction = getOrderRatingAction(order);
			if (ratingAction) uni.navigateTo({ url: ratingAction.url });
			break;
		}
	}
};

// 去支付
const handlePay = (order: any) => {
	if (!canPayOrder(order.status)) return;
	uni.navigateTo({
		url: `/pages/order/pay?orderNo=${order.orderNo}&amount=${order.totalAmount}`
	});
};

const handleRetryTransfer = (order: any) => {
	if (!canPayOrder(order.status)) return;
	uni.navigateTo({
		url: buildTransferProofRetryUrl(order)
	});
};

// 取消订单
const handleCancel = async (order: any) => {
	if (!canCancelOrder(order.status)) return;
	try {
		const res = await uni.showModal({
			title: '确认取消',
			content: order.isSpecialOffer
				? '未付款取消将释放车辆。已付款后主动取消将扣留套餐费，已付增选收费原路退回。确定提交取消申请吗？'
				: '确定要取消该订单吗？',
			confirmText: '确认取消',
			cancelText: '我再想想'
		});

		if (res.confirm && canCancelOrder(order.status)) {
			const result = await cancelOrder(order.id);
			uni.showToast({ title: result.cancellationRequestStatus === 'pending' ? '已提交取消申请' : '订单已取消', icon: 'success' });

			// 刷新列表
			await loadOrders();
		}
	} catch (error) {
		logger.error('取消订单失败', error);
		uni.showToast({ title: '取消订单失败，请重试', icon: 'none' });
	}
};

// 联系门店
const handleContact = (order: any) => {
	if (!order.storePhone) {
		uni.showToast({ title: '暂无门店电话', icon: 'none' });
		return;
	}

	uni.makePhoneCall({
		phoneNumber: order.storePhone,
		fail: () => {
			uni.showToast({ title: '拨号失败', icon: 'none' });
		}
	});
};

// 续租
const handleRenew = (order: any) => {
	if (order.isSpecialOffer || !isOrderInProgress(order.status)) return;
	uni.navigateTo({
		url: `/pages/order/renewal?orderNo=${order.orderNo}`
	});
};

// 车辆异常
const handleReport = (order: any) => {
	if (!isOrderInProgress(order.status)) return;
	uni.navigateTo({
		url: `/pages/order/report?orderId=${order.id}&orderNo=${order.orderNo}`
	});
};

const handleHide = async (order: any) => {
	try {
		const res = await uni.showModal({
			title: '隐藏记录',
			content: '隐藏只会从默认列表移出，不会删除交易记录、支付记录或履约凭证，可在“已隐藏”中恢复。',
			confirmText: '确认隐藏',
			cancelText: '取消'
		});

		if (res.confirm) {
			await hideOrder(order.id);
			uni.showToast({ title: '记录已隐藏', icon: 'success' });
			await loadOrders();
		}
	} catch (error) {
		logger.error('隐藏订单记录失败:', error);
		uni.showToast({ title: '隐藏失败', icon: 'none' });
	}
};

const handleUnhide = async (order: any) => {
	try {
		const res = await uni.showModal({
			title: '恢复记录',
			content: '恢复后将在默认订单列表重新显示，交易、支付和履约凭证保持不变。',
			confirmText: '确认恢复',
			cancelText: '取消'
		});

		if (res.confirm) {
			await unhideOrder(order.id);
			uni.showToast({ title: '记录已恢复', icon: 'success' });
			await loadOrders();
		}
	} catch (error) {
		logger.error('恢复订单记录失败:', error);
		uni.showToast({ title: '恢复失败', icon: 'none' });
	}
};

// 再次预订
const handleRebook = rebookRental;

const goToDetail = (order: any) => {
	uni.navigateTo({
		url: `/pages/order/detail?id=${order.id}`
	});
};

// 页面加载时检查登录状态
onLoad((options) => {
	currentStatus.value = statusList.find((item) => item.value === options?.status)?.value ?? 'all';

	if (isLoggedIn()) void loadOrders();
});

onReady(() => {
	if (!isLoggedIn()) {
		requireLogin(buildRedirectUrl('/pages/order/list', { status: currentStatus.value }));
	}
});

// 页面显示时检查登录状态（从登录页返回时）
onShow(() => {
	if (takeOrderListFilterReset()) currentStatus.value = 'all';
	if (!firstShowSeen) {
		firstShowSeen = true;
		return;
	}
	if (!isLoggedIn()) return;
	void loadOrders();
});
</script>

<style scoped lang="scss">
.order-list-page {
	height: calc(100vh - var(--window-top, 0px));
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.custom-navbar {
	background-color: #FFFFFF;
	flex-shrink: 0;
	padding-top: var(--navigation-top);
	width: 100%;
	z-index: 100;
	border-bottom: 1rpx solid $uni-border-color-light;
}

.navbar-content {
	min-height: var(--navigation-row);
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-inline: max(16rpx, var(--navigation-left)) max(16rpx, var(--navigation-right));
}

.nav-back {
	min-width: 44px;
	min-height: 44px;
	display: flex;
	align-items: center;
}

.nav-title {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.nav-placeholder {
	width: 40rpx;
}

.header-sticky {
	flex-shrink: 0;
	width: 100%;
	z-index: 99;
	background-color: #FFFFFF;
	box-shadow: 0 2rpx 8rpx rgba(0,0,0,0.03);
}

.status-tabs {
	height: max(88rpx, 44px);
}

.tabs-scroll {
	white-space: nowrap;
	width: 100%;
	height: 100%;
}

.tabs-wrapper {
	display: inline-flex;
	width: max-content;
	white-space: nowrap;
	height: 100%;
	padding: 0 24rpx;
}

.tab-item {
	flex: 0 0 auto;
	line-height: 1.35;
	position: relative;
	padding: 0 32rpx;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 28rpx;
	color: $uni-text-color-secondary;
	white-space: nowrap;
	transition: color 0.3s;
	
	&.active {
		color: $uni-color-primary;
		font-weight: 600;
	}
}

.active-line {
	position: absolute;
	bottom: 0;
	left: 50%;
	transform: translateX(-50%);
	width: 32rpx;
	height: 6rpx;
	background-color: $uni-color-primary;
	border-radius: 3rpx;
}

.list-scroll {
	flex: 1;
	height: 0;
}

.list-container {
	padding: 24rpx 32rpx;
}

.order-card {
	--order-status-ink: #{$dd-text-secondary};
	--order-status-background: #{$dd-line-soft};
	--order-status-marker: var(--order-status-ink);
	background-color: $uni-bg-color-card;
	border: 1px solid $uni-border-color;
	border-radius: 24rpx;
	overflow: hidden;
	box-shadow: $uni-shadow-card;
	margin-bottom: 24rpx;
	display: flex;
	position: relative;
	transition: transform 0.2s;
	
	&:active {
		transform: scale(0.99);
	}
}

.status-pending {
	--order-status-ink: #{$dd-ink};
	--order-status-background: #{$dd-orange-100};
	--order-status-marker: #{$dd-orange-600};
}

.status-paid,
.status-confirmed,
.status-ready,
.status-in_use {
	--order-status-ink: #{$dd-teal-700};
	--order-status-background: #{$dd-teal-100};
}

.status-suspended,
.status-settled_pending_payment,
.status-cancellation-review {
	--order-status-ink: #{$dd-warning};
	--order-status-background: #{$dd-warning-soft};
}

.status-bar {
	width: 6rpx;
	background-color: var(--order-status-marker);
	flex-shrink: 0;
}

.card-content {
	flex: 1;
	min-width: 0;
	padding: 24rpx;
	display: flex;
	flex-direction: column;
}

.card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 12rpx;
	margin-bottom: 20rpx;
}

.vehicle-name {
	font-size: 30rpx;
	font-weight: bold;
	color: $uni-text-color;
	overflow-wrap: anywhere;
}

.status-text {
	flex-shrink: 0;
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
	background: var(--order-status-background);
	color: var(--order-status-ink);
	font-size: $uni-font-size-sm;
	font-weight: 600;
}

.card-body {
	display: flex;
	gap: 24rpx;
	margin-bottom: 20rpx;
}

.vehicle-img {
	width: 160rpx;
	height: 120rpx;
	border-radius: 12rpx;
	background-color: $uni-bg-color-grey;
	flex-shrink: 0;
}

.info-box {
	flex: 1;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
}

.info-row {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.info-text {
	font-size: 24rpx;
	color: $uni-text-color-secondary;
}

.price-row {
	display: flex;
	align-items: baseline;
	justify-content: flex-end;
	margin-top: 8rpx;
}

.label {
	font-size: 22rpx;
	color: $uni-text-color-secondary;
	margin-right: 8rpx;
}

.amount {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-color-primary;
	font-family: 'DIN Alternate', sans-serif;
}

.card-footer {
	display: flex;
	justify-content: flex-end;
	gap: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid $uni-border-color-light;
}

.review-banner {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	margin-bottom: 20rpx;
	padding: 18rpx 20rpx;
	border-radius: 16rpx;
	background: $dd-teal-50;

	&.tone-success {
		background: $dd-success-soft;
	}

	&.tone-warning {
		background: $dd-danger-soft;
	}
}

.review-banner-title {
	font-size: 24rpx;
	font-weight: 600;
	color: $uni-text-color;
}

.review-banner-remark {
	font-size: 22rpx;
	line-height: 1.6;
	color: $uni-text-color-secondary;
}

.action-btn {
	min-width: 144rpx;
	padding: 0 28rpx;
	height: 88rpx;
	line-height: 86rpx;
	box-sizing: border-box;
	text-align: center;
	border-radius: $uni-radius-btn;
	font-size: 26rpx;
	color: $uni-text-color;
	border: 1rpx solid $uni-border-color;
	transition: all 0.3s ease;

	&.primary {
		color: var(--dd-action-primary-text);
		background: $uni-color-primary;
		border-color: $uni-color-primary;
		font-weight: 600;
		&:not([disabled]):hover,
		&:not([disabled]):active {
			color: var(--dd-action-primary-interactive-text);
			background: var(--dd-orange-700);
		}
	}

	&:active {
		transform: scale(0.98);
	}
}

.empty-state {
	padding: 120rpx 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 32rpx;
}

.empty-text {
	font-size: 28rpx;
	color: $uni-text-color-secondary;
}

.loading-more {
	padding: 32rpx 0;
	display: flex;
	justify-content: center;
}
</style>
