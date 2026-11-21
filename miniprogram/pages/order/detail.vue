<template>
	<view class="order-detail-page">
		<!-- 沉浸式头部背景 -->
		<view class="header-bg" :style="{ background: statusMeta.bgGradient }">
			<view class="bg-mask"></view>
		</view>

		<!-- 导航栏占位 (透明) -->
		<view :style="{ height: statusBarHeight + 44 + 'px' }">
			<!-- 这里可以放自定义返回按钮 -->
			<view class="nav-back" :style="{ top: statusBarHeight + 8 + 'px' }" @tap="goBack">
				<u-icon name="arrow-left" size="20" color="#FFFFFF"></u-icon>
				<text class="nav-title">订单详情</text>
			</view>
		</view>

		<scroll-view scroll-y class="detail-scroll">
			<view class="content-container">
				<button v-if="unifiedAcceptanceEnabled && routeOrderType === 'vehicle' && currentOrderId" @tap="openVehicleAcceptance">车辆交接验收与签字</button>
				<view v-if="routeOrderType === 'vehicle' && (electronicContracts !== null || contractLoadFailed)" class="detail-card">
					<view class="card-header"><text class="card-title">合同签署</text></view>
					<view v-if="contractLoadFailed" class="info-item"><text class="value">合同状态加载失败，请下拉刷新重试</text></view>
					<view v-else-if="!contractCards.length" class="info-item"><text class="label">租赁主合同</text><text class="value">待现场发起</text></view>
					<view v-for="contract in contractCards" :key="contract.id" class="info-item">
						<text class="label">{{ contract.title || '租赁主合同' }}</text><text class="value">{{ contract.display.status }}</text>
						<text v-if="contract.display.warning" class="value">{{ contract.display.warning }}</text>
						<button v-if="contract.display.canSign" size="mini" @tap="openContract(contract)">签署合同</button>
						<button v-else size="mini" @tap="openContractList">查看合同</button>
					</view>
				</view>
				<!-- 状态卡片 -->
				<view class="status-card">
					<view class="status-main">
						<u-icon :name="statusMeta.icon" size="32" color="#FFFFFF"></u-icon>
						<text class="status-title">{{ statusMeta.title }}</text>
					</view>
					<text class="status-desc">{{ statusMeta.desc }}</text>
					
					<!-- 状态操作栏 (仅在部分状态显示) -->
					<view v-if="showStatusActions" class="status-actions">
						<button v-if="canCancel" class="status-btn ghost" @tap="cancelOrder">取消订单</button>
						<button v-if="canPay" class="status-btn primary" @tap="goToPayment">{{ paymentActionText }}</button>
					</view>
				</view>

				<view v-if="refundSummaryCard" class="detail-card refund-summary-card">
					<view class="card-header"><text class="card-title">退款进度</text></view>
					<view class="fee-item"><text class="fee-name">退款总额</text><text class="fee-amount">¥{{ refundSummaryCard.totalAmount }}</text></view>
					<view class="fee-item"><text class="fee-name">状态</text><text class="fee-amount">{{ refundSummaryCard.statusText }}</text></view>
					<view v-if="refundSummaryCard.reasonText" class="fee-item"><text class="fee-name">退款原因</text><text class="fee-amount">{{ refundSummaryCard.reasonText }}</text></view>
					<view v-if="refundSummaryCard.hasRefundOrders && refundSummaryCard.settlement" class="fee-item"><text class="fee-name">结算状态</text><text class="fee-amount">{{ refundSummaryCard.settlement.statusText }}</text></view>
					<view v-if="refundSummaryCard.settlement" class="fee-item"><text class="fee-name">押金退款</text><text class="fee-amount">¥{{ refundSummaryCard.settlement.depositAmount }}</text></view>
					<view v-if="refundSummaryCard.settlement" class="fee-item"><text class="fee-name">优惠权益返还</text><text class="fee-amount">¥{{ refundSummaryCard.settlement.benefitRefundAmount }}</text></view>
					<view v-if="refundSummaryCard.settlement" class="fee-item"><text class="fee-name">权益返还状态</text><text class="fee-amount">{{ refundSummaryCard.settlement.benefitStatusText }}</text></view>
				</view>

				<view
					v-if="paymentReviewSummary"
					class="detail-card payment-review-card"
					:class="`tone-${paymentReviewSummary.tone}`"
				>
					<view class="payment-review-header">
						<view class="payment-review-copy">
							<text class="payment-review-title">{{ paymentReviewSummary.title }}</text>
							<text class="payment-review-desc">{{ paymentReviewSummary.description }}</text>
						</view>
						<text class="payment-review-pill">{{ paymentReviewStatusText }}</text>
					</view>
					<view v-if="paymentReviewSummary.remark" class="payment-review-remark">
						<text class="remark-label">审核意见</text>
						<text class="remark-value">{{ paymentReviewSummary.remark }}</text>
					</view>
					<button
						v-if="paymentReviewSummary.actionText && canPay"
						class="payment-review-btn"
						@tap="goToTransferProofRetry"
					>
						{{ paymentReviewSummary.actionText }}
					</button>
				</view>

				<view v-if="aftersaleSummaryCard" class="detail-card aftersale-summary-card">
					<view class="card-header">
						<text class="card-title">{{ aftersaleSummaryCard.title }}</text>
					</view>
					<view class="aftersale-summary-list">
						<view
							v-for="row in aftersaleSummaryCard.rows"
							:key="row.label"
							class="aftersale-summary-row"
						>
							<text class="summary-label">{{ row.label }}</text>
							<text class="summary-value">{{ row.value }}</text>
						</view>
					</view>
				</view>

				<view v-if="aftersaleTimelineCard" class="detail-card aftersale-timeline-card">
					<view class="card-header">
						<text class="card-title">{{ aftersaleTimelineCard.title }}</text>
					</view>
					<view class="aftersale-timeline-list">
						<view
							v-for="item in aftersaleTimelineCard.items"
							:key="`${item.occurredAt}-${item.title}`"
							class="aftersale-timeline-item"
						>
							<view class="timeline-marker"></view>
							<view class="timeline-content">
								<view class="timeline-title-row">
									<text class="timeline-title">{{ item.title }}</text>
									<text v-if="item.amountText" class="timeline-amount">{{ item.amountText }}</text>
								</view>
								<text v-if="item.description" class="timeline-desc">{{ item.description }}</text>
								<view class="timeline-meta">
									<text class="timeline-time">{{ item.occurredAt }}</text>
									<text class="timeline-status">{{ item.status }}</text>
								</view>
							</view>
						</view>
					</view>
				</view>

				<!-- 车辆/营位卡片 -->
				<view class="detail-card vehicle-card" @tap="goToVehicle">
					<view class="card-header">
						<text class="card-title">{{ order.orderType === 'campsite' ? '预订营位' : '预订车辆' }}</text>
						<u-icon name="arrow-right" size="12" color="#CCC"></u-icon>
					</view>
					<view class="vehicle-body">
						<image class="vehicle-img" :src="order.vehicleImage" mode="aspectFill"></image>
						<view class="vehicle-info">
							<text class="v-name">{{ order.vehicleName }}</text>
							<text class="v-spec">{{ order.vehicleSpec || '自动挡 | 4座2卧' }}</text>
							<view class="v-tags">
								<text class="tag">免费取消</text>
								<text class="tag" v-if="order.orderType !== 'campsite'">到店付</text>
							</view>
						</view>
					</view>
				</view>

				<!-- 行程卡片 (Timeline Visual) -->
				<view class="detail-card trip-card">
					<view class="trip-row">
						<view class="trip-point">
							<view class="time-label">{{ order.orderType === 'campsite' ? '入住' : '取车' }}</view>
							<text class="time-val">{{ formatTime(order.pickupTime) }}</text>
							<text class="date-val">{{ formatDate(order.pickupTime) }}</text>
							<text class="store-val">{{ order.pickupStoreName }}</text>
						</view>

						<view class="trip-duration">
							<view class="line"></view>
							<view class="day-badge">{{ order.orderType === 'campsite' ? (order.nights || duration) + '晚' : duration + '天' }}</view>
						</view>

						<view class="trip-point right">
							<view class="time-label">{{ order.orderType === 'campsite' ? '离店' : '还车' }}</view>
							<text class="time-val">{{ formatTime(order.returnTime) }}</text>
							<text class="date-val">{{ formatDate(order.returnTime) }}</text>
							<text class="store-val">{{ order.returnStoreName }}</text>
						</view>
					</view>
				</view>

				<!-- 费用明细 -->
				<view class="detail-card fee-card">
					<view class="card-header">
						<text class="card-title">费用明细</text>
					</view>
					<view class="fee-list">
						<!-- 营地订单费用明细 -->
						<template v-if="order.orderType === 'campsite'">
							<view class="fee-item">
								<text class="fee-name">营位费用 ({{ order.nights || duration }}晚)</text>
								<text class="fee-amount">¥{{ order.siteFee || 0 }}</text>
							</view>
							<view class="fee-item" v-if="order.cleaningFee > 0">
								<text class="fee-name">清洁费</text>
								<text class="fee-amount">¥{{ order.cleaningFee }}</text>
							</view>
							<view class="fee-item" v-if="order.insuranceFee > 0">
								<text class="fee-name">保险费用</text>
								<text class="fee-amount">¥{{ order.insuranceFee }}</text>
							</view>
							<view class="fee-item" v-if="order.servicesFee > 0">
								<text class="fee-name">附加服务</text>
								<text class="fee-amount">¥{{ order.servicesFee }}</text>
							</view>
						</template>

						<!-- 房车订单费用明细 -->
						<template v-else>
							<view class="fee-item"><text class="fee-name">车辆租金 ({{ duration }}天)</text><text class="fee-amount">¥{{ Number(order.rentalFee || 0).toFixed(2) }}</text></view>
							<template v-if="order.feeItems && order.feeItems.length">
								<view v-for="group in rentalFeeGroups" :key="group.name" class="fee-group">
									<view class="fee-group-heading"><text>{{ group.name }}</text><text>¥{{ group.total.toFixed(2) }}</text></view>
									<view v-for="item in group.items" :key="item.feeId || item.name" class="fee-item"><text class="fee-name">{{ item.name }}<text v-if="item.quantity && item.quantity > 1"> ×{{ item.quantity }}</text></text><text class="fee-amount">¥{{ feeItemAmount(item).toFixed(2) }}</text></view>
								</view>
							</template>
							<template v-else>
							<view v-if="order.storeServiceFee > 0" class="fee-item"><text class="fee-name">门店服务 · 门店服务费</text><text class="fee-amount">¥{{ Number(order.storeServiceFee).toFixed(2) }}</text></view>
							<view v-if="order.crossStoreReturnFee > 0" class="fee-item"><text class="fee-name">门店服务 · 异地还车费</text><text class="fee-amount">¥{{ Number(order.crossStoreReturnFee).toFixed(2) }}</text></view>
							<view class="fee-item" v-if="order.insuranceFee > 0">
								<text class="fee-name">保障服务 · {{ insurancePlanLabel || '保险费用' }}</text>
								<text class="fee-amount">¥{{ order.insuranceFee || 0 }}</text>
							</view>
							<view class="fee-item" v-if="order.serviceFee > 0">
								<text class="fee-name">增值服务 · {{ additionalServicesLabel || '服务费用' }}</text>
								<text class="fee-amount">¥{{ order.serviceFee || 0 }}</text>
							</view>
							</template>
						</template>

						<!-- 优惠减免（通用） -->
						<view class="fee-item discount" v-if="order.discountAmount > 0">
							<text class="fee-name">优惠减免</text>
							<text class="fee-amount">-¥{{ order.discountAmount }}</text>
						</view>
						<view class="divider"></view>
						<view class="total-row">
							<text class="total-label">实付金额</text>
							<text class="total-amount">¥{{ order.actualAmount }}</text>
						</view>
					</view>
				</view>

				<view v-if="order.inventoryDecisionStatus || order.paymentReconciliation" class="detail-card order-settlement-card">
					<view class="card-header"><text class="card-title">库存与支付</text></view>
					<view class="info-list">
						<view class="info-item"><text class="label">库存确认</text><text class="value">{{ order.inventoryDecisionStatus === 'confirmed' ? '已确认有车' : order.inventoryDecisionStatus === 'rejected' ? '已拒绝' : '待后台核实' }}</text></view>
						<view v-if="order.paymentDeadline" class="info-item"><text class="label">支付截止</text><text class="value">{{ formatTime(order.paymentDeadline) }}</text></view>
						<view v-if="order.paymentReconciliation" class="info-item"><text class="label">净收款</text><text class="value">¥{{ order.paymentReconciliation.netPaidAmount }}</text></view>
						<view v-if="order.paymentReconciliation?.topUpAmount > 0" class="info-item"><text class="label">待补款</text><text class="value">¥{{ order.paymentReconciliation.topUpAmount }}</text></view>
						<view v-if="order.paymentReconciliation?.refundAmount > 0" class="info-item"><text class="label">待退款</text><text class="value">¥{{ order.paymentReconciliation.refundAmount }}</text></view>
					</view>
				</view>
				<view v-if="routeOrderType === 'vehicle' && guarantees !== null" class="detail-card">
					<view class="card-header"><text class="card-title">保证金明细</text></view>
					<view v-for="item in guarantees" :key="item.guaranteeType" class="info-list">
						<view class="info-item">
							<text class="label">{{ getGuaranteeTypeText(item.guaranteeType) }}</text>
							<text class="value">{{ getGuaranteeStatusText(item.status) }}</text>
						</view>
						<view v-for="field in guaranteeAmountFields" :key="field.key" class="info-item">
							<text class="label">{{ field.label }}</text>
							<text class="value">{{ formatGuaranteeAmount(item[field.key]) }}</text>
						</view>
						<button
							v-if="canStartGuaranteePayment(item) && guaranteeProvider"
							size="mini"
							:disabled="guaranteePaymentBusy"
							@tap="payGuarantee(item)"
						>{{ guaranteeProvider === 'wechat' ? '微信支付' : '支付宝支付' }}</button>
						<button
							v-if="item.paymentNo && item.status === 'pending'"
							size="mini"
							:disabled="guaranteePaymentBusy"
							@tap="refreshGuaranteePayment(item.paymentNo)"
						>查询支付结果</button>
					</view>
				</view>
				<view v-if="renewalPayment" class="detail-card">
					<view class="card-header"><text class="card-title">续租待支付</text></view>
					<view class="info-item"><text>确认后30分钟内支付</text><text>¥{{ renewalPayment.totalAmount.toFixed(2) }}</text></view>
					<input v-model="renewalPassword" password type="number" :maxlength="6" placeholder="请输入6位支付密码" />
					<button :disabled="renewalPaying || !/^\d{6}$/.test(renewalPassword)" @tap="submitRenewalPayment">余额支付续租</button>
				</view>
				<view v-if="order.incidentTopUps?.length" class="detail-card">
					<view class="card-header"><text class="card-title">异常补款</text></view>
					<view v-for="item in order.incidentTopUps" :key="item.id">
						<view class="info-item"><text class="label">{{ item.reason }}</text><text class="value">¥{{ item.amount }} · {{ getIncidentPaymentStatusText(item) }}</text></view>
						<button v-if="canStartIncidentPayment(order.status, item) && !item.pendingPaymentNo" size="mini" :disabled="incidentPaymentBusy" @tap="payIncidentTopUp(item)">余额支付</button>
						<button v-if="canStartIncidentPayment(order.status, item) && guaranteeProvider" size="mini" :disabled="incidentPaymentBusy" @tap="payIncidentTopUp(item, true)">{{ guaranteeProvider === 'wechat' ? '微信支付' : '支付宝支付' }}</button>
						<button v-if="item.pendingPaymentNo" size="mini" :disabled="incidentPaymentBusy" @tap="refreshIncidentPayment(item.id)">查询支付结果</button>
					</view>
				</view>
				<view v-if="additionalCharges.length || additionalChargeLoadFailed" class="detail-card">
					<view v-if="additionalChargeLoadFailed">
						<text>附加费用加载失败。</text>
						<button :disabled="additionalChargeLoading" @tap="refreshAdditionalCharges(order.id)">{{ additionalChargeLoading ? '正在重试' : '重新加载附加费用' }}</button>
					</view>
					<view class="card-header"><text class="card-title">租赁附加费用</text></view>
					<view v-for="item in additionalCharges" :key="item.id">
						<view class="info-item">
							<text class="label">{{ item.reason }}</text>
							<text class="value">¥{{ (item.amount / 100).toFixed(2) }} · {{ getAdditionalChargeStatusText(item.status) }}</text>
						</view>
						<button v-if="item.status === 'pending_confirmation'" :disabled="additionalChargeBusy" @tap="confirmAdditionalCharge(item)">确认费用</button>
						<button v-if="item.status === 'pending_payment' && payingAdditionalChargeId !== item.id" :disabled="additionalChargeBusy" @tap="additionalChargePassword = ''; payingAdditionalChargeId = item.id">余额支付</button>
						<view v-if="item.status === 'pending_payment' && payingAdditionalChargeId === item.id">
							<input v-model="additionalChargePassword" password type="number" :maxlength="6" placeholder="请输入6位支付密码" />
							<button :disabled="additionalChargeBusy || additionalChargePassword.length !== 6" @tap="submitAdditionalChargePayment(item)">确认支付</button>
							<button :disabled="additionalChargeBusy" @tap="payingAdditionalChargeId = ''; additionalChargePassword = ''">取消</button>
						</view>
					</view>
				</view>

				<!-- 订单信息 -->
				<view class="detail-card info-card">
					<view class="card-header">
						<text class="card-title">订单信息</text>
					</view>
					<view class="info-list">
						<view class="info-item">
							<text class="label">订单编号</text>
							<view class="value-box">
								<text class="value">{{ order.orderNo }}</text>
								<text class="copy-btn" @tap="copyText(order.orderNo)">复制</text>
							</view>
						</view>
						<view class="info-item">
							<text class="label">下单时间</text>
							<text class="value">{{ order.createdAt }}</text>
						</view>
						<view class="info-item">
							<text class="label">联系人</text>
							<text class="value">{{ order.contactName }} {{ order.contactPhone }}</text>
						</view>
					</view>
				</view>
			</view>
			
			<view class="bottom-safe-area"></view>
		</scroll-view>

		<!-- 底部操作栏 (Fixed) -->
		<view class="bottom-bar">
			<view class="service-btn" @tap="contactService">
				<u-icon name="server-man" size="20" color="#4E5969"></u-icon>
				<text>客服</text>
			</view>
			<view class="action-group">
				<!-- 租赁中状态的操作按钮 -->
				<button v-if="isOrderInProgress(order.status)" class="btn ghost" @tap="goToReport">车辆异常</button>
				<button v-if="isOrderInProgress(order.status)" class="btn primary" @tap="goToRenewal">续租</button>

				<!-- 其他状态的按钮 -->
				<button v-if="canCancel" class="btn ghost" @tap="cancelOrder">取消订单</button>
				<button v-if="canPay" class="btn primary" @tap="goToPayment">{{ paymentActionText }}</button>
				<button v-if="order.status === 'completed'" class="btn ghost" @tap="rebook">再次预订</button>
			</view>
		</view>
		<PaymentPasswordPrompt ref="paymentPasswordPrompt" />
	</view>
