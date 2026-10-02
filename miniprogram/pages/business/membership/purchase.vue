<template>
	<view class="purchase-page">
		<!-- 会员套餐卡片 -->
		<view class="package-card">
			<view class="card-header">
				<view class="package-name">
					<text class="name-text">PLUS会员年卡</text>
					<image src="/static/icons/crown.png" class="crown-icon"></image>
				</view>
				<view class="package-tag">
					<text>限时优惠</text>
				</view>
			</view>

			<view class="card-body">
				<view class="price-section">
					<view class="current-price">
						<text class="currency">¥</text>
						<text class="price">{{ membershipPrice }}</text>
						<text class="unit">/年</text>
					</view>
					<view class="original-price">
						<text>原价¥199</text>
					</view>
				</view>

				<view class="validity-info">
					<text class="validity-text">有效期12个月</text>
					<text class="validity-desc">{{ purchaseType === 'renew' ? '续费后立即生效' : '开通后立即生效' }}</text>
				</view>
			</view>
		</view>

		<!-- 会员权益列表 -->
		<view class="benefits-section">
			<view class="section-title">
				<text>会员专属权益</text>
			</view>

			<view class="benefits-list">
				<view
					v-for="benefit in benefits"
					:key="benefit.id"
					class="benefit-item"
				>
					<view class="benefit-icon">
						<u-icon :name="getBenefitIcon(benefit.icon)" size="28" :color="getBenefitIconColor(benefit.icon)"></u-icon>
					</view>
					<view class="benefit-content">
						<text class="benefit-name">{{ benefit.name }}</text>
						<text class="benefit-desc">{{ benefit.description }}</text>
					</view>
					<view class="benefit-check">
						<text class="check-icon">✓</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 支付方式 -->
		<view class="payment-section">
			<view class="section-title">
				<text>支付方式</text>
			</view>
			<view class="payment-list">
				<view class="payment-item">
					<view class="payment-info">
						<view class="icon-box balance">
							<u-icon name="rmb-circle-fill" size="24" color="#FFFFFF"></u-icon>
						</view>
						<view class="payment-text">
							<text class="name">余额支付</text>
							<text class="desc">可用余额 ¥{{ userBalance }}</text>
						</view>
					</view>
					<view class="action-box">
						<text v-if="useBalance" class="deduction-text">-¥{{ deductionAmount }}</text>
						<switch
							:checked="useBalance"
							color="#FF9F29"
							style="transform:scale(0.8)"
							@change="toggleBalance"
							:disabled="userBalance <= 0"
						/>
					</view>
				</view>

				<!-- #ifdef MP-WEIXIN || APP-PLUS || H5 -->
				<view
					class="payment-item"
					:class="{ disabled: isBalanceCovered }"
					@tap="selectPaymentMethod('wxpay')"
				>
					<view class="payment-info">
						<view class="icon-box wechat">
							<u-icon name="weixin-circle-fill" size="24" color="#FFFFFF"></u-icon>
						</view>
						<view class="payment-text">
							<text class="name">微信支付</text>
							<text class="desc">推荐使用微信支付</text>
						</view>
					</view>
					<u-icon
						v-if="!isBalanceCovered"
						:name="selectedPayment === 'wxpay' ? 'checkmark-circle-fill' : 'checkmark-circle'"
						size="24"
						:color="selectedPayment === 'wxpay' ? '#FF9F29' : '#DDD'"
					></u-icon>
				</view>
				<!-- #endif -->

				<!-- #ifdef MP-ALIPAY || APP-PLUS || H5 -->
				<view
					class="payment-item"
					:class="{ disabled: isBalanceCovered }"
					@tap="selectPaymentMethod('alipay')"
				>
					<view class="payment-info">
						<view class="icon-box alipay">
							<text class="alipay-text">支</text>
						</view>
						<view class="payment-text">
							<text class="name">支付宝支付</text>
							<text class="desc">数亿用户的选择</text>
						</view>
					</view>
					<u-icon
						v-if="!isBalanceCovered"
						:name="selectedPayment === 'alipay' ? 'checkmark-circle-fill' : 'checkmark-circle'"
						size="24"
						:color="selectedPayment === 'alipay' ? '#FF9F29' : '#DDD'"
					></u-icon>
				</view>
				<!-- #endif -->
			</view>
		</view>

		<!-- 购买协议 -->
		<view class="agreement-section">
			<view class="agreement-checkbox" @click="toggleAgreement">
				<view class="checkmark-circle" :class="agreedToTerms ? 'checked' : ''">
					<text v-if="agreedToTerms" class="check-icon">✓</text>
				</view>
				<text class="agreement-text">
					我已阅读并同意
					<text class="link-text" @click.stop="viewAgreement">《PLUS会员服务协议》</text>
				</text>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<view class="total-price">
				<text class="label">实付金额</text>
				<text class="price">¥{{ cashAmount }}</text>
			</view>
			<button class="purchase-btn" @click="handlePurchase" :disabled="!agreedToTerms">
				{{ purchaseType === 'renew' ? '立即续费' : '立即开通' }}
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger';
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getMembershipPackages, purchaseMembership, renewMembership, type MemberBenefit } from '@/api/membership'
import { isLoggedIn } from '@/utils/auth'

