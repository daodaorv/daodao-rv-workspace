<template>
	<view class="order-detail-page" :style="navigationStyle">
		<view class="detail-nav">
			<button class="nav-back" aria-label="退出详情" @tap="returnToOrderList()">
				<u-icon name="arrow-left" size="20" color="#20242b"></u-icon>
				<text class="nav-title">{{ nativeNavigation ? '返回订单' : '订单详情' }}</text>
			</button>
		</view>

		<scroll-view scroll-y class="detail-scroll">
			<view v-if="orderLoaded" class="content-container">
				<!-- 状态卡片 -->
				<view class="status-card" :class="`status-${normalizeStatus(order.status)}`">
					<view class="status-main">
						<view class="status-icon">
							<u-icon :name="statusMeta.icon" size="22" color="var(--order-status-icon)"></u-icon>
						</view>
						<text class="status-title">{{ order.isSpecialOffer ? '特惠租车 · ' : '' }}{{ statusMeta.title }}</text>
					</view>
					<text v-if="statusMeta.desc && !isClosedOrder" class="status-desc">{{ statusMeta.desc }}</text>
					<text v-if="order.cancellationRequestStatus === 'pending'" class="detail-warning">取消申请待审核，当前订单暂停交付</text>
					<text v-else-if="order.cancellationRequestStatus === 'rejected'" class="detail-warning">取消申请未通过</text>
				</view>

				<view v-if="order.bookingRefunds?.length" class="detail-card">
					<view class="card-header"><text class="card-title">{{ order.orderType === 'campsite' ? '营地' : '旅游' }}退款记录</text></view>
					<view v-for="refund in order.bookingRefunds" :key="refund.refundNo" class="info-item"><text>{{ refund.refundNo }}</text><text>¥{{ refund.amount }} · {{ refund.statusText }}</text></view>
				</view>
				<view v-if="orderTransactions.length" class="detail-card">
					<view class="card-header"><text class="card-title">支付与退款记录</text></view>
					<view v-for="item in orderTransactions" :key="item.id" class="info-item">
						<text class="label">{{ item.kind === 'refund' ? '退款' : '支付' }} · {{ getOrderTransactionMethod(item.method) }}</text>
						<text class="value">¥{{ item.amount.toFixed(2) }} · {{ getOrderTransactionStatus(item) }}</text>
					</view>
				</view>

				<view v-if="refundSummaryCard" class="detail-card refund-summary-card">
					<view class="card-header"><text class="card-title">退款进度</text><text class="refund-status">{{ refundSummaryCard.statusText }}</text></view>
					<view class="total-row refund-total"><text class="total-label">退款总额</text><text class="total-amount">¥{{ refundSummaryCard.totalAmount }}</text></view>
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

				<!-- 车辆/营位卡片 -->
				<view class="detail-card vehicle-card" @tap="goToVehicle">
					<view class="card-header">
						<text class="card-title">{{ bookingDisplay.title }}</text>
					</view>
					<view class="vehicle-body">
						<image class="vehicle-img" :src="order.vehicleImage" mode="aspectFit" @error="useVehiclePlaceholder"></image>
						<view class="vehicle-info">
							<text class="v-name">{{ order.vehicleName }}</text>
							<text v-if="order.vehicleSpec" class="v-spec">{{ order.vehicleSpec }}</text>
						</view>
					</view>
				</view>

				<!-- 行程卡片 (Timeline Visual) -->
				<view class="detail-card trip-card">
					<view class="card-header">
						<text class="card-title">行程安排</text>
						<text class="day-badge">{{ order.orderType === 'campsite' ? (order.nights || duration) + '晚' : duration + '天' }}</text>
					</view>
					<view class="trip-row">
						<view class="trip-point">
							<view class="time-label">{{ bookingDisplay.start }}</view>
							<text class="time-val">{{ formatTime(order.pickupTime) }}</text>
							<text class="date-val">{{ formatDate(order.pickupTime) }}</text>
							<text class="store-val">{{ order.pickupStoreName }}</text>
						</view>

						<view class="trip-point right">
							<view class="time-label">{{ bookingDisplay.end }}</view>
							<text class="time-val">{{ formatTime(order.returnTime) }}</text>
							<text class="date-val">{{ formatDate(order.returnTime) }}</text>
							<text class="store-val">{{ order.returnStoreName }}</text>
						</view>
					</view>
				</view>

				<view v-if="unifiedAcceptanceEnabled && routeOrderType === 'vehicle' && currentOrderId && !isClosedOrder && !canPay" class="detail-card">
					<view class="card-header"><text class="card-title">车辆交接</text></view>
					<button class="inline-btn" @tap="openVehicleAcceptance">车辆交接验收与签字</button>
				</view>
				<view v-if="showContractCard" class="detail-card">
					<view class="card-header"><text class="card-title">合同签署</text></view>
					<view v-if="contractLoadFailed" class="details-section">
						<text>合同状态加载失败</text>
						<button class="inline-btn" @tap="refreshOrder">重新加载</button>
					</view>
					<view v-else-if="!contractCards.length" class="info-item"><text class="label">租赁主合同</text><text class="value">待现场发起</text></view>
					<view v-for="contract in contractCards" :key="contract.id" class="details-section">
						<view class="info-item">
							<text class="label">{{ contract.title || '租赁主合同' }}</text>
							<text class="value">{{ contract.display.status }}</text>
						</view>
						<text v-if="contract.display.warning" class="detail-warning">{{ contract.display.warning }}</text>
						<button v-if="contract.display.canSign && !isClosedOrder" class="inline-btn" @tap="openContract(contract)">签署合同</button>
						<button v-else class="inline-btn" @tap="openContractList">查看合同</button>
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
							<view class="fee-item"><text class="fee-name">{{ order.orderType === 'tour' ? '团期费用' : '车辆租金' }} ({{ duration }}天)</text><text class="fee-amount">¥{{ Number(order.rentalFee || 0).toFixed(2) }}</text></view>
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
							<text class="total-label">{{ canPay && !vehicleChangeTopUp ? '待付金额' : '订单金额' }}</text>
							<text class="total-amount">¥{{ Number(order.actualAmount).toFixed(2) }}</text>
						</view>
					</view>
				</view>

				<view v-if="order.specialOfferReturnSettlement" class="detail-card">
					<view class="card-header"><text class="card-title">{{ order.specialOfferReturnSettlement.reason === 'wrong_store' ? '错还门店费用结算' : '逾期还车费用结算' }}</text></view>
					<view v-for="item in specialOfferSettlementItems" :key="item.label" class="info-item">
						<text class="label">{{ item.label }}</text><text class="value">{{ item.amount }}</text>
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
				<view v-if="routeOrderType === 'vehicle' && guarantees?.length" class="detail-card">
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
						<button
							v-if="aftersaleTimelineCard.items.length > 1"
							class="timeline-toggle"
							:aria-expanded="showFullTimeline"
							@tap="showFullTimeline = !showFullTimeline"
						>{{ showFullTimeline ? '收起记录' : '查看全部' }}</button>
					</view>
					<view class="aftersale-timeline-list">
						<view
							v-for="item in visibleTimelineItems"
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

			</view>
			<view v-else class="detail-empty">
				<text>{{ orderLoadError || '正在加载订单详情' }}</text>
				<button v-if="orderLoadError && currentOrderId" class="inline-btn" @tap="refreshOrder">重新加载</button>
			</view>
		</scroll-view>

		<!-- 底部操作栏 (Fixed) -->
		<view class="bottom-bar">
			<CustomerServiceEntry class="service-btn" :order-id="['rental', 'vehicle'].includes(order.orderType) ? order.id : undefined">
				<image class="vi-icon" src="/static/icons/customer-service.png" mode="aspectFit" />
				<text>联系客服</text>
			</CustomerServiceEntry>
			<view v-if="orderLoaded" class="action-group">
				<!-- 租赁中状态的操作按钮 -->
				<button v-if="isOrderInProgress(order.status)" class="btn ghost" @tap="goToReport">车辆异常</button>
				<button v-if="isOrderInProgress(order.status) && !order.isSpecialOffer" class="btn primary" @tap="goToRenewal">续租</button>

				<!-- 其他状态的按钮 -->
				<button v-if="canCancel" class="btn ghost" @tap="cancelOrder">{{ cancellationActionLabel }}</button>
				<button v-if="canPay" class="btn primary" @tap="goToPayment">{{ paymentActionText }}</button>
				<button v-if="ratingAction" class="btn ghost" @tap="openRating">{{ ratingAction.text }}</button>
				<button v-if="order.status === 'completed'" class="btn ghost" @tap="rebook">再次预订</button>
			</view>
		</view>
		<PaymentPasswordPrompt ref="paymentPasswordPrompt" />
	</view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import CustomerServiceEntry from '@/components/CustomerServiceEntry.vue'