</template>

<script setup lang="ts">
import { getRentalRefundSummaryCard } from './refund-summary';
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue';
import PaymentPasswordPrompt from '../../components/PaymentPasswordPrompt.vue';
const paymentPasswordPrompt = ref<InstanceType<typeof PaymentPasswordPrompt> | null>(null);
import { onLoad, onShow } from '@dcloudio/uni-app';
import dayjs from 'dayjs';
import { cancelCampsiteBooking, getCampsiteBookingDetail } from '@/api/campsite';
import { cancelTourBooking, getTourBookingDetail } from '@/api/tour';
import {
	getOrderDetail, getOrderGuarantees, getOrderGuaranteePaymentStatus, payOrderGuaranteeOnline, getOrderElectronicContracts,
	getIncidentTopUps, getIncidentTopUpPaymentStatus, payIncidentTopUpOnline, payIncidentTopUpByWallet, payRenewalByWallet, cancelOrder as cancelOrderApi,
	getRentalAdditionalCharges, confirmRentalAdditionalCharge, payRentalAdditionalCharge, type RentalAdditionalCharge,
	type OrderElectronicContract, type OrderGuarantee
} from '@/api/order';
import { getPaymentStatus } from '@/api/payment';
import { getStatusConfig, canPayOrder, canCancelOrder, isOrderInProgress } from '@/utils/orderStatus';
import { buildTransferProofRetryUrl, getTransferProofReviewSummary } from './payment-review';
import { buildAftersaleSummaryCard, buildAftersaleTimelineCard, canStartGuaranteePayment, canStartIncidentPayment, getAdditionalChargeStatusText, getGuaranteeStatusText, getGuaranteeTypeText, getIncidentPaymentStatusText } from './aftersale-summary';
import { getRentalFeeGroup, rentalFeeGroupsForDisplay } from './rental-fee-display';
import { describeElectronicContract } from './electronic-contract-display';
import { getNativePaymentProvider, getPaymentAuthCode } from '@/utils/native-payment';
import { getCampsiteOrderCacheKey } from '@/utils/campsite';
import { getTourOrderCacheKey } from '@/utils/tour';