// 登录状态
const isLogin = ref(false)

// 页面参数
const purchaseType = ref<'purchase' | 'renew'>('purchase')

// 会员权益
const benefits = ref<MemberBenefit[]>([])

// 价格与支付信息
const membershipPrice = ref(99)
const userBalance = ref(300)
const useBalance = ref(false)
let defaultPayment: 'wxpay' | 'alipay' = 'wxpay'
// #ifdef MP-ALIPAY
defaultPayment = 'alipay'
// #endif
const selectedPayment = ref<'wxpay' | 'alipay' | ''>(defaultPayment)

const deductionAmount = computed(() => {
	if (!useBalance.value) return 0
	return Math.min(membershipPrice.value, userBalance.value)
})

const isBalanceCovered = computed(() => deductionAmount.value >= membershipPrice.value)

const cashAmount = computed(() => {
	const amount = membershipPrice.value - deductionAmount.value
	return amount > 0 ? amount.toFixed(2) : '0.00'
})

// 协议同意
const agreedToTerms = ref(false)

// 获取权益图标（使用 uView UI 字体图标）
const getBenefitIcon = (icon: string) => {
	const iconMap: Record<string, string> = {
		discount: 'tags-fill',        // 租车95折
		cancel: 'close-circle-fill',  // 免费取消
		service: 'server-man',        // 专属客服
		gift: 'gift-fill',            // 生日优惠
		priority: 'star-fill'         // 优先取车
	}
	return iconMap[icon] || 'star-fill'
}

// 获取权益图标颜色
const getBenefitIconColor = (icon: string) => {
	const colorMap: Record<string, string> = {
		discount: '#FF6B6B',   // 红色 - 折扣
		cancel: '#4ECDC4',     // 青色 - 取消
		service: '#95E1D3',    // 绿色 - 客服
		gift: '#FFD93D',       // 黄色 - 礼物
		priority: '#A8E6CF'    // 浅绿 - 优先
	}
	return colorMap[icon] || '#999999'
}

const toggleBalance = (e: any) => {
	useBalance.value = e.detail.value
	if (isBalanceCovered.value) {
		selectedPayment.value = ''
	} else if (!selectedPayment.value) {
		selectedPayment.value = defaultPayment
	}
}

const selectPaymentMethod = (method: 'wxpay' | 'alipay') => {
	if (isBalanceCovered.value) return
	selectedPayment.value = method
}

// 切换协议同意
const toggleAgreement = () => {
	agreedToTerms.value = !agreedToTerms.value
}

// 查看协议
const viewAgreement = () => {
	uni.showModal({
		title: 'PLUS会员服务协议',
		content: '这里是会员服务协议的内容...',
		showCancel: false
	})
}

// 处理购买
const handlePurchase = async () => {
	// 0. 验证登录状态
	if (!isLogin.value) {
		uni.navigateTo({
			url: `/pages/auth/login?redirect=/pages/business/membership/purchase?type=${purchaseType.value}`
		})
		return
	}

	// 1. 验证协议同意
	if (!agreedToTerms.value) {
		uni.showToast({
			title: '请先同意服务协议',
			icon: 'none'
		})
		return
	}

	// 2. 验证支付方式
	if (!isBalanceCovered.value && !selectedPayment.value) {
		uni.showToast({
			title: '请选择支付方式',
			icon: 'none'
		})
		return
	}

	try {
		uni.showLoading({ title: '创建订单...' })

		const orderData = {
			packageId: 'plus_yearly',
			autoRenew: false,
			paymentMethod: (isBalanceCovered.value ? 'balance' : selectedPayment.value === 'alipay' ? 'alipay' : 'wechat')
		}

		const result = purchaseType.value === 'renew'
			? await renewMembership(orderData as any)
			: await purchaseMembership(orderData as any)
		const orderNo = result.orderNo || 'MB' + Date.now()

		uni.hideLoading()

		if (isBalanceCovered.value || (result as any).activated) {
			await handleBalancePayment(orderNo)
		} else {
			await handleThirdPartyPayment(orderNo)
		}
	} catch (error: any) {
		logger.error('购买失败:', error)
		uni.hideLoading()
		uni.showToast({
			title: error.message || '购买失败，请重试',
			icon: 'none'
		})
	}
}

