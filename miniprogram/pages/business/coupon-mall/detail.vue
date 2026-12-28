<template>
	<view class="coupon-detail">
		<!-- 券面大图 -->
		<view class="coupon-card">
			<view class="card-bg" :class="getCouponTypeClass(coupon.type)">
				<view class="card-header">
					<view class="coupon-tags">
						<text class="tag" v-if="coupon.isNew">新人专享</text>
						<text class="tag vip" v-if="coupon.isVip">会员专属</text>
						<text class="tag hot" v-if="coupon.isHot">热门</text>
					</view>
				</view>
				<view class="card-content">
					<view class="coupon-amount">
						<text class="amount-symbol">¥</text>
						<text class="amount-value">{{ coupon.amount }}</text>
					</view>
					<view class="coupon-name">{{ coupon.name }}</view>
					<view class="coupon-condition">{{ coupon.condition }}</view>
				</view>
			</view>
		</view>

		<!-- 优惠说明 -->
		<view class="section">
			<view class="section-title">
				<u-icon name="info" size="20" color="var(--dd-action-primary)"></u-icon>
				<text class="title-text">优惠说明</text>
			</view>
			<view class="section-content">
				<text class="content-text">{{ coupon.description }}</text>
			</view>
		</view>

		<!-- 使用规则 -->
		<view class="section">
			<view class="section-title">
				<u-icon name="list" size="20" color="var(--dd-action-primary)"></u-icon>
				<text class="title-text">使用规则</text>
			</view>
			<view class="section-content">
				<view class="rule-item">
					<text class="rule-label">适用范围：</text>
					<text class="rule-value">{{ coupon.scope }}</text>
				</view>
				<view class="rule-item">
					<text class="rule-label">使用条件：</text>
					<text class="rule-value">{{ coupon.condition }}</text>
				</view>
				<view class="rule-item">
					<text class="rule-label">叠加规则：</text>
					<text class="rule-value">{{ coupon.stackRule }}</text>
				</view>
				<view class="rule-item">
					<text class="rule-label">有效期：</text>
					<text class="rule-value">{{ coupon.validity }}</text>
				</view>
				<view class="rule-item" v-if="coupon.specialLimit">
					<text class="rule-label">特殊限制：</text>
					<text class="rule-value">{{ coupon.specialLimit }}</text>
				</view>
			</view>
		</view>

		<!-- 获取信息 -->
		<view class="section">
			<view class="section-title">
				<u-icon name="gift" size="20" color="var(--dd-action-primary)"></u-icon>
				<text class="title-text">获取信息</text>
			</view>
			<view class="section-content">
				<view class="info-item">
					<text class="info-label">获取方式：</text>
					<text class="info-value">{{ getAcquisitionMethod() }}</text>
				</view>
				<view class="info-item" v-if="coupon.stock">
					<text class="info-label">库存状态：</text>
					<text class="info-value stock">剩余{{ coupon.stock }}张</text>
				</view>
				<view class="info-item" v-if="coupon.limitPerUser">
					<text class="info-label">限领次数：</text>
					<text class="info-value">每人限领{{ coupon.limitPerUser }}次</text>
				</view>
			</view>
		</view>

		<!-- 使用说明 -->
		<view class="section">
			<view class="section-title">
				<u-icon name="question-circle" size="20" color="var(--dd-action-primary)"></u-icon>
				<text class="title-text">使用说明</text>
			</view>
			<view class="section-content">
				<view class="usage-steps">
					<view class="step-item" v-for="(step, index) in usageSteps" :key="index">
						<view class="step-number">{{ Number(index) + 1 }}</view>
						<text class="step-text">{{ step }}</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 常见问题 -->
		<view class="section">
			<view class="section-title">
				<u-icon name="chat" size="20" color="var(--dd-action-primary)"></u-icon>
				<text class="title-text">常见问题</text>
			</view>
			<view class="section-content">
				<view class="faq-item" v-for="(faq, index) in faqs" :key="index">
					<view class="faq-question">
						<text class="question-mark">Q{{ Number(index) + 1 }}：</text>
						<text class="question-text">{{ faq.question }}</text>
					</view>
					<view class="faq-answer">
						<text class="answer-mark">A：</text>
						<text class="answer-text">{{ faq.answer }}</text>
					</view>
				</view>
			</view>
		</view>

		<!-- 底部占位 -->
		<view class="bottom-placeholder"></view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<button class="share-btn" @tap="handleShare">
				<u-icon name="reload" size="20" color="var(--dd-nav)"></u-icon>
				<text class="share-text">分享</text>
			</button>
			<view class="bar-right">
				<button class="action-btn" :disabled="coupon.claimed || coupon.soldOut" @tap="handleAction">
					<text v-if="coupon.claimed">已领取</text>
					<text v-else-if="coupon.soldOut">已售罄</text>
					<text v-else>立即{{ getActionText() }}</text>
				</button>
			</view>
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
import { logger } from '@/utils/logger';
import { computed, ref } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import { claimCoupon as claimCouponRequest, getCouponDetail } from '@/api/coupon';
import { resolveShareLanding } from '@/utils/share'
import { useShare } from '@/composables/useShare';
import { isLoggedIn } from '@/utils/auth';
import { type CouponMallItem } from '@/utils/coupon';
import { ShareScene } from '@/types/share';
import ShareSheet from '@/components/share/ShareSheet.vue';
import PosterPreview from '@/components/share/PosterPreview.vue';