const statusBarHeight = ref(0);
const unifiedAcceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true';
function openVehicleAcceptance() {
  uni.navigateTo({ url: '/pages/order/acceptance?orderId=' + encodeURIComponent(currentOrderId.value) });
}
const routeOrderType = ref('vehicle');
const currentOrderId = ref(''); // 保存当前订单ID，用于刷新
const guarantees = ref<OrderGuarantee[] | null>(null);
const electronicContracts = ref<OrderElectronicContract[] | null>(null);
const contractLoadFailed = ref(false);
const contractCards = computed(() => (electronicContracts.value ?? []).map(contract => ({ ...contract, display: describeElectronicContract(contract) })));
const guaranteePaymentBusy = ref(false);
let guaranteeRefreshVersion = 0;
const guaranteeProvider = getNativePaymentProvider();
const additionalCharges = ref<RentalAdditionalCharge[]>([])
const additionalChargeLoadFailed = ref(false)
const additionalChargeLoading = ref(false)
const additionalChargeBusy = ref(false)
const payingAdditionalChargeId = ref('')
const additionalChargePassword = ref('')
const guaranteeAmountFields = [
	{ key: 'requiredAmount', label: '应缴' },
	{ key: 'paidAmount', label: '实付' },
	{ key: 'frozenAmount', label: '冻结' },
	{ key: 'deductedAmount', label: '扣减' },
	{ key: 'releasedAmount', label: '释放' },
	{ key: 'outstandingAmount', label: '待支付' }
] as const;
const formatGuaranteeAmount = (amount: number | null) => amount === null ? '待核实' : `¥${amount.toFixed(2)}`;