// 余额支付处理
const handleBalancePayment = async (_orderNo: string) => {
	try {
		uni.showLoading({ title: '支付中...' })
		uni.hideLoading()

		uni.showModal({
			title: '支付成功',
			content: purchaseType.value === 'renew'
				? '会员续费成功！有效期已延长12个月'
				: '恭喜您成为PLUS会员！立即享受专属权益',
			showCancel: false,
			success: () => {
				uni.redirectTo({
					url: '/pages/business/membership/index'
				})
			}
		})
	} catch (error) {
		uni.hideLoading()
		throw error
	}
}

// 第三方支付处理
const handleThirdPartyPayment = async (orderNo: string) => {
	uni.showToast({
		title: `会员订单 ${orderNo} 已创建，请稍后在订单页完成支付`,
		icon: 'none'
	})
	uni.redirectTo({
		url: '/pages/business/membership/index'
	})
}

// 检查登录状态
const checkLoginStatus = () => {
	isLogin.value = isLoggedIn()
	// 未登录时跳转到登录页
	if (!isLogin.value) {
		uni.redirectTo({
			url: `/pages/auth/login?redirect=/pages/business/membership/purchase?type=${purchaseType.value}`
		})
	}
}

// 加载套餐信息
const loadPackageInfo = async () => {
	try {
		// 使用Mock数据
		const packages = await getMembershipPackages()
		if (packages.length > 0) {
			benefits.value = packages[0].benefits
		}
	} catch (error) {
		logger.error('加载套餐信息失败:', error)
	}
}

onMounted(() => {
	// 获取页面参数
	const pages = getCurrentPages()
	const currentPage = pages[pages.length - 1] as any
	const options = currentPage.options || {}

	if (options.type) {
		purchaseType.value = options.type
	}

	checkLoginStatus()
	if (isLogin.value) {
		loadPackageInfo()
	}
})

onShow(() => {
	checkLoginStatus()
})
</script>

<style lang="scss" scoped>
.purchase-page {
	min-height: 100vh;
	background: $uni-bg-color;
	padding-bottom: 160rpx;
}

// 套餐卡片
.package-card {
	margin: $uni-spacing-xl;
	background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-xl;
	box-shadow: $uni-shadow-glow;

	.card-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: $uni-spacing-xl;

		.package-name {
			display: flex;
			align-items: center;

			.name-text {
				font-size: 36rpx;
				font-weight: bold;
				color: $uni-text-color-inverse;
			}

			.crown-icon {
				width: 48rpx;
				height: 48rpx;
				margin-left: $uni-spacing-md;
			}
		}

		.package-tag {
			padding: $uni-spacing-sm $uni-spacing-md;
			background: rgba(255, 255, 255, 0.3);
			border-radius: $uni-radius-xs;

			text {
				font-size: $uni-font-size-xs;
				color: $uni-text-color-inverse;
			}
		}
	}

	.card-body {
		.price-section {
			display: flex;
			align-items: baseline;
			margin-bottom: $uni-spacing-md;

			.current-price {
				display: flex;
				align-items: baseline;

				.currency {
					font-size: $uni-font-size-lg;
					color: $uni-text-color-inverse;
				}

				.price {
					font-size: 72rpx;
					font-weight: bold;
					color: $uni-text-color-inverse;
					font-family: 'DIN Alternate', sans-serif;
				}

				.unit {
					font-size: $uni-font-size-base;
					color: rgba(255, 255, 255, 0.9);
					margin-left: $uni-spacing-sm;
				}
			}

			.original-price {
				margin-left: $uni-spacing-lg;

				text {
					font-size: $uni-font-size-sm;
					color: rgba(255, 255, 255, 0.7);
					text-decoration: line-through;
				}
			}
		}

		.validity-info {
			display: flex;
			align-items: center;
			gap: $uni-spacing-md;

			.validity-text {
				font-size: $uni-font-size-sm;
				color: rgba(255, 255, 255, 0.9);
			}

			.validity-desc {
				font-size: $uni-font-size-xs;
				color: rgba(255, 255, 255, 0.7);
			}
		}
	}
}

// 通用区块样式
.benefits-section,
.payment-section {
	margin: $uni-spacing-xl;
	background: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-xl;
	box-shadow: $uni-shadow-card;
}

.section-title {
	margin-bottom: $uni-spacing-lg;

	text {
		font-size: $uni-font-size-lg;
		font-weight: bold;
		color: $uni-text-color;
	}
}