interface FAQ {
	question: string;
	answer: string;
}

const defaultCoupon: CouponMallItem = {
	id: '',
	name: '优惠券',
	type: 'discount',
	couponKind: 'amount_discount',
	unit: 'amount',
	quantity: 0,
	remainingUnits: 0,
	reservedUnits: 0,
	amount: 0,
	minAmount: 0,
	condition: '以券面说明为准',
	scope: '全品类',
	validity: '以券面展示为准',
	validFrom: '',
	validTo: '',
	description: '优惠信息以活动详情为准',
	stackRule: '以券面说明为准',
	specialLimit: '',
	price: 0,
	stock: 0,
	claimed: false,
	soldOut: false,
	isNew: false,
	isVip: false,
	isHot: false,
	badge: '',
	limitPerUser: 0,
	applicableProducts: []
};

const couponId = ref('');
const coupon = ref<CouponMallItem>({ ...defaultCoupon });
const detailLoaded = ref(false);
const actionBusy = ref(false);

const usageSteps = ref([
	'在特惠商城领取或购买优惠券',
	'选择心仪的房车并填写预订信息',
	'在订单确认页面选择可用优惠券',
	'系统自动计算优惠后的价格',
	'完成支付，享受优惠价格'
]);

const faqs = ref<FAQ[]>([
	{
		question: '优惠券可以叠加使用吗？',
		answer: '同类优惠券不可叠加使用，但日租抵扣券可与其他券叠加。会员折扣与优惠券可以叠加，会员折扣优先计算。'
	},
	{
		question: '优惠券有效期是多久？',
		answer: '不同优惠券有效期不同，一般为领取后7-90天有效。具体有效期请查看优惠券详情页面的"有效期"说明。'
	},
	{
		question: '优惠券可以转赠给他人吗？',
		answer: '优惠券不支持转赠，仅限本人账号使用。如需赠送，可以通过"邀请好友"功能邀请好友注册，双方都可获得优惠券奖励。'
	},
	{
		question: '优惠券过期了还能用吗？',
		answer: '优惠券过期后将自动失效，无法使用。建议在有效期内及时使用，系统会在优惠券即将过期时提醒您。'
	},
	{
		question: '购买的优惠券可以退款吗？',
		answer: '未使用的优惠券可在购买后24小时内申请退款。已使用或超过24小时的优惠券不支持退款。'
	}
]);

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

const getAcquisitionMethod = () => {
	return coupon.value.price === 0 ? '免费领取' : `¥${coupon.value.price}现金购买`;
};

const getActionText = () => {
	return coupon.value.price === 0 ? '领取' : '购买';
};

const shareTitle = computed(() => `【叨叨房车】${coupon.value.name || '优惠券'}`);
const shareDesc = computed(() => coupon.value.description || coupon.value.condition || '更多优惠信息尽在叨叨房车');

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
	title: shareTitle.value,
	desc: shareDesc.value,
	imageUrl: '/static/优惠政策.jpg',
	path: '/pages/business/coupon-mall/detail',
	scene: ShareScene.COUPON,
	businessId: couponId.value,
	query: {
		id: couponId.value
	}
}));

onShareAppMessage(() => getShareContent());