const order = ref<any>({
	id: '1',
	orderNo: 'ORD20241206001',
	status: 'unknown',
	vehicleName: '上汽大通RG10 生活家V90',
	vehicleImage: '/static/场景推荐2.jpg',
	vehicleSpec: '自动挡 | 4座2卧 | 2.0T柴油',
	pickupTime: '2024-12-10 10:00:00',
	returnTime: '2024-12-12 10:00:00',
	pickupStoreName: '深圳宝安店',
	returnStoreName: '深圳宝安店',
	rentalFee: 1200,
	insuranceFee: 0,
	serviceFee: 0,
	insurancePlan: null,
	insurancePlanName: '',
	additionalServices: [],
	discountAmount: 0,
	totalAmount: 1360,
	createdAt: '2024-12-06 14:30:20',
	contactName: '张三',
	contactPhone: '13800138000',
	paymentSummary: null,
	refundSummary: null,
	transferProofSubmitted: false,
	latestTransferProofReviewStatus: null,
	latestTransferProofReviewRemark: null,
	aftersaleSummary: null,
	aftersaleTimeline: []
});

const normalizeAdditionalServices = (value: any) => {
	if (!Array.isArray(value)) {
		return [];
	}

	return value
		.filter((item) => item && typeof item === 'object')
		.map((item) => ({
			id: typeof item.id === 'string' ? item.id.trim() : '',
			name: typeof item.name === 'string' ? item.name.trim() : '',
			quantity: Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 1,
			perDay: Boolean(item.perDay),
			price: Number.isFinite(Number(item.price)) ? Number(item.price) : 0,
			totalPrice: Number.isFinite(Number(item.totalPrice)) ? Number(item.totalPrice) : 0
		}))
		.filter((item) => item.id && item.name && item.quantity > 0);
};

const feeItemAmount = (item: any) => Number(item.amount ?? ((item.amountCents || 0) / 100));
const rentalFeeGroups = computed(() => {
	const items = Array.isArray(order.value.feeItems) ? order.value.feeItems : [];
	return rentalFeeGroupsForDisplay.map(name => {
		const matched = items.filter((item: any) => getRentalFeeGroup(item.feeType || item.group) === name);
		return { name, items: matched, total: matched.reduce((sum: number, item: any) => sum + feeItemAmount(item), 0) };
	}).filter(group => group.items.length);
});

const applyOrderPayload = (orderData: any) => {
	const isCampsiteOrder = orderData.orderType === 'campsite';
	const isTourOrder = orderData.orderType === 'tour';

	let feeDetails: any = {};
	if (isCampsiteOrder && orderData.campsiteFeeDetails) {
		feeDetails = {
			siteFee: orderData.campsiteFeeDetails.siteFee || 0,
			cleaningFee: orderData.campsiteFeeDetails.cleaningFee || 0,
			insuranceFee: orderData.campsiteFeeDetails.insuranceFee || 0,
			servicesFee: orderData.campsiteFeeDetails.servicesFee || 0,
			discountAmount: orderData.campsiteFeeDetails.couponDiscount || 0,
			nights: orderData.campsiteFeeDetails.nights || 1
		};
	} else if (isTourOrder && orderData.tourFeeDetails) {
		feeDetails = {
			rentalFee: Number((orderData.tourFeeDetails.adultFee || 0) + (orderData.tourFeeDetails.childFee || 0)),
			serviceFee: Number((orderData.tourFeeDetails.insuranceFee || 0) + (orderData.tourFeeDetails.servicesFee || 0)),
			discountAmount: Number(orderData.tourFeeDetails.couponDiscount || 0)
		};
	} else {
		const serviceFee = Number(orderData.serviceFee ?? 0);
		const discountAmount = (orderData.totalAmount || 0) - (orderData.actualAmount || 0);
		feeDetails = {
			rentalFee: Number(orderData.rentalFee ?? ((orderData.totalAmount || 0) - serviceFee)),
			insuranceFee: Number(orderData.insuranceFee || 0),
			serviceFee,
			discountAmount
		};
	}

	order.value = {
		id: orderData.id,
		orderNo: orderData.orderNo,
		status: typeof orderData.status === 'string' ? orderData.status : orderData.status?.code,
		orderType: orderData.orderType || 'vehicle',
		vehicleName: orderData.vehicleName || orderData.vehicle?.name || (isCampsiteOrder ? '未知营位' : '未知车辆'),
		vehicleImage: orderData.vehicle?.images?.[0] || '/static/logo.png',
		vehicleSpec: isCampsiteOrder
			? orderData.vehicle?.model || '营位信息'
			: `${orderData.vehicleBrand || orderData.vehicle?.brand || ''} | ${orderData.vehicle?.specifications?.seats || ''}座`,
		pickupTime: orderData.startDate || orderData.pickupTime,
		returnTime: orderData.endDate || orderData.returnTime,
		pickupStoreName: orderData.storeName || orderData.pickupStore?.name || (isCampsiteOrder ? '未知营地' : '未知门店'),
		returnStoreName: orderData.returnStoreName || orderData.returnStore?.name || (isCampsiteOrder ? '未知营地' : '未知门店'),
		totalAmount: orderData.actualAmount ?? orderData.totalAmount ?? 0,
		actualAmount: orderData.actualAmount ?? orderData.totalAmount ?? 0,
		inventoryDecisionStatus: orderData.inventoryDecisionStatus ?? 'pending',
		inventoryDecisionReason: orderData.inventoryDecisionReason ?? null,
		paymentDeadline: orderData.paymentDeadline ?? null,
		pricingVersion: orderData.pricingVersion ?? 1,
		paymentReconciliation: orderData.paymentReconciliation ?? null,
		createdAt: dayjs(orderData.createdAt).format('YYYY-MM-DD HH:mm:ss'),
		contactName: orderData.contactName || '未知',
		contactPhone: orderData.contactPhone || '未知',
		vehicleId: orderData.vehicle?.id || '',
		paymentSummary: orderData.paymentSummary ?? null,
		refundSummary: orderData.refundSummary ?? null,
		insurancePlan: orderData.insurancePlan ?? null,
		insurancePlanName: orderData.insurancePlanName || orderData.insurancePlan?.name || '',
		additionalServices: normalizeAdditionalServices(orderData.additionalServices),
			feeItems: Array.isArray(orderData.feeItems) ? orderData.feeItems : [],
			feeGroups: orderData.feeGroups && typeof orderData.feeGroups === 'object' ? orderData.feeGroups : {},
		incidentTopUps: [],
		transferProofSubmitted: Boolean(orderData.transferProofSubmitted),
		latestTransferProofReviewStatus: orderData.latestTransferProofReviewStatus ?? null,
		latestTransferProofReviewRemark: orderData.latestTransferProofReviewRemark ?? null,
		aftersaleSummary: orderData.aftersaleSummary ?? null,
		aftersaleTimeline: Array.isArray(orderData.aftersaleTimeline) ? orderData.aftersaleTimeline : [],
		...feeDetails
	};

	if (isTourOrder) {
		order.value.vehicleName = orderData.tour?.title || order.value.vehicleName;
		order.value.vehicleImage = orderData.tour?.image || order.value.vehicleImage;
		order.value.vehicleSpec = `${orderData.tour?.days || 0}澶? | ${orderData.tour?.destination || orderData.storeName || ''}`;
		order.value.pickupStoreName = orderData.tour?.destination || order.value.pickupStoreName;
		order.value.returnStoreName = orderData.tour?.destination || order.value.returnStoreName;
		order.value.vehicleId = orderData.tour?.id || order.value.vehicleId;
	}
};