// 权益列表
.benefits-list {
	.benefit-item {
		display: flex;
		align-items: center;
		padding: $uni-spacing-lg 0;
		border-bottom: 1rpx solid $uni-border-color-light;

		&:last-child {
			border-bottom: none;
		}

		.benefit-icon {
			width: 56rpx;
			height: 56rpx;
			margin-right: $uni-spacing-lg;
			display: flex;
			align-items: center;
			justify-content: center;
			background: rgba(255, 159, 41, 0.1);
			border-radius: $uni-radius-circle;
		}

		.benefit-content {
			flex: 1;

			.benefit-name {
				display: block;
				font-size: $uni-font-size-base;
				font-weight: 500;
				color: $uni-text-color;
				margin-bottom: $uni-spacing-sm;
			}

			.benefit-desc {
				display: block;
				font-size: $uni-font-size-sm;
				color: $uni-text-color-placeholder;
				line-height: 1.4;
			}
		}

		.benefit-check {
			width: 40rpx;
			height: 40rpx;
			background: $uni-color-success;
			border-radius: $uni-radius-circle;
			display: flex;
			align-items: center;
			justify-content: center;

			.check-icon {
				font-size: $uni-font-size-sm;
				color: $uni-text-color-inverse;
			}
		}
	}
}

// 支付方式
.payment-list {
	background-color: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
}

.payment-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: $uni-spacing-lg 0;
	border-bottom: 1rpx solid $uni-bg-color-grey;
	transition: all 0.2s ease;

	&:last-child {
		border-bottom: none;
	}

	&:active {
		background-color: $uni-bg-color-grey;
	}

	&.disabled {
		opacity: 0.5;
		pointer-events: none;
	}
}

.payment-info {
	display: flex;
	align-items: center;
	gap: $uni-spacing-lg;
}

.icon-box {
	width: 64rpx;
	height: 64rpx;
	border-radius: $uni-radius-md;
	display: flex;
	align-items: center;
	justify-content: center;

	&.balance {
		background: $uni-color-primary-gradient;
	}

	&.wechat {
		background-color: #07C160;
	}

	&.alipay {
		background-color: #1677FF;
	}
}

.alipay-text {
	font-size: $uni-font-size-base;
	color: $uni-text-color-inverse;
	font-weight: bold;
}

.payment-text {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-xs;

	.name {
		font-size: $uni-font-size-md;
		font-weight: 500;
		color: $uni-text-color;
	}

	.desc {
		font-size: $uni-font-size-sm;
		color: $uni-text-color-placeholder;
	}
}

.action-box {
	display: flex;
	align-items: center;
	gap: $uni-spacing-md;
}

.deduction-text {
	font-size: $uni-font-size-base;
	color: $uni-color-primary;
	font-weight: 500;
}

// 购买协议
.agreement-section {
	margin: $uni-spacing-xl;

	.agreement-checkbox {
		display: flex;
		align-items: center;

		.checkbox {
			width: 36rpx;
			height: 36rpx;
			border: 2rpx solid $uni-border-color;
			border-radius: $uni-radius-xs;
			display: flex;
			align-items: center;
			justify-content: center;
			margin-right: $uni-spacing-md;
			transition: all 0.3s ease;

			&.checked {
				background: $uni-color-primary;
				border-color: $uni-color-primary;

				.check-icon {
					font-size: $uni-font-size-xs;
					color: $uni-text-color-inverse;
				}
			}
		}

		.agreement-text {
			font-size: $uni-font-size-sm;
			color: $uni-text-color-secondary;

			.link-text {
				color: $uni-color-primary;
			}
		}
	}
}

// 底部操作栏
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	right: 0;
	background: $uni-bg-color-card;
	padding: $uni-spacing-lg $uni-spacing-xl;
	padding-bottom: calc(#{$uni-spacing-lg} + env(safe-area-inset-bottom));
	box-shadow: 0 -4rpx 20rpx rgba(0, 0, 0, 0.05);
	display: flex;
	justify-content: space-between;
	align-items: center;
	z-index: 100;

	.total-price {
		display: flex;
		flex-direction: column;

		.label {
			font-size: $uni-font-size-sm;
			color: $uni-text-color-placeholder;
			margin-bottom: $uni-spacing-sm;
		}

		.price {
			font-size: 40rpx;
			font-weight: bold;
			color: $uni-color-primary;
			font-family: 'DIN Alternate', sans-serif;
		}
	}

	.purchase-btn {
		padding: $uni-spacing-lg $uni-spacing-xl;
		background: $uni-color-primary-gradient;
		color: $uni-text-color-inverse;
		border-radius: $uni-radius-btn;
		font-size: $uni-font-size-lg;
		font-weight: bold;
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

		&[disabled] {
			opacity: 0.5;
			box-shadow: none;
		}
	}
}
</style>
