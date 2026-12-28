<template>
	<view class="profile-page" :style="navigationStyle">
		<!-- 沉浸式头部背景 -->
		<view class="header-bg"></view>

		<!-- 用户信息区 -->
		<view class="user-section" @tap="handleLogin">
			<image class="profile-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
			<view class="user-row">
				<view class="avatar-box">
					<image
						class="avatar"
						:src="isLogin ? userInfo.avatar : '/static/default-avatar.png'"
						mode="aspectFill"
					></image>
				</view>
				
				<view class="info-box">
					<view class="name-row">
						<text class="nickname">{{ isLogin ? userInfo.nickname : '点击登录/注册' }}</text>
						<u-icon v-if="!isLogin" name="arrow-right" size="14" color="var(--dd-ink)"></u-icon>
					</view>

					<view v-if="isLogin" class="vip-tag">
						<image class="vip-tag-icon" src="/static/icons/crown.png" mode="aspectFit" />
						<text class="vip-text">{{ userInfo.levelName }}</text>
					</view>
					<text class="subtitle">{{ isLogin ? `ID: ${userInfo.id || '未知'}` : '登录后享受更多权益' }}</text>
				</view>
			</view>
			
			<!-- 会员黑卡入口 -->
			<view class="vip-banner" v-if="isLogin" @tap.stop="navigateTo('/pages/business/membership/index')">
				<view class="vip-content">
					<view class="vip-left">
						<image class="vip-banner-icon" src="/static/icons/crown.png" mode="aspectFit" />
						<text class="vip-label">PLUS会员</text>
					</view>
					<view class="vip-right">
						<text class="vip-tip">查看专属权益</text>
						<u-icon name="arrow-right" size="10" color="var(--dd-orange-100)"></u-icon>
					</view>
				</view>
			</view>
		</view>

		<!-- 资产宫格 (Assets Grid) - 仅登录后显示 -->
		<view v-if="isLogin" class="card-container assets-card">
			<view
				class="asset-item"
				v-for="(item, index) in gridMenu"
				:key="index"
				@tap="handleMenuClick(item)"
			>
				<view class="asset-value" :class="{ 'is-amount': item.amount }">
					<template v-if="item.amount">{{ item.amount }}</template>
					<image
						v-else-if="item.iconImage"
						class="asset-icon"
						:src="item.iconImage"
						mode="aspectFit"
					></image>
					<template v-else>
						<u-icon :name="item.icon" size="28" :color="item.iconColor"></u-icon>
					</template>
				</view>
				<text class="asset-label">{{ item.name }}</text>
				<view v-if="item.badge" class="asset-badge">{{ item.badge }}</view>
			</view>
		</view>

		<!-- 未登录提示卡片 -->
		<view v-else class="card-container login-prompt-card">
			<view class="login-prompt">
				<u-icon name="lock" size="48" color="var(--dd-text-muted)"></u-icon>
				<text class="prompt-text">登录后查看您的资产信息</text>
				<button class="login-btn" @tap="handleLogin">立即登录</button>
			</view>
		</view>

		<view v-if="cooperationEnabled && isLogin" class="card-container cooperation-card">
			<button v-if="partnerHandoverEnabled" class="cooperation-btn" @tap="navigateTo('/pages/profile-sub/cooperation-services')">合作商服务结算摘要</button>
			<button class="cooperation-btn" @tap="navigateTo('/pages/order/cooperation')">合作车辆交接确认</button>
		</view>
		<!-- 订单状态栏 -->
		<view class="card-container order-card">
			<view class="card-header" @tap="navigateToOrders('all')">
				<text class="card-title">我的订单</text>
				<view class="card-more">
					<text>全部订单</text>
					<u-icon name="arrow-right" size="12" color="var(--dd-nav)"></u-icon>
				</view>
			</view>
			<view class="status-grid">
				<view class="status-item" @tap="navigateToOrders('pending')">
					<view class="icon-box">
						<image class="order-status-icon" src="/static/icons/order-pending.png" mode="aspectFit" />
						<view v-if="orderCounts.pending > 0" class="dot-badge"></view>
					</view>
					<text class="status-text">待支付</text>
				</view>
				<view class="status-item" @tap="navigateToOrders('paid')">
					<view class="icon-box">
						<image class="order-status-icon" src="/static/icons/order-paid.png" mode="aspectFit" />
						<view v-if="orderCounts.paid > 0" class="dot-badge"></view>
					</view>
					<text class="status-text">已支付</text>
				</view>
				<view class="status-item" @tap="navigateToOrders('ready')">
					<view class="icon-box">
						<image class="order-status-icon" src="/static/icons/order-ready.png" mode="aspectFit" />
						<view v-if="orderCounts.confirmed > 0" class="dot-badge"></view>
					</view>
					<text class="status-text">待取车</text>
				</view>
				<view class="status-item" @tap="navigateToOrders('in_use')">
					<view class="icon-box">
						<image class="order-status-icon" src="/static/icons/order-in-use.png" mode="aspectFit" />
						<view v-if="orderCounts.in_use > 0" class="dot-badge"></view>
					</view>
					<text class="status-text">使用中</text>
				</view>
			</view>
			<button v-if="isLogin" class="cooperation-btn" @tap="navigateTo('/pages/business/enterprise/booking?view=orders')">企业订单</button>
		</view>

		<!-- 功能宫格 -->
		<view class="card-container menu-card"><button v-if="acceptanceEnabled && isLogin" class="cooperation-btn" @tap="navigateTo('/pages/order/acceptance')">我的车辆入场验收单</button>
			<view class="menu-grid">
				<view
					v-for="(item, index) in listMenu"
					:key="index"
					class="grid-item"
					@tap="handleMenuClick(item)"
				>
					<view class="grid-icon-box">
						<image
							v-if="item.iconImage"
							class="grid-icon-img"
							:src="item.iconImage"
							mode="aspectFit"
						></image>
						<u-icon v-else :name="item.icon" size="28" color="var(--dd-ink)"></u-icon>
					</view>
					<text class="grid-name">{{ item.name }}</text>
				</view>
			</view>
		</view>

		<!-- 退出登录 -->
		<view v-if="isLogin" class="logout-section">
			<text class="logout-text" @tap="handleLogout">退出登录</text>
		</view>
	</view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { isLoggedIn, getCurrentUser, requireLogin, logout as logoutUtil } from '@/utils/auth';