const fetchAndApplyOrderDetail = async (orderIdOrOrderNo: string) => {
	let orderData: any =
		routeOrderType.value === 'campsite'
			? await getCampsiteBookingDetail(orderIdOrOrderNo)
			: routeOrderType.value === 'tour'
				? (await getTourBookingDetail(orderIdOrOrderNo)).data
				: await getOrderDetail(orderIdOrOrderNo);
	const orderStatus = typeof orderData?.status === 'string' ? orderData.status : orderData?.status?.code;
	if (routeOrderType.value === 'vehicle' && orderStatus === 'pending') {
		const payment = orderData.paymentSummary;
		if (payment?.paymentStatus === 'pending' && ['wechat', 'alipay'].includes(payment.paymentMethod) && payment.paymentNo) {
			try {
				const latestPayment = await getPaymentStatus(payment.paymentNo);
				if (latestPayment.status === 'success') orderData = await getOrderDetail(orderIdOrOrderNo);
			} catch (error) {
				logger.error('在线支付查单暂不可用', error);
			}
		}
	}

	if (!orderData?.id || !orderData?.orderNo || !orderData?.status) {
		throw new Error('订单数据不完整');
	}

	applyOrderPayload(orderData);
	if (routeOrderType.value === 'vehicle') {
		try { await refreshGuarantees(orderData.id) } catch (error) { logger.error('加载保证金明细失败', error) }
		try {
			electronicContracts.value = await getOrderElectronicContracts(orderData.id)
			contractLoadFailed.value = false
		} catch (error) {
			electronicContracts.value = null
			contractLoadFailed.value = true
			logger.error('加载合同状态失败', error)
			uni.showToast({ title: '合同状态加载失败，请刷新重试', icon: 'none' })
		}
		try { order.value.incidentTopUps = (await getIncidentTopUps(orderData.id)).items } catch { order.value.incidentTopUps = [] }
		await refreshAdditionalCharges(orderData.id)
	}
	logger.debug('成功加载订单详情', { orderIdOrOrderNo, order: order.value });
};

async function refreshAdditionalCharges(orderId: string) {
	if (!orderId || additionalChargeLoading.value) return
	additionalChargeLoading.value = true
	try {
		additionalCharges.value = await getRentalAdditionalCharges(orderId)
		additionalChargeLoadFailed.value = false
	} catch (error) {
		additionalCharges.value = []
		additionalChargeLoadFailed.value = true
		logger.error('加载附加费用失败', error)
	} finally {
		additionalChargeLoading.value = false
	}
}

const refreshGuarantees = async (orderId: string) => {
	const version = ++guaranteeRefreshVersion;
	const { items } = await getOrderGuarantees(orderId);
	if (version === guaranteeRefreshVersion) guarantees.value = items;
};

const openContractList = () => uni.navigateTo({ url: '/pages/contracts/index' });
const openContract = (contract: OrderElectronicContract) => uni.navigateTo({ url: `/pages/contracts/sign?id=${encodeURIComponent(contract.id)}` });

const confirmGuaranteePayment = async (orderId: string, paymentNo: string) => {
	const { status } = await getOrderGuaranteePaymentStatus(orderId, paymentNo)
		.finally(() => refreshGuarantees(orderId));
	if (status === 'success') {
		uni.showToast({ title: '保证金支付已确认', icon: 'success' });
		return;
	}
	const title = status === 'failed' || status === 'cancelled'
		? '保证金支付未完成'
		: '保证金支付待确认，请稍后查询';
	uni.showToast({ title, icon: 'none' });
};

const refreshGuaranteePayment = async (paymentNo: string) => {
	if (guaranteePaymentBusy.value) return;
	guaranteePaymentBusy.value = true;
	try {
		await confirmGuaranteePayment(order.value.id, paymentNo);
	} catch (error) {
		logger.error('查询保证金支付结果失败', error);
		uni.showToast({ title: '暂无法确认支付结果，请稍后查询', icon: 'none' });
	} finally {
		guaranteePaymentBusy.value = false;
	}
};

const payGuarantee = async (item: OrderGuarantee) => {
	const provider = guaranteeProvider;
	if (!provider || !canStartGuaranteePayment(item) || guaranteePaymentBusy.value) return;
	const orderId = order.value.id;
	guaranteePaymentBusy.value = true;
	let paymentNo: string | undefined;
	try {
		const authCode = await getPaymentAuthCode(provider);
		const payment = await payOrderGuaranteeOnline(orderId, { guaranteeType: item.guaranteeType, provider, authCode });
		paymentNo = payment.paymentNo;
		if (payment.paymentParams) {
			await new Promise<void>(resolve => {
				uni.requestPayment({
					...payment.paymentParams,
					provider: provider === 'wechat' ? 'wxpay' : 'alipay',
					complete: () => resolve()
				} as UniApp.RequestPaymentOptions);
			});
		}
		await confirmGuaranteePayment(orderId, paymentNo);
	} catch (error) {
		logger.error('保证金支付处理失败', error);
		if (!paymentNo) {
			try { await refreshGuarantees(orderId); } catch (refreshError) { logger.error('刷新保证金明细失败', refreshError); }
		}
		uni.showToast({
			title: paymentNo ? '暂无法确认支付结果，请稍后查询' : '暂未发起保证金支付，请稍后重试',
			icon: 'none'
		});
	} finally {
		guaranteePaymentBusy.value = false;
	}
};

function applyAdditionalChargeStatus(id: string, status: RentalAdditionalCharge['status']) {
	additionalCharges.value = additionalCharges.value.map(charge => charge.id === id ? { ...charge, status } : charge)
}

async function confirmAdditionalCharge(item: RentalAdditionalCharge) {
	if (additionalChargeBusy.value || item.status !== 'pending_confirmation') return
	additionalChargeBusy.value = true
	try {
		const decision = await uni.showModal({ title: '确认附加费用', content: `${item.reason}：¥${(item.amount / 100).toFixed(2)}` })
		if (!decision.confirm) return
		const { data } = await confirmRentalAdditionalCharge(item.id)
		applyAdditionalChargeStatus(data.id, data.status)
	} catch {
		uni.showToast({ title: '确认附加费用失败', icon: 'none' })
	} finally {
		additionalChargeBusy.value = false
	}
}