import { getRentalRefundSummaryCard } from './refund-summary';
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue';
import PaymentPasswordPrompt from '../../components/PaymentPasswordPrompt.vue';
const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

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
import { getStatusConfig, canPayOrder, canCancelOrder, isOrderInProgress, normalizeStatus } from '@/utils/orderStatus';
import { buildTransferProofRetryUrl, getTransferProofReviewSummary } from './payment-review';
import { buildAftersaleSummaryCard, buildAftersaleTimelineCard, canStartGuaranteePayment, canStartIncidentPayment, getAdditionalChargeStatusText, getGuaranteeStatusText, getGuaranteeTypeText, getIncidentPaymentStatusText } from './aftersale-summary';
import { getRentalFeeGroup, rentalFeeGroupsForDisplay } from './rental-fee-display';
import { isCustomerContract } from '@/utils/customer-contract';
import { describeElectronicContract } from './electronic-contract-display';
import { getNativePaymentProvider, getPaymentAuthCode } from '@/utils/native-payment';
import { getCampsiteOrderCacheKey } from '@/utils/campsite';
import { getTourOrderCacheKey } from '@/utils/tour';
import { resolveVehicleImageUrl } from '@/utils/image-url';
import { specialOrderIdentity } from '@/utils/special-offer';
import { rebookRental } from './rebook-rental';
import { getOrderRatingAction } from './rating-navigation';
import { returnToOrderList } from '@/utils/order-list-navigation';
import type { OrderTransaction } from '@/api/wallet';
import { getOrderTransactionMethod, getOrderTransactionStatus } from '@/utils/order-transaction-display';

const unifiedAcceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true';
function openVehicleAcceptance() {
  uni.navigateTo({ url: '/pages/order/acceptance?orderId=' + encodeURIComponent(currentOrderId.value) });
}
const routeOrderType = ref('vehicle');
const currentOrderId = ref(''); // 保存当前订单ID，用于刷新
const orderLoaded = ref(false);
const orderLoadError = ref('');
const showFullTimeline = ref(false);
const vehiclePlaceholder = '/static/default-vehicle.png';
const guarantees = ref<OrderGuarantee[] | null>(null);
const electronicContracts = ref<OrderElectronicContract[] | null>(null);
const contractLoadFailed = ref(false);
const contractCards = computed(() => (electronicContracts.value ?? []).filter(isCustomerContract).map(contract => ({ ...contract, display: describeElectronicContract(contract) })));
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

const specialOfferSettlementItems = computed(() => {
	const settlement = order.value.specialOfferReturnSettlement;
	if (!settlement) return [];
	const rows = [
		{ label: '普通租赁重算租金', cents: settlement.rentalCents },
		{ label: '已付套餐抵扣', cents: -settlement.rentalCreditCents },
		{ label: '原约定路线异地还车费', cents: settlement.scheduledRouteCents }
	];
	if (settlement.reason === 'wrong_store') rows.push(
		{ label: '错还路线异地还车费', cents: settlement.wrongRouteCents },
		{ label: '车辆调拨运输费', cents: settlement.transportCents }
	);
	rows.push({ label: '重算补款合计', cents: settlement.amountDueCents });
	return rows.map(({ label, cents }) => ({ label, amount: `${cents < 0 ? '-' : ''}¥${(Math.abs(cents) / 100).toFixed(2)}` }));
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
		orderType: orderData.orderType || routeOrderType.value,
		...specialOrderIdentity(orderData),
		specialOfferReturnSettlement: orderData.specialOfferReturnSettlement ?? null,
		vehicleName: orderData.vehicleName || orderData.vehicle?.name || (isCampsiteOrder ? '未知营位' : '未知车辆'),
		vehicleImage: resolveVehicleImageUrl(orderData.vehicle?.images?.[0] || orderData.vehicle?.image),
		vehicleSpec: isCampsiteOrder
			? orderData.vehicle?.model || '营位信息'
			: [
				orderData.vehicleBrand || orderData.vehicle?.brand,
				orderData.vehicle?.specifications?.seats && `${orderData.vehicle.specifications.seats}座`
			].filter(Boolean).join(' · '),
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
		vehicleId: orderData.vehicleId || orderData.vehicle?.id || '',
		hasRated: orderData.hasRated,
		ratingId: orderData.ratingId ?? null,
		paymentSummary: orderData.paymentSummary ?? null,
		paymentItems: Array.isArray(orderData.paymentItems) ? orderData.paymentItems : [],
		refundItems: Array.isArray(orderData.refundItems) ? orderData.refundItems : [],
		cancellationRequestStatus: orderData.cancellationRequestStatus ?? null,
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

	if (isTourOrder || isCampsiteOrder) order.value.bookingRefunds = orderData.refunds || [];
	if (isTourOrder) {
		order.value.vehicleName = orderData.tour?.title || order.value.vehicleName;
		order.value.vehicleImage = resolveVehicleImageUrl(orderData.tour?.image);
		order.value.vehicleSpec = [
			orderData.tour?.days && `${orderData.tour.days}天`,
			orderData.tour?.destination || orderData.storeName
		].filter(Boolean).join(' · ');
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
	orderLoaded.value = true;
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
const openContract = (contract: OrderElectronicContract) => isCustomerContract(contract) && uni.navigateTo({ url: `/pages/contracts/sign?id=${encodeURIComponent(contract.id)}` });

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
	if (order.value?.isSpecialOffer || !isOrderInProgress(order.value?.status)) return null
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

onLoad((options: any) => {

	// 支持通过 id 或 orderNo 参数加载订单详情
	const orderId = options.id || options.orderNo;
	const cachedOrder = orderId
		? uni.getStorageSync(getCampsiteOrderCacheKey(orderId)) || uni.getStorageSync(getTourOrderCacheKey(orderId))
		: null;
	routeOrderType.value = options.orderType || cachedOrder?.orderType || 'vehicle';

	// 数据校验：必须提供订单ID
	if (!orderId) {
		orderLoadError.value = '缺少订单编号';
		return;
	}

	currentOrderId.value = orderId;
});

const refreshOrder = async () => {
	if (!currentOrderId.value) return;
	orderLoadError.value = '';
	try {
		await fetchAndApplyOrderDetail(currentOrderId.value);
	} catch (error: unknown) {
		logger.error('加载订单详情失败:', error);
		orderLoadError.value = '订单详情加载失败，请重试';
		if (orderLoaded.value) {
			uni.showToast({ title: '订单详情刷新失败', icon: 'none' });
		}
	}
};

onShow(refreshOrder);

// Computed Properties
const statusMeta = computed(() => {
	const config = getStatusConfig(order.value.status);
	return {
		title: config.name,
		desc: config.description || '',
		icon: config.icon
	};
});

const isClosedOrder = computed(() => ['cancelled', 'refunded'].includes(normalizeStatus(order.value.status)));
const showContractCard = computed(() => routeOrderType.value === 'vehicle' && (
	contractCards.value.length > 0 ||
	(!isClosedOrder.value && !canPay.value && (electronicContracts.value !== null || contractLoadFailed.value))
));

const bookingDisplay = computed(() => {
	switch (order.value.orderType) {
		case 'campsite':
			return { title: '预订营位', start: '入住', end: '离店' };
		case 'tour':
			return { title: '预订团期', start: '出发', end: '结束' };
		default:
			return { title: '预订车辆', start: '取车', end: '还车' };
	}
});

const duration = computed(() => {
	return dayjs(order.value.returnTime).diff(dayjs(order.value.pickupTime), 'day');
});

const canCancel = computed(() => order.value.cancellationRequestStatus !== 'pending' && canCancelOrder(order.value.status));
const vehicleChangeTopUp = computed(() => routeOrderType.value === 'vehicle' && ['paid', 'ready'].includes(normalizeStatus(order.value.status))
	? Number(order.value.paymentReconciliation?.topUpAmount ?? 0)
	: 0);
const canPay = computed(() => order.value.cancellationRequestStatus !== 'pending' && (canPayOrder(order.value.status) || vehicleChangeTopUp.value > 0));
const cancellationRequiresReview = computed(() => routeOrderType.value === 'vehicle' && (
	['paid', 'confirmed', 'ready'].includes(normalizeStatus(order.value.status)) || order.value.paymentItems?.length > 0
));
const cancellationActionLabel = computed(() => cancellationRequiresReview.value ? '申请取消' : '取消订单');
const orderTransactions = computed<OrderTransaction[]>(() => [
	...(order.value.paymentItems ?? []),
	...(order.value.refundItems ?? [])
]);
const refundSummaryCard = computed(() => getRentalRefundSummaryCard(order.value.refundSummary));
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
const paymentActionText = computed(() => vehicleChangeTopUp.value > 0 ? '补付换车差价' : paymentReviewSummary.value?.actionText ?? '去支付');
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
const visibleTimelineItems = computed(() => {
	const items = aftersaleTimelineCard.value?.items ?? [];
	return showFullTimeline.value ? items : items.slice(0, 1);
});

// Methods
const useVehiclePlaceholder = () => {
	if (order.value.vehicleImage !== vehiclePlaceholder) order.value.vehicleImage = vehiclePlaceholder;
};

const formatTime = (str: string) => dayjs(str).format('HH:mm');
const formatDate = (str: string) => dayjs(str).format('MM月DD日');

const cancelOrder = async () => {
	if (!canCancel.value) return;
	try {
		const res = await uni.showModal({
			title: cancellationActionLabel.value,
			content: cancellationRequiresReview.value
				? order.value.isSpecialOffer
					? '已付款后主动取消将扣留套餐费，已付增选收费原路退回。提交后可在订单详情查看审核和退款进度。'
					: '提交后由管理端审核，退款进度可在订单详情查看。'
				: '确定要取消当前订单吗？'
		});
		if (!res.confirm || !canCancel.value) return;
		if (order.value.orderType === 'campsite') {
			await cancelCampsiteBooking(order.value.orderNo);
		} else if (order.value.orderType === 'tour') {
			await cancelTourBooking(order.value.orderNo);
		} else {
			const result = await cancelOrderApi(order.value.id);
			if (result.cancellationRequestStatus === 'pending') {
				order.value.cancellationRequestStatus = 'pending';
				uni.showToast({ title: '已提交取消申请', icon: 'success' });
				return;
			}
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
	if (!vehicleChangeTopUp.value && paymentReviewSummary.value?.actionText) {
		goToTransferProofRetry();
		return;
	}

	uni.navigateTo({
		url: `/pages/order/pay?orderNo=${order.value.orderNo}&amount=${vehicleChangeTopUp.value || order.value.totalAmount}&orderType=${order.value.orderType || routeOrderType.value}`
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

const ratingAction = computed(() => order.value.status === 'completed' ? getOrderRatingAction(order.value) : null);

const openRating = () => {
	if (ratingAction.value) uni.navigateTo({ url: ratingAction.value.url });
};

const rebook = () => {
	if (order.value.orderType === 'tour') {
		uni.navigateTo({
			url: `/pages/business/tour/detail?id=${encodeURIComponent(order.value.vehicleId)}`
		});
		return;
	}
	if (order.value.orderType === 'campsite') {
		uni.navigateTo({
			url: `/pages/business/campsite/detail?id=${order.value.vehicleId}`
		});
		return;
	}
	void rebookRental(order.value);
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
	if (order.value.isSpecialOffer || !isOrderInProgress(order.value.status)) return;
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
	height: calc(100vh - var(--window-top, 0px));
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.detail-nav {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	min-height: var(--navigation-row);
	padding: var(--navigation-top) max(16rpx, var(--navigation-right)) 0 max(16rpx, var(--navigation-left));
	background: $uni-bg-color-card;
	border-bottom: 1rpx solid $uni-border-color;
}

.nav-back {
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 44px;
	line-height: normal;
	padding: 0 16rpx;
	margin: 0;
	background: transparent;

	&::after { border: 0; }
}

.nav-title {
	font-size: 32rpx;
	color: $uni-text-color;
	font-weight: 600;
}

.detail-scroll {
	flex: 1 1 auto;
	height: 0;
}

.content-container {
	padding: 24rpx 28rpx 12rpx;
}

.status-card {
	--order-status-icon: #{$dd-text-secondary};
	--order-status-background: #{$dd-line-soft};

	&.status-pending {
		--order-status-icon: #{$dd-orange-600};
		--order-status-background: #{$dd-orange-100};
	}

	&.status-in_use {
		--order-status-icon: #{$dd-teal-700};
		--order-status-background: #{$dd-teal-100};
	}

	&.status-suspended,
	&.status-settled_pending_payment {
		--order-status-icon: #{$dd-warning};
		--order-status-background: #{$dd-warning-soft};
	}
	padding: 32rpx;
	margin-bottom: 20rpx;
	border-radius: 24rpx;
	background: $uni-bg-color-card;
	border: 1rpx solid $uni-border-color;

	.status-main {
		display: flex;
		align-items: center;
		gap: 16rpx;
	}

	.status-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 72rpx;
		height: 72rpx;
		flex: 0 0 72rpx;
		border: 1rpx solid var(--order-status-icon);
		background: var(--order-status-background);
		border-radius: 50%;
	}

	.status-title {
		font-size: 38rpx;
		font-weight: 700;
		line-height: 1.3;
		color: $uni-text-color;
	}

	.status-desc {
		display: block;
		margin-top: 16rpx;
		font-size: 26rpx;
		line-height: 1.55;
		color: $uni-text-color-secondary;
	}
}

.detail-card {
	background-color: $uni-bg-color-card;
	border-radius: 20rpx;
	border: 1px solid $uni-border-color;
	padding: 28rpx;
	margin-bottom: 20rpx;
}

.refund-summary-card .fee-item {
	margin-top: 16rpx;
}

.refund-total {
	padding-bottom: 20rpx;
	border-bottom: 1rpx solid $uni-border-color;
}

.refund-status {
	border-radius: 20rpx;
	padding: 6rpx 16rpx;
	background: #f1f4f7;
	color: #435166;
	font-size: 24rpx;
}

.details-section,
.detail-empty {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 16rpx;
	font-size: 26rpx;
	color: $uni-text-color-secondary;
}

.details-section .info-item {
	width: 100%;
}

.details-section + .details-section {
	margin-top: 20rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid $uni-border-color;
}

.detail-empty {
	align-items: center;
	padding: 72rpx 28rpx;
}

.detail-warning {
	color: $uni-color-warning;
}

.inline-btn,
.timeline-toggle {
	margin: 0;
	padding: 0 20rpx;
	min-height: 64rpx;
	line-height: 64rpx;
	font-size: 25rpx;
	color: $uni-color-secondary;
	background: $dd-teal-50;
	border: 1rpx solid $uni-color-secondary;
	border-radius: 12rpx;

	&::after { border: 0; }
}

.payment-review-card {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
	border: 2rpx solid transparent;

	&.tone-info {
		background: $dd-teal-50;
		border-color: $dd-teal-100;
	}

	&.tone-success {
		background: $dd-success-soft;
		border-color: $dd-success-soft;
	}

	&.tone-warning {
		background: $dd-danger-soft;
		border-color: $dd-danger-soft;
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
	color: $uni-color-secondary;
	background: $dd-teal-100;
	white-space: nowrap;
}

.payment-review-card.tone-success .payment-review-pill {
	color: $uni-color-success;
	background: $dd-success-soft;
}

.payment-review-card.tone-warning .payment-review-pill {
	color: $uni-color-error;
	background: $dd-danger-soft;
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
	background: $uni-bg-color-card;
	color: $uni-color-secondary;
	border: 1rpx solid $uni-color-secondary;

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
	align-items: center;
	gap: $uni-spacing-md;
}

.vehicle-img {
	width: 160rpx;
	height: 120rpx;
	flex: 0 0 160rpx;
	border-radius: $uni-radius-sm;
	background-color: #F2F3F5;
}

.vehicle-info {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8rpx;

	.v-name { font-size: 30rpx; font-weight: 600; color: $uni-text-color; overflow-wrap: anywhere; }
	.v-spec { font-size: 24rpx; color: $uni-text-color-secondary; }
}

/* 行程卡片 */
.trip-row {
	display: flex;
	justify-content: space-between;
	align-items: stretch;
	gap: 16rpx;
}

.trip-point {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
	padding: 20rpx;
	border-radius: 14rpx;
	background: $uni-bg-color-grey;
	
	&.right { align-items: flex-end; text-align: right; }
	
	.time-label { font-size: 22rpx; color: $uni-text-color-secondary; margin-bottom: 4rpx; }
	.time-val { font-size: 36rpx; font-weight: bold; color: $uni-text-color; font-family: 'DIN Alternate'; }
	.date-val { font-size: 24rpx; color: $uni-text-color; margin-bottom: 4rpx; }
	.store-val { font-size: 24rpx; color: $uni-text-color-secondary; overflow-wrap: anywhere; }
}

.day-badge {
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
	background: $dd-teal-100;
	font-size: 24rpx;
	color: $uni-color-secondary;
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
	align-items: flex-start;
	gap: 16rpx;
	font-size: 26rpx;
	line-height: 1.45;
	color: $uni-text-color-secondary;

	&.discount { color: #FF4D4F; }

	.fee-amount { font-weight: 500; text-align: right; }
}

.fee-group {
	display: flex;
	flex-direction: column;
	gap: 12rpx;
	padding: 16rpx;
	background: $uni-bg-color-grey;
	border-radius: 12rpx;
}

.fee-group-heading {
	display: flex;
	justify-content: space-between;
	gap: 16rpx;
	font-size: 26rpx;
	font-weight: 600;
	color: $uni-text-color;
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
	gap: 16rpx;
	font-size: 26rpx;
	line-height: 1.5;

	.label { color: $uni-text-color-secondary; }
	.value { color: $uni-text-color; text-align: right; overflow-wrap: anywhere; }

	.value-box {
		display: flex;
		align-items: center;
		gap: $uni-spacing-sm;
	}

	.copy-btn {
		font-size: 20rpx;
		color: $uni-color-secondary;
		border: 1rpx solid $uni-color-secondary;
		padding: 2rpx 10rpx;
		border-radius: 6rpx;
	}
}

.bottom-bar {
	flex-shrink: 0;
	background-color: #FFFFFF;
	padding: 16rpx 28rpx;
	padding-bottom: calc(16rpx + env(safe-area-inset-bottom));
	border-top: 1rpx solid $uni-border-color;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}

.service-btn {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4rpx;
	min-height: 72rpx;
	justify-content: center;
	font-size: 22rpx;
	color: $uni-text-color-secondary;
}

.action-group {
	display: flex;
	gap: 12rpx;
}

.btn {
	margin: 0;
	height: 88rpx;
	line-height: 86rpx;
	padding: 0 28rpx;
	border-radius: $uni-radius-btn;
	font-size: 26rpx;

	&.ghost {
		background: #FFFFFF;
		color: $uni-text-color;
		border: 1rpx solid $uni-border-color;
	}

	&.primary {
		background: $uni-color-primary;
		color: var(--dd-action-primary-text);
		border: 1rpx solid $uni-color-primary;
		font-weight: bold;
		&:not([disabled]):hover,
		&:not([disabled]):active {
			color: var(--dd-action-primary-interactive-text);
			background: var(--dd-orange-700);
		}
	}

	&:active {
		transform: scale(0.98);
	}

	&::after { border: none; }
}

.vi-icon { width: 44rpx; height: 44rpx; flex-shrink: 0; }
</style>