import { BackendOrderStatus } from '@/utils/orderStatus';
import { getOrders } from '@/api/order';
import { logger } from '@/utils/logger';
import { resolveAvatarUrl } from '@/utils/image-url';
import { getWalletSummary } from '@/api/wallet';
import { partnerHandoverApi } from '@/api/cooperation';
import { hasMainlandMobile } from '@/utils/business-phone';

const { style: navigationStyle } = useNavigationBar()

const acceptanceEnabled=import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true';
const cooperationEnabled=import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true'&&import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true';

// 登录状态
const isLogin = ref(false);
const partnerHandoverEnabled = ref(false);

// 用户信息
const userInfo = ref({
	id: '',
	avatar: '/static/default-avatar.png',
	nickname: '游客',
	levelName: '普通会员'
});

// 订单数量（使用后端标准状态码）
const orderCounts = ref({
	[BackendOrderStatus.PENDING]: 0,      // 待支付
	[BackendOrderStatus.PAID]: 0,         // 已支付（待确认）
	[BackendOrderStatus.CONFIRMED]: 0,    // 已确认（待取车）
	[BackendOrderStatus.PICKED_UP]: 0     // 租赁中
});

interface GridMenuItem {
	name: string;
	icon: string;
	iconImage?: string;
	iconColor?: string;
	path: string;
	badge?: string;
	amount?: string;
}

interface ListMenuItem {
	name: string;
	icon: string;
	iconImage?: string;
	path: string;
}

// 菜单配置
const gridMenu = ref<GridMenuItem[]>([
	{ name: '优惠券', icon: 'coupon-fill', iconImage: '/static/icons/coupon.png', iconColor: 'var(--dd-orange-600)', path: '/pages/profile-sub/coupons', badge: '3' },
	{ name: '钱包', icon: 'wallet-fill', iconImage: '/static/icons/wallet.png', iconColor: 'var(--dd-nav)', path: '/pages/profile-sub/wallet', amount: '' },
	{ name: '收藏', icon: 'star-fill', iconColor: 'var(--dd-orange-600)', path: '/pages/profile-sub/favorites' }
]);