async function submitAdditionalChargePayment(item: RentalAdditionalCharge) {
	if (additionalChargeBusy.value || item.status !== 'pending_payment' || payingAdditionalChargeId.value !== item.id ||
		!/^\d{6}$/.test(additionalChargePassword.value)) return
	additionalChargeBusy.value = true
	try {
		const { data } = await payRentalAdditionalCharge(item.id, additionalChargePassword.value)
		applyAdditionalChargeStatus(data.id, data.status)
		payingAdditionalChargeId.value = ''
		uni.showToast({ title: '附加费用支付成功', icon: 'success' })
	} catch {
		uni.showToast({ title: '附加费用支付失败', icon: 'none' })
	} finally {
		additionalChargePassword.value = ''
		additionalChargeBusy.value = false
	}
}

const renewalPassword = ref('')
const renewalPaying = ref(false)
const renewalPayment = computed(() => {
	if (!isOrderInProgress(order.value?.status)) return null
	const item = order.value?.aftersaleSummary?.renewals?.payable
	return typeof item?.id === 'string' && typeof item.totalAmount === 'number' && item.paymentDeadline ? item : null
})
async function submitRenewalPayment() {
	const item = renewalPayment.value
	if (!item || renewalPaying.value || !/^\d{6}$/.test(renewalPassword.value)) return
	if (Date.now() >= Date.parse(item.paymentDeadline)) {
		renewalPassword.value = ''
		uni.showToast({ title: '续租支付已超时', icon: 'none' })
		return
	}
	renewalPaying.value = true
	try {
		await payRenewalByWallet(item.id, renewalPassword.value)
		uni.showToast({ title: '续租支付成功', icon: 'success' })
	} catch (error) {
		uni.showToast({ title: error instanceof Error ? error.message : '续租支付失败', icon: 'none' })
	} finally {
		renewalPassword.value = ''
		try { if (currentOrderId.value) await fetchAndApplyOrderDetail(currentOrderId.value) }
		finally { renewalPaying.value = false }
	}
}

const incidentPaymentBusy = ref(false)
const reloadIncidentOrder = async () => {
	if (currentOrderId.value) await fetchAndApplyOrderDetail(currentOrderId.value)
}
const verifyIncidentPayment = async (id: string) => {
	const result = await getIncidentTopUpPaymentStatus(id)
	uni.showToast({ title: result.status === 'paid' ? '补款成功' : '暂未核实到账，请稍后查询', icon: result.status === 'paid' ? 'success' : 'none' })
}
const refreshIncidentPayment = async (id: string) => {
	if (incidentPaymentBusy.value) return
	incidentPaymentBusy.value = true
	try { await verifyIncidentPayment(id) }
	catch { uni.showToast({ title: '暂无法查询，请稍后再试', icon: 'none' }) }
	finally { try { await reloadIncidentOrder() } finally { incidentPaymentBusy.value = false } }
}
const payIncidentTopUp = async (item: { id: string; status: string; expiresAt: string | null; pendingPaymentNo: string | null }, online = false) => {
	if (incidentPaymentBusy.value) return
	if (!canStartIncidentPayment(order.value?.status, item) || (!online && item.pendingPaymentNo)) {
		uni.showToast({ title: item.pendingPaymentNo ? '请先查询原支付结果' : '该补款单已不可发起支付', icon: 'none' })
		return
	}
	incidentPaymentBusy.value = true
	try {
		if (online) {
			const provider = guaranteeProvider
			if (!provider) return
			const authCode = await getPaymentAuthCode(provider)
			const payment = await payIncidentTopUpOnline(item.id, provider, authCode)
			if (payment.paymentParams) await new Promise<void>(resolve => uni.requestPayment({ ...payment.paymentParams,
				provider: provider === 'wechat' ? 'wxpay' : 'alipay', complete: () => resolve()
			} as UniApp.RequestPaymentOptions))
			await verifyIncidentPayment(item.id)
			return
		}
		const input = await paymentPasswordPrompt.value?.ask()
		if (!input) return
		await payIncidentTopUpByWallet(item.id, input)
		uni.showToast({ title: '补款成功', icon: 'success' })
	} catch (error) {
		logger.error('异常补款支付失败', error)
		uni.showToast({ title: online ? '暂无法确认补款结果，请稍后查询' : '补款支付失败', icon: 'none' })
	} finally {
		try { await reloadIncidentOrder() } finally { incidentPaymentBusy.value = false }
	}
}

onLoad(async (options: any) => {
	const sys = uni.getSystemInfoSync();
	statusBarHeight.value = sys.statusBarHeight || 0;

	// 支持通过 id 或 orderNo 参数加载订单详情
	const orderId = options.id || options.orderNo;
	const cachedOrder = orderId
		? uni.getStorageSync(getCampsiteOrderCacheKey(orderId)) || uni.getStorageSync(getTourOrderCacheKey(orderId))
		: null;
	routeOrderType.value = options.orderType || cachedOrder?.orderType || 'vehicle';

	// 数据校验：必须提供订单ID
	if (!orderId) {
		logger.error('缺少订单ID参数');
		uni.showToast({
			title: '订单参数错误',
			icon: 'none',
			duration: 2000
		});
		setTimeout(() => {
			uni.navigateBack();
		}, 1500);
		return;
	}

	currentOrderId.value = orderId; // 保存订单ID用于后续刷新

	try {
		await fetchAndApplyOrderDetail(orderId);
	} catch (error: unknown) {
		const errorMessage = error instanceof Error ? error.message : '加载失败';
		logger.error('加载订单详情失败:', error);
		uni.showToast({
			title: errorMessage,
			icon: 'none',
			duration: 2000
		});
		setTimeout(() => {
			uni.navigateBack();
		}, 1500);
	}
});

// 页面显示时刷新订单状态（支付完成后返回会触发）
onShow(async () => {
	if (currentOrderId.value) {
		try {
			await fetchAndApplyOrderDetail(currentOrderId.value);
		} catch (error: unknown) {
			logger.error('刷新订单详情失败:', error);
		}
	}
});

// Computed Properties
const statusMeta = computed(() => {
	const config = getStatusConfig(order.value.status);
	return {
		title: config.name,
		desc: config.description || '',
		icon: config.icon,
		bgGradient: config.bgGradient || 'linear-gradient(135deg, #999999 0%, #BBBBBB 100%)'
	};
});

const duration = computed(() => {
	return dayjs(order.value.returnTime).diff(dayjs(order.value.pickupTime), 'day');
});

const canCancel = computed(() => canCancelOrder(order.value.status));
const canPay = computed(() => canPayOrder(order.value.status));
const refundSummaryCard = computed(() => getRentalRefundSummaryCard(order.value.refundSummary));
const showStatusActions = computed(() => canCancel.value || canPay.value);
const paymentReviewSummary = computed(() => getTransferProofReviewSummary(order.value));
const paymentReviewStatusText = computed(() => {
	switch (paymentReviewSummary.value?.kind) {
		case 'rejected':
			return '需处理';
		case 'approved':
			return '已通过';
		case 'pending':
			return '待审核';
		default:
			return '';
	}
});
const paymentActionText = computed(() => paymentReviewSummary.value?.actionText ?? '去支付');
const insurancePlanLabel = computed(() => {
	const planName = order.value.insurancePlan?.name || order.value.insurancePlanName || '';
	return typeof planName === 'string' ? planName.trim() : '';
});
const additionalServicesLabel = computed(() => {
	const services = normalizeAdditionalServices(order.value.additionalServices);
	return services.map((service) => `${service.name}x${service.quantity}`).join('、');
});
const aftersaleSummaryCard = computed(() => buildAftersaleSummaryCard(order.value.aftersaleSummary));
const aftersaleTimelineCard = computed(() => buildAftersaleTimelineCard(order.value.aftersaleTimeline));