const handleAction = () => {
	if (!isLoggedIn()) {
		uni.navigateTo({ url: `/pages/auth/login?redirect=/pages/business/coupon-mall/detail?id=${couponId.value}` });
		return;
	}

	if (!detailLoaded.value || !coupon.value.id) {
		uni.showToast({
			title: '优惠券信息加载中',
			icon: 'none'
		});
		return;
	}

	if (coupon.value.claimed) {
		uni.showToast({
			title: '已领取该优惠券',
			icon: 'none'
		});
		return;
	}

	if (coupon.value.soldOut) {
		uni.showToast({
			title: '优惠券已售罄',
			icon: 'none'
		});
		return;
	}

	const actionText = getActionText();
	const content = coupon.value.price > 0
		? `将支付¥${coupon.value.price}购买该优惠券，确定继续吗？`
		: `确定${actionText}该优惠券吗？`;

	uni.showModal({
		title: '确认操作',
		content,
		success: (res) => {
			if (res.confirm) {
				claimCoupon();
			}
		}
	});
};

const claimCoupon = async () => {
	if (!coupon.value.id || actionBusy.value) {
		return;
	}

	actionBusy.value = true;
	uni.showLoading({
		title: coupon.value.price > 0 ? '购买中...' : '领取中...'
	});

	try {
		await claimCouponRequest(coupon.value.id, coupon.value.price > 0 ? { payAmount: coupon.value.price } : undefined);
		coupon.value = {
			...coupon.value,
			claimed: true
		};
		uni.showToast({
			title: '操作成功',
			icon: 'success'
		});
		setTimeout(() => {
			uni.navigateTo({
				url: '/pages/profile-sub/coupons'
			});
		}, 1500);
	} catch (error) {
		logger.error('领取优惠券失败', error);
		uni.showToast({
			title: coupon.value.price > 0 ? '购买失败' : '领取失败',
			icon: 'none'
		});
	} finally {
		actionBusy.value = false;
		uni.hideLoading();
	}
};

const loadCouponDetailData = async (id: string) => {
	if (!id) {
		uni.showToast({
			title: '优惠券不存在',
			icon: 'none'
		});
		setTimeout(() => {
			uni.navigateBack();
		}, 1200);
		return;
	}

	uni.showLoading({ title: '加载中...' });

	try {
		coupon.value = await getCouponDetail(id);
		detailLoaded.value = true;
		logger.debug('成功加载优惠券详情', { id, coupon: coupon.value });
	} catch (error) {
		logger.warn('加载优惠券详情失败', { id, error });
		uni.showToast({
			title: '优惠券不存在',
			icon: 'none'
		});
		setTimeout(() => {
			uni.navigateBack();
		}, 1500);
	} finally {
		uni.hideLoading();
	}
};

const handleShare = () => {
	openShareSheet();
};

onLoad(async (options) => {
  const landing = await resolveShareLanding(options, '/pages/business/coupon-mall/detail')
  if (!landing) return
  options = landing
	couponId.value = typeof options?.id === 'string' ? options.id : '';
	loadCouponDetailData(couponId.value);
});
</script>

<style scoped lang="scss">
.coupon-detail {
	min-height: 100vh;
	background-color: var(--dd-bg);
	padding-bottom: 120rpx;
}

// 券面卡片
.coupon-card {
	margin: $uni-spacing-lg;
	border-radius: $uni-radius-lg;
	overflow: hidden;
	box-shadow: var(--dd-shadow-card);
}