const listMenu = ref<ListMenuItem[]>([
  { name: '托管中心', icon: 'home-fill', iconImage: '/static/icons/home/service-hosting.png', path: '/pages/hosting/index' },
  { name: '我的托管车辆', icon: 'car-fill', path: '/pages/hosting-sub/vehicle-list/index' },
  { name: '托管收益', icon: 'rmb-circle-fill', path: '/pages/hosting-sub/income/index' },
  { name: '电子合同', icon: 'file-text', iconImage: '/static/icons/contract.png', path: '/pages/contracts/index' },
	{ name: '推广中心', icon: 'share-fill', iconImage: '/static/icons/share.png', path: '/pages/profile-sub/promotion-center' },
	{ name: '常用联系人', icon: 'account-fill', path: '/pages/profile-sub/contacts' },
	{ name: '我的评价', icon: 'star-fill', path: '/pages/business/rating/list' },
	{ name: '站内通知', icon: 'bell', iconImage: '/static/icons/bell.png', path: '/pages/profile-sub/notifications' },
	{ name: '我的咨询', icon: 'chat', path: '/pages/business/help/consultations' },
	{ name: '联系客服', icon: 'server-man', iconImage: '/static/icons/customer-service.png', path: '/pages/business/help/index' },
	{ name: '设置', icon: 'setting-fill', path: '/pages/profile-sub/settings' }
]);

// 页面显示时检查登录状态
onShow(() => {
	checkLoginStatus();
	partnerHandoverEnabled.value = false;
	if (cooperationEnabled && isLogin.value && hasMainlandMobile(getCurrentUser()?.phone)) {
		const accountId = userInfo.value.id;
		void partnerHandoverApi.list().then(() => {
			partnerHandoverEnabled.value = isLogin.value && userInfo.value.id === accountId;
		}).catch(() => undefined);
	}
	if (isLogin.value) {
		loadOrderCounts();
		loadWalletBalance();
	}
});

const loadWalletBalance = async () => {
	try {
		const summary = await getWalletSummary();
		const wallet = gridMenu.value.find(item => item.path === '/pages/profile-sub/wallet');
		if (wallet) wallet.amount = `¥${Number(summary.balance || 0).toFixed(2)}`;
	} catch (error) {
		const wallet = gridMenu.value.find(item => item.path === '/pages/profile-sub/wallet');
		if (wallet) wallet.amount = '¥0.00';
		logger.warn('加载个人中心钱包余额失败', error);
	}
};

const checkLoginStatus = () => {
	isLogin.value = isLoggedIn();
	if (isLogin.value) {
		const user = getCurrentUser();
		if (user) {
			// 根据用户角色判断会员等级
			let levelName = '普通会员';
			if (user.roles && user.roles.length > 0) {
				const roleCode = user.roles[0].code;
				if (roleCode === 'plus') {
					levelName = 'PLUS会员';
				} else if (roleCode === 'hosting_own') {
					levelName = '自有车托管用户';
				} else if (roleCode === 'hosting_purchase') {
					levelName = '购车托管用户';
				}
			}

			userInfo.value = {
				id: user.id || '',
				avatar: resolveAvatarUrl(user.avatar),
				nickname: user.nickname || '房车用户',
				levelName: levelName
			};
		}
	} else {
		userInfo.value = {
			id: '',
			avatar: '/static/default-avatar.png',
			nickname: '游客',
			levelName: '普通会员'
		};
	}
};

// 加载订单统计数据
const loadOrderCounts = async () => {
	try {
		const orderPayload = await getOrders({ page: 1, limit: 50 });
		const orders = Array.isArray(orderPayload?.orders)
			? orderPayload.orders
			: (Array.isArray(orderPayload?.list) ? orderPayload.list : []);

		// 重置计数
		orderCounts.value = {
			[BackendOrderStatus.PENDING]: 0,
			[BackendOrderStatus.PAID]: 0,
			[BackendOrderStatus.CONFIRMED]: 0,
			[BackendOrderStatus.PICKED_UP]: 0
		};

		// 统计各状态订单数量
		if (orders.length > 0) {
			orders.forEach((order: any) => {
				const status = order.status;
				if (Object.prototype.hasOwnProperty.call(orderCounts.value, status)) {
					orderCounts.value[status]++;
				}
			});
		}
	} catch (error) {
		logger.error('加载订单统计失败:', error);
	}
};