// Methods
const goBack = () => uni.navigateBack();

const formatTime = (str: string) => dayjs(str).format('HH:mm');
const formatDate = (str: string) => dayjs(str).format('MM月DD日');

const cancelOrder = async () => {
	if (!canCancel.value) return;
	try {
		const res = await uni.showModal({
			title: '确认取消',
			content: '确定要取消当前订单吗？'
		});
		if (!res.confirm || !canCancel.value) return;
		if (order.value.orderType === 'campsite') {
			await cancelCampsiteBooking(order.value.orderNo);
		} else if (order.value.orderType === 'tour') {
			await cancelTourBooking(order.value.orderNo);
		} else {
			await cancelOrderApi(order.value.id);
		}
		uni.showToast({ title: '订单已取消', icon: 'success' });
		order.value.status = 'cancelled';
	} catch (error) {
		logger.error('取消订单失败', error);
		uni.showToast({ title: '取消订单失败', icon: 'none' });
	}
};

const goToPayment = () => {
	if (!canPay.value) return;
	if (paymentReviewSummary.value?.actionText) {
		goToTransferProofRetry();
		return;
	}

	uni.navigateTo({
		url: `/pages/order/pay?orderNo=${order.value.orderNo}&amount=${order.value.totalAmount}&orderType=${order.value.orderType || routeOrderType.value}`
	});
};

const goToTransferProofRetry = () => {
	if (!canPay.value) return;
	if (!order.value.orderNo) {
		uni.showToast({ title: '缺少订单编号', icon: 'none' });
		return;
	}

	uni.navigateTo({
		url: buildTransferProofRetryUrl(order.value)
	});
};

const rebook = () => {
	if (order.value.orderType === 'campsite') {
		uni.navigateTo({
			url: `/pages/business/campsite/detail?id=${order.value.vehicleId}`
		});
		return;
	}
	if (!order.value.vehicleId) {
		uni.showToast({ title: '缺少车辆信息', icon: 'none' });
		return;
	}
	uni.navigateTo({
		url: `/pages/vehicle/detail?id=${order.value.vehicleId}`
	});
};

const contactService = () => {
	uni.makePhoneCall({
		phoneNumber: '400-123-4567',
		fail: () => uni.showToast({ title: '拨号失败', icon: 'none' })
	});
};

const goToVehicle = () => {
	if (order.value.orderType === 'campsite') {
		uni.navigateTo({
			url: `/pages/business/campsite/detail?id=${order.value.vehicleId}`
		});
		return;
	}
	if (order.value.orderType === 'tour') {
		uni.navigateTo({
			url: `/pages/business/tour/detail?id=${order.value.vehicleId}`
		});
		return;
	}
	if (!order.value.vehicleId) {
		uni.showToast({ title: '缺少车辆信息', icon: 'none' });
		return;
	}
	uni.navigateTo({
		url: `/pages/vehicle/detail?id=${order.value.vehicleId}`
	});
};

// 租赁中状态的操作方法
const goToRenewal = () => {
	if (!isOrderInProgress(order.value.status)) return;
	uni.navigateTo({
		url: `/pages/order/renewal?orderId=${order.value.id}&orderNo=${order.value.orderNo}`
	});
};

const goToReport = () => {
	if (!isOrderInProgress(order.value.status)) return;
	uni.navigateTo({
		url: `/pages/order/report?orderId=${order.value.id}&orderNo=${order.value.orderNo}`
	});
};

const copyText = (text: string) => {
	uni.setClipboardData({
		data: text,
		success: () => uni.showToast({ title: '已复制' })
	});
};
</script>

<style scoped lang="scss">
.order-detail-page {
	min-height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.header-bg {
	position: fixed;
	top: 0;
	left: 0;
	width: 100%;
	height: 400rpx;
	z-index: 0;
}

.nav-back {
	position: fixed;
	left: 32rpx;
	z-index: 100;
	display: flex;
	align-items: center;
	gap: 8rpx;
	
	.nav-title {
		font-size: 32rpx;
		color: #FFFFFF;
		font-weight: 600;
	}
}

.detail-scroll {
	flex: 1;
	height: 0;
	position: relative;
	z-index: 1;
}

.content-container {
	padding: 0 $uni-spacing-lg;
}

/* 状态卡片 */
.status-card {
	margin-top: 20rpx;
	margin-bottom: $uni-spacing-lg;
	color: #FFFFFF;
	
	.status-main {
		display: flex;
		align-items: center;
		gap: 12rpx;
		margin-bottom: 8rpx;
	}
	
	.status-title {
		font-size: 40rpx;
		font-weight: bold;
	}
	
	.status-desc {
		font-size: 26rpx;
		opacity: 0.9;
	}
	
	.status-actions {
		margin-top: $uni-spacing-md;
		display: flex;
		gap: 20rpx;
	}
	
	.status-btn {
		height: 64rpx;
		line-height: 64rpx;
		font-size: 26rpx;
		border-radius: 32rpx;
		padding: 0 32rpx;
		
		&.ghost {
			background: rgba(255,255,255,0.2);
			color: #FFFFFF;
			border: 1rpx solid rgba(255,255,255,0.4);
		}
		
		&.primary {
			background: #FFFFFF;
			color: $uni-color-primary;
			font-weight: bold;
			border: none;
		}
	}
}

/* 通用卡片 */
.detail-card {
	background-color: #FFFFFF;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-lg;
	margin-bottom: $uni-spacing-md;
	box-shadow: $uni-shadow-card;
}

.payment-review-card {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
	border: 2rpx solid transparent;

	&.tone-info {
		background: #f6fbff;
		border-color: #d9ecff;
	}

	&.tone-success {
		background: #f4fff6;
		border-color: #d7f2dd;
	}

	&.tone-warning {
		background: #fff7f7;
		border-color: #ffd7d7;
	}
}

.payment-review-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 20rpx;
}

.payment-review-copy {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.payment-review-title {
	font-size: 30rpx;
	font-weight: 700;
	color: $uni-text-color;
}

.payment-review-desc {
	font-size: 24rpx;
	line-height: 1.6;
	color: $uni-text-color-secondary;
}

.payment-review-pill {
	padding: 10rpx 18rpx;
	border-radius: 999rpx;
	font-size: 22rpx;
	font-weight: 600;
	color: #2563eb;
	background: rgba(37, 99, 235, 0.12);
	white-space: nowrap;
}

.payment-review-card.tone-success .payment-review-pill {
	color: #15803d;
	background: rgba(21, 128, 61, 0.12);
}

.payment-review-card.tone-warning .payment-review-pill {
	color: #dc2626;
	background: rgba(220, 38, 38, 0.12);
}

.payment-review-remark {
	display: flex;
	flex-direction: column;
	gap: 10rpx;
	padding: 18rpx 20rpx;
	border-radius: 18rpx;
	background: rgba(15, 23, 42, 0.04);

	.remark-label {
		font-size: 22rpx;
		font-weight: 600;
		color: $uni-text-color-secondary;
	}

	.remark-value {
		font-size: 26rpx;
		line-height: 1.6;
		color: $uni-text-color;
	}
}

.payment-review-btn {
	margin: 0;
	height: 80rpx;
	line-height: 80rpx;
	border-radius: 40rpx;
	font-size: 28rpx;
	font-weight: 600;
	background: $uni-color-primary-gradient;
	color: #FFFFFF;
	border: none;

	&::after {
		border: none;
	}
}

.aftersale-summary-card {
	border: 2rpx solid #d9ecff;
	background: #f8fbff;
}

.aftersale-summary-list {
	display: flex;
	flex-direction: column;
	gap: 18rpx;
}

.aftersale-summary-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 20rpx;
	padding: 16rpx 0;
	border-bottom: 1rpx solid rgba(15, 23, 42, 0.06);

	&:last-child {
		border-bottom: none;
	}

	.summary-label {
		flex: 0 0 140rpx;
		font-size: 24rpx;
		font-weight: 600;
		color: $uni-text-color-secondary;
	}

	.summary-value {
		flex: 1;
		text-align: right;
		font-size: 26rpx;
		line-height: 1.5;
		color: $uni-text-color;
		word-break: break-word;
	}
}