.card-bg {
	padding: $uni-spacing-xl $uni-spacing-xl;
	position: relative;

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

.card-header {
	display: flex;
	justify-content: flex-end;
	margin-bottom: $uni-spacing-xl;
}

.coupon-tags {
	display: flex;
	gap: $uni-spacing-md;
}

.tag {
	padding: $uni-spacing-sm $uni-spacing-md;
	font-size: $uni-font-size-xs;
	color: var(--dd-ink);
	background-color: var(--dd-surface);
	border-radius: $uni-radius-btn;
}

.card-content {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: $uni-spacing-md;
}

.coupon-amount {
	display: flex;
	align-items: baseline;
	color: var(--dd-ink);
}

.amount-symbol {
	font-size: 48rpx;
	font-weight: bold;
}

.amount-value {
	font-size: 96rpx;
	font-weight: bold;
	font-family: 'DIN Alternate', sans-serif;
}

.coupon-name {
	font-size: 36rpx;
	font-weight: 500;
	color: var(--dd-ink);
	text-align: center;
}

.coupon-condition {
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
	text-align: center;
}

// 内容区块
.section {
	margin: $uni-spacing-lg;
	padding: $uni-spacing-xl;
	background-color: var(--dd-surface);
	border-radius: $uni-radius-lg;
	box-shadow: var(--dd-shadow-card);
}

.section-title {
	display: flex;
	align-items: center;
	gap: $uni-spacing-md;
	margin-bottom: $uni-spacing-lg;
}

.title-text {
	font-size: $uni-font-size-lg;
	font-weight: bold;
	color: var(--dd-ink);
}

.section-content {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-md;
}

.content-text {
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
	line-height: 1.6;
}

// 规则项
.rule-item {
	display: flex;
	padding: $uni-spacing-md 0;
	border-bottom: 1rpx solid var(--dd-line-soft);

	&:last-child {
		border-bottom: none;
	}
}

.rule-label {
	flex-shrink: 0;
	width: 180rpx;
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
}

.rule-value {
	flex: 1;
	font-size: $uni-font-size-base;
	color: var(--dd-ink);
	line-height: 1.5;
}

// 信息项
.info-item {
	display: flex;
	padding: $uni-spacing-md 0;
	border-bottom: 1rpx solid var(--dd-line-soft);

	&:last-child {
		border-bottom: none;
	}
}

.info-label {
	flex-shrink: 0;
	width: 180rpx;
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
}

.info-value {
	flex: 1;
	font-size: $uni-font-size-base;
	color: var(--dd-ink);

	&.stock {
		color: var(--dd-orange-700);
		font-weight: 500;
	}
}

// 使用步骤
.usage-steps {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-lg;
}

.step-item {
	display: flex;
	align-items: flex-start;
	gap: $uni-spacing-md;
}

.step-number {
	flex-shrink: 0;
	width: 48rpx;
	height: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background-color: var(--dd-teal-100);
	color: var(--dd-nav);
	font-size: $uni-font-size-sm;
	font-weight: bold;
	border-radius: $uni-radius-circle;
}

.step-text {
	flex: 1;
	font-size: $uni-font-size-base;
	color: var(--dd-ink);
	line-height: 48rpx;
}

// FAQ
.faq-item {
	padding: $uni-spacing-lg 0;
	border-bottom: 1rpx solid var(--dd-line-soft);

	&:last-child {
		border-bottom: none;
	}
}

.faq-question {
	display: flex;
	margin-bottom: $uni-spacing-md;
}

.question-mark {
	flex-shrink: 0;
	font-size: $uni-font-size-base;
	font-weight: bold;
	color: var(--dd-orange-700);
}

.question-text {
	flex: 1;
	font-size: $uni-font-size-base;
	font-weight: 500;
	color: var(--dd-ink);
	line-height: 1.5;
}

.faq-answer {
	display: flex;
	padding-left: $uni-spacing-xl;
}

.answer-mark {
	flex-shrink: 0;
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
}

.answer-text {
	flex: 1;
	font-size: $uni-font-size-base;
	color: var(--dd-text-secondary);
	line-height: 1.6;
}

// 底部占位
.bottom-placeholder {
	height: 120rpx;
}

// 底部操作栏
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	gap: $uni-spacing-lg;
	padding: $uni-spacing-lg;
	padding-bottom: calc(#{$uni-spacing-lg} + env(safe-area-inset-bottom));
	background-color: var(--dd-surface);
	border-top: 1rpx solid var(--dd-line-soft);
	box-shadow: 0 -4rpx 20rpx rgba(0, 0, 0, 0.05);
	z-index: 100;
}

.share-btn {
	width: 120rpx;
	height: 88rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4rpx;
	background-color: var(--dd-surface);
	border: 1px solid var(--dd-nav);
	border-radius: $uni-radius-btn;
	transition: all 0.2s ease;

	&:active {
		background-color: var(--dd-line);
	}

	&::after {
		border: none;
	}
}

.share-text {
	font-size: $uni-font-size-sm;
	color: var(--dd-nav);
}

.bar-right {
	flex: 1;
}

.action-btn {
	width: 100%;
	height: 88rpx;
	line-height: 88rpx;
	background: var(--dd-action-primary);
	color: var(--dd-action-primary-text);
	font-size: $uni-font-size-lg;
	font-weight: 500;
	border-radius: $uni-radius-btn;
	border: none;
	box-shadow: var(--dd-shadow-card);
	transition: all 0.2s ease;

	&:active {
		transform: scale(0.98);
		opacity: 0.9;
	}

	&[disabled] {
		background: var(--dd-line-soft);
		color: var(--dd-text-muted);
		box-shadow: none;
	}

	&::after {
		border: none;
	}
}
.action-btn:not([disabled]):hover,
.action-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