const handleLogin = () => {
	if (!isLogin.value) {
		uni.navigateTo({ url: '/pages/auth/login' });
	} else {
		uni.navigateTo({ url: '/pages/profile-sub/edit' });
	}
};

const handleLogout = () => {
	uni.showModal({
		title: '提示',
		content: '确定要退出登录吗？',
		success: async (res) => {
			if (res.confirm) {
				await logoutUtil();
				checkLoginStatus();
			}
		}
	});
};

const navigateToOrders = (status: string) => {
	const url = `/pages/order/list?status=${status}`;
	if (!requireLogin(url)) return;
	uni.navigateTo({ url });
};

const handleMenuClick = (item: any) => {
	if (item.path) {
		if (item.path === '/pages/profile-sub/notifications' && !requireLogin(item.path)) return;
		if (item.path === '/pages/business/rating/list' && !requireLogin(item.path)) return;
		uni.navigateTo({ url: item.path });
	}
};

const navigateTo = (url: string) => {
	uni.navigateTo({ url });
};
</script>

<style scoped lang="scss">
.profile-page {
	min-height: 100vh;
	background-color: $uni-bg-color;
	padding-bottom: 40rpx;
	position: relative;
}

.header-bg {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 500rpx;
	background: linear-gradient(180deg, $dd-orange-100 0%, $dd-bg 100%);
	z-index: 0;
}

.user-section {
	position: relative;
	z-index: 1;
	padding: calc(var(--navigation-top) + var(--navigation-row) + 12rpx) $uni-spacing-lg $uni-spacing-md;
}

.profile-wordmark {
	display: block;
	width: 230rpx;
	height: 60rpx;
	margin-bottom: $uni-spacing-sm;
}

.user-row {
	display: flex;
	align-items: center;
	margin-bottom: $uni-spacing-md;
}

.avatar-box {
	position: relative;
	margin-right: $uni-spacing-md;
	
	.avatar {
		width: 120rpx;
		height: 120rpx;
		border-radius: 50%;
		border: 4rpx solid $dd-surface;
		box-shadow: $uni-shadow-sm;
	}
	
}

.vip-tag {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	max-width: 100%;
	padding: 2rpx 12rpx;
	border-radius: 20rpx;
	background: $dd-teal-800;
	color: $dd-orange-100;
	white-space: nowrap;
	font-size: 20rpx;
}
.vip-text { white-space: nowrap; }
.vip-tag-icon { width: 24rpx; height: 24rpx; flex-shrink: 0; }
.vip-banner-icon { width: 36rpx; height: 36rpx; flex-shrink: 0; }

.info-box {
	flex: 1;
	
	.name-row {
		display: flex;
		align-items: center;
		gap: 8rpx;
		margin-bottom: 8rpx;
		
		.nickname {
			font-size: 40rpx;
			font-weight: 800;
			color: $uni-text-color;
		}
	}
	
	.subtitle {
		display: block;
		font-size: 24rpx;
		color: $uni-text-color-secondary;
	}
}

.vip-banner {
	background: linear-gradient(90deg, $dd-teal-800 0%, $dd-teal-700 100%);
	border-radius: 20rpx;
	padding: $uni-spacing-md $uni-spacing-lg;
	box-shadow: $uni-shadow-card;
	
	.vip-content {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	
	.vip-left {
		display: flex;
		align-items: center;
		gap: 12rpx;
		
		.vip-label {
			color: $dd-orange-600;
			font-size: 28rpx;
			font-weight: 600;
		}
	}
	
	.vip-right {
		display: flex;
		align-items: center;
		gap: 4rpx;
		
		.vip-tip {
			color: $dd-orange-100;
			font-size: 22rpx;
		}
	}
}

.card-container {
	background-color: $uni-bg-color-card;
	border: 1px solid $uni-border-color;
	border-radius: $uni-radius-lg;
	margin: 0 $uni-spacing-lg $uni-spacing-md;
	padding: $uni-spacing-lg;
	box-shadow: $uni-shadow-card;
	position: relative;
	z-index: 1;
}

/* Assets Grid */
.assets-card {
	display: flex;
	justify-content: space-between;
	padding: $uni-spacing-lg $uni-spacing-md;
}

.asset-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: $uni-spacing-sm;
	position: relative;
	min-width: 120rpx;
}