.aftersale-timeline-card {
	border: 2rpx solid #dbeafe;
	background: #ffffff;
}

.aftersale-timeline-list {
	display: flex;
	flex-direction: column;
	gap: 22rpx;
}

.aftersale-timeline-item {
	position: relative;
	display: flex;
	align-items: flex-start;
	gap: 18rpx;
}

.timeline-marker {
	flex: 0 0 18rpx;
	width: 18rpx;
	height: 18rpx;
	margin-top: 10rpx;
	border-radius: 50%;
	background: $uni-color-primary;
	box-shadow: 0 0 0 8rpx rgba(22, 119, 255, 0.08);
}

.timeline-content {
	flex: 1;
	min-width: 0;
	padding-bottom: 18rpx;
	border-bottom: 1rpx solid rgba(15, 23, 42, 0.06);
}

.aftersale-timeline-item:last-child .timeline-content {
	border-bottom: none;
	padding-bottom: 0;
}

.timeline-title-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16rpx;
}

.timeline-title {
	flex: 1;
	min-width: 0;
	font-size: 28rpx;
	line-height: 1.4;
	font-weight: 600;
	color: $uni-text-color;
	word-break: break-word;
}

.timeline-amount {
	flex: 0 0 auto;
	font-size: 26rpx;
	line-height: 1.4;
	font-weight: 700;
	color: #1677ff;
}

.timeline-desc {
	display: block;
	margin-top: 8rpx;
	font-size: 24rpx;
	line-height: 1.5;
	color: $uni-text-color-secondary;
	word-break: break-word;
}

.timeline-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-top: 10rpx;
}

.timeline-time,
.timeline-status {
	font-size: 22rpx;
	line-height: 1.4;
	color: $uni-text-color-placeholder;
	word-break: break-word;
}

.timeline-status {
	flex: 0 0 auto;
}

.card-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: $uni-spacing-md;

	.card-title {
		font-size: 30rpx;
		font-weight: bold;
		color: $uni-text-color;
	}
}

/* 车辆卡片 */
.vehicle-body {
	display: flex;
	gap: $uni-spacing-md;
}

.vehicle-img {
	width: 160rpx;
	height: 120rpx;
	border-radius: $uni-radius-sm;
	background-color: #F2F3F5;
}

.vehicle-info {
	flex: 1;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	
	.v-name { font-size: 30rpx; font-weight: bold; color: $uni-text-color; }
	.v-spec { font-size: 24rpx; color: $uni-text-color-secondary; }
	
	.v-tags {
		display: flex;
		gap: $uni-spacing-xs;

		.tag {
			font-size: 20rpx;
			color: $uni-color-primary;
			background-color: rgba(255, 159, 41, 0.1);
			padding: 2rpx $uni-spacing-xs;
			border-radius: 6rpx;
		}
	}
}

/* 行程卡片 */
.trip-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
}

.trip-point {
	display: flex;
	flex-direction: column;
	
	&.right { align-items: flex-end; text-align: right; }
	
	.time-label { font-size: 22rpx; color: $uni-text-color-secondary; margin-bottom: 4rpx; }
	.time-val { font-size: 36rpx; font-weight: bold; color: $uni-text-color; font-family: 'DIN Alternate'; }
	.date-val { font-size: 24rpx; color: $uni-text-color; margin-bottom: 4rpx; }
	.store-val { font-size: 22rpx; color: $uni-text-color-secondary; }
}

.trip-duration {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 0 20rpx;
	gap: $uni-spacing-xs;

	.line {
		width: 100%;
		height: 2rpx;
		background-color: $uni-border-color-light;
	}

	.day-badge {
		font-size: 20rpx;
		color: $uni-text-color-secondary;
		background-color: $uni-bg-color;
		padding: 2rpx $uni-spacing-sm;
		border-radius: 20rpx;
	}
}

/* 费用卡片 */
.fee-list {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-md;
}

.fee-item {
	display: flex;
	justify-content: space-between;
	font-size: 26rpx;
	color: $uni-text-color-secondary;

	&.discount { color: #FF4D4F; }

	.fee-amount { font-weight: 500; }
}

.divider {
	height: 1rpx;
	background-color: #F2F3F5;
	margin: $uni-spacing-md 0;
}

.total-row {
	display: flex;
	justify-content: space-between;
	align-items: center;

	.total-label { font-size: 28rpx; font-weight: bold; color: $uni-text-color; }
	.total-amount { font-size: 36rpx; font-weight: bold; color: $uni-color-primary; font-family: 'DIN Alternate'; }
}

/* 信息卡片 */
.info-list {
	display: flex;
	flex-direction: column;
	gap: $uni-spacing-md;
}

.info-item {
	display: flex;
	justify-content: space-between;
	font-size: 26rpx;

	.label { color: $uni-text-color-secondary; }
	.value { color: $uni-text-color; }

	.value-box {
		display: flex;
		align-items: center;
		gap: $uni-spacing-sm;
	}

	.copy-btn {
		font-size: 20rpx;
		color: $uni-color-primary;
		border: 1rpx solid $uni-color-primary;
		padding: 2rpx 10rpx;
		border-radius: 6rpx;
	}
}

.bottom-safe-area {
	height: 180rpx;
}

/* 底部操作栏 */
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	width: 100%;
	background-color: #FFFFFF;
	padding: 20rpx $uni-spacing-lg;
	padding-bottom: calc(20rpx + env(safe-area-inset-bottom));
	box-shadow: 0 -4rpx 20rpx rgba(0,0,0,0.05);
	display: flex;
	align-items: center;
	justify-content: space-between;
	z-index: 99;
}

.service-btn {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4rpx;
	font-size: 20rpx;
	color: $uni-text-color-secondary;
}

.action-group {
	display: flex;
	gap: 20rpx;
}

.btn {
	margin: 0;
	height: 80rpx;
	line-height: 80rpx;
	padding: 0 40rpx;
	border-radius: 40rpx;
	font-size: 28rpx;
	transition: all 0.3s ease;

	&.ghost {
		background: #FFFFFF;
		color: $uni-text-color;
		border: 1rpx solid $uni-border-color-light;
	}

	&.primary {
		background: $uni-color-primary-gradient;
		color: #FFFFFF;
		border: none;
		font-weight: bold;
		box-shadow: 0 4rpx 12rpx rgba(255, 159, 41, 0.3);
	}

	&:active {
		opacity: 0.8;
		transform: scale(0.98);
	}

	&::after { border: none; }
}
</style>