.asset-value {
	height: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	
	&.is-amount {
		font-family: 'DIN Alternate', sans-serif;
		font-size: 32rpx;
		font-weight: bold;
		color: $uni-color-primary;
	}
}

.asset-icon {
	width: 48rpx;
	height: 48rpx;
	display: block;
}

.asset-label {
	font-size: 24rpx;
	color: $uni-text-color-secondary;
}

.asset-badge {
	position: absolute;
	top: -10rpx;
	right: 10rpx;
	background-color: $dd-danger;
	color: $dd-surface;
	font-size: 20rpx;
	padding: 2rpx 10rpx;
	border-radius: 20rpx;
	border: 2rpx solid $dd-surface;
}

/* Login Prompt Card */
.login-prompt-card {
	padding: 60rpx $uni-spacing-lg;
}

.login-prompt {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 24rpx;
}

.prompt-text {
	font-size: 28rpx;
	color: $uni-text-color-secondary;
}

.login-btn {
	margin-top: 16rpx;
	padding: 0 64rpx;
	height: 88rpx;
	line-height: 88rpx;
	background: $uni-color-primary;
	color: var(--dd-action-primary-text);
	font-size: 28rpx;
	font-weight: 600;
	border-radius: $uni-radius-btn;

	&::after {
		border: none;
	}

	&:active {
		transform: scale(0.98);
		background: $dd-orange-700;
	}
}
.login-btn:not([disabled]):hover,
.login-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.cooperation-card {
	padding: $uni-spacing-sm;
}

.cooperation-btn {
	margin: 0;
	min-height: 80rpx;
	line-height: 80rpx;
	border: 1px solid $uni-color-secondary;
	border-radius: $uni-radius-btn;
	background: $uni-bg-color-card;
	color: $uni-color-secondary;
	font-size: $uni-font-size-base;

	&::after { border: 0; }
}

/* Order Card */
.card-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: $uni-spacing-lg;
}

.card-title {
	font-size: 30rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.card-more {
	display: flex;
	align-items: center;
	gap: 4rpx;
	font-size: 24rpx;
	color: $uni-color-secondary;
}

.status-grid {
	display: flex;
	justify-content: space-between;
	padding: 0 $uni-spacing-md;
}

.status-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: $uni-spacing-sm;
}

.icon-box {
	position: relative;
	
	.dot-badge {
		position: absolute;
		top: -2rpx;
		right: -2rpx;
		width: 12rpx;
		height: 12rpx;
		background-color: $dd-danger;
		border-radius: 50%;
		border: 2rpx solid $dd-surface;
	}
}

.order-status-icon {
	width: 52rpx;
	height: 52rpx;
	display: block;
}

.status-text {
	font-size: 24rpx;
	color: $uni-text-color-secondary;
}

/* Menu Grid */
.menu-card {
	padding: $uni-spacing-lg $uni-spacing-md;
}

.menu-grid {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: 32rpx 0;
}

.grid-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	
	&:active {
		opacity: 0.7;
		transform: scale(0.98);
	}
}

.grid-icon-box {
	width: 80rpx;
	height: 80rpx;
	background-color: $dd-teal-50;
	border-radius: 24rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.grid-icon-img {
	width: 48rpx;
	height: 48rpx;
	display: block;
}

.grid-name {
	font-size: 24rpx;
	color: $uni-text-color;
}

.logout-section {
	margin: 48rpx 0;
	text-align: center;
	
	.logout-text {
		font-size: 28rpx;
		color: $uni-color-error;
	}
}
</style>
