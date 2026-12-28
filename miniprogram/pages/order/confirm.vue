<template>
	<view class="order-confirm-page">
		<view v-if="!pageReady" class="section confirmation-state">
			<text>{{ initializationError || (unconfirmedSubmission ? '订单提交结果待确认' : '正在核对预订信息') }}</text>
			<button v-if="unconfirmedSubmission" size="mini" @tap="checkSubmittedOrder()">查验订单</button>
			<button v-if="initializationError" size="mini" @tap="retryInitialization">重新加载</button>
			<button v-if="initializationError && isSpecialOffer" size="mini" @tap="showAllOffers">查看其他套餐</button>
		</view>
		<scroll-view v-else scroll-y class="content-scroll">
			<!-- 车辆信息 -->
			<view class="section">
				<view class="section-title">车辆信息</view>
				<view class="vehicle-info">
					<image class="vehicle-image" :src="orderData.vehicleImage" mode="aspectFill" @error="useVehicleImageFallback"></image>
					<view class="vehicle-details">
						<text class="vehicle-name">{{ orderData.vehicleName }}</text>
						<text class="vehicle-spec">{{ orderData.vehicleType }} | {{ orderData.seats }}座{{ orderData.beds }}卧</text>
					</view>
				</view>
			</view>

			<!-- 租赁信息 -->
			<view class="section">
				<view class="section-title">租赁信息</view>
				<view class="rental-info">
					<!-- 租期概览 -->
					<view class="rental-duration">
						<view class="duration-icon">
							<u-icon name="calendar-fill" size="20" color="var(--dd-nav)"></u-icon>
						</view>
						<view class="duration-info">
							<text class="duration-label">租期</text>
							<text class="duration-value">{{ rentalDays }}天</text>
							<text v-if="isSpecialOffer" class="duration-tip">(固定租期)</text>
						</view>
					</view>

					<picker v-if="isSpecialOffer" :range="returnStoreOptions" range-key="label" :value="returnStoreIndex" @change="onSpecialReturnStoreChange">
						<view class="time-picker-row">
							<text>还车门店</text>
							<text>{{ orderData.returnStore || '请选择还车门店' }}</text>
						</view>
					</picker>
					<text v-if="isSpecialOffer && !orderData.returnStoreId" class="tip-text">请先选择还车门店，再确认可用时段和价格</text>
					<!-- 特惠套餐：取车时间选择 -->
					<view v-if="isSpecialOffer" class="pickup-time-selector">
						<view class="selector-title">
							<u-icon name="calendar" size="18" color="var(--dd-nav)"></u-icon>
							<text class="title-text">选择取车时间</text>
						</view>
						<view class="selector-tip">
							<u-icon name="info" size="14" color="#999"></u-icon>
							<text class="tip-text">可选时间段：{{ formatDateRange(specialOfferData.availableTimeRange) }}</text>
						</view>

						<!-- 日期选择 -->
						<picker
							mode="date"
							:value="orderData.pickupDate"
							:start="specialOfferPickupStart"
							:end="specialOfferData.availableTimeRange.end"
							@change="onDateChange"
						>
							<view class="time-picker-row">
								<view class="picker-label">
									<u-icon name="calendar" size="16" color="#666"></u-icon>
									<text class="label-text">取车日期</text>
								</view>
								<view class="picker-value">
									<text class="value-text">{{ orderData.pickupDate }}</text>
									<u-icon name="arrow-right" size="16" color="#999"></u-icon>
								</view>
							</view>
						</picker>

						<!-- 时间选择 -->
						<picker
							mode="time"
							:value="orderData.pickupTime"
							:start="pickupWindow?.start || '00:00'"
							:end="pickupWindow?.end || '23:59'"
							:disabled="!pickupWindow"
							@change="onTimeChange"
						>
							<view class="time-picker-row">
								<view class="picker-label">
									<u-icon name="clock" size="16" color="#666"></u-icon>
									<text class="label-text">取车时间</text>
								</view>
								<view class="picker-value">
									<text class="value-text">{{ orderData.pickupTime }}</text>
									<u-icon name="arrow-right" size="16" color="#999"></u-icon>
								</view>
							</view>
						</picker>

						<text class="tip-text">{{ pickupWindow ? '可选取车时刻 ' + pickupWindow.start + ' 至 ' + pickupWindow.end : '此日暂无有效时刻，请更换日期或门店' }}</text>
						<!-- 自动计算提示 -->
						<view class="auto-calc-tip">
							<u-icon name="info-circle-fill" size="16" color="var(--dd-nav)"></u-icon>
							<text class="calc-tip-text">还车时间：{{ orderData.returnDate }} {{ orderData.returnTime }}</text>
						</view>
					</view>

					<!-- 取还车时间线 -->
					<view class="rental-timeline">
						<!-- 取车信息 -->
						<view class="timeline-item pickup">
							<view class="timeline-dot">
								<view class="dot-inner"></view>
							</view>
							<view class="timeline-content">
								<view class="timeline-header">
									<u-icon name="pushpin-fill" size="18" color="var(--dd-nav)"></u-icon>
									<text class="timeline-title">取车</text>
									<text v-if="isSpecialOffer" class="timeline-badge">固定门店</text>
								</view>
								<view class="timeline-detail">
									<view class="detail-item">
										<u-icon name="map-fill" size="14" color="#999"></u-icon>
										<text class="detail-text">{{ orderData.pickupLocation }}</text>
									</view>
									<view class="detail-item">
										<u-icon name="calendar" size="14" color="#999"></u-icon>
										<text class="detail-text">{{ orderData.pickupDate }} {{ orderData.pickupTime }}</text>
									</view>
								</view>
							</view>
						</view>

						<!-- 还车信息 -->
						<view class="timeline-item return">
							<view class="timeline-dot">
								<view class="dot-inner"></view>
							</view>
							<view class="timeline-content">
								<view class="timeline-header">
									<u-icon name="checkbox-mark" size="18" color="var(--dd-nav)"></u-icon>
									<text class="timeline-title">还车</text>
									<text v-if="isSpecialOffer" class="timeline-badge">{{ orderData.returnStoreId ? '已选门店' : '待选门店' }}</text>
								</view>
								<view class="timeline-detail">
									<view class="detail-item">
										<u-icon name="map-fill" size="14" color="#999"></u-icon>
										<text class="detail-text">{{ orderData.returnLocation || '请选择还车门店' }}</text>
									</view>
									<view class="detail-item">
										<u-icon name="calendar" size="14" color="#999"></u-icon>
										<text class="detail-text">{{ orderData.returnDate }} {{ orderData.returnTime }}</text>
									</view>
								</view>
							</view>
						</view>
					</view>

					<!-- 特惠套餐重要提示 -->
					<view v-if="isSpecialOffer" class="special-notice">
						<u-icon name="info-circle-fill" size="16" color="var(--dd-warning)"></u-icon>
						<text class="notice-text">套餐价已含约定路线的异地还车费。提交后还车门店不可更改，套餐不支持续租。逾期或错还将按普通租赁重算全部实际租期及相关费用。</text>
					</view>
				</view>
			</view>

			<view v-if="isSpecialOffer && serverPriceDetail" class="section">
				<view class="section-title">套餐说明</view>
				<view v-if="serverPriceDetail.announcement" class="notice-summary">{{ serverPriceDetail.announcement }}</view>
				<view v-for="item in serverPriceDetail.packageIncludes" :key="item.name" class="notice-summary">
					{{ item.name }}{{ item.description ? ' · ' + item.description : '' }}
				</view>
				<view v-for="(notice, index) in serverPriceDetail.bookingNotices" :key="index" class="notice-summary">{{ notice }}</view>
			</view>

			<!-- 费用中心四大收费板块 -->
			<view v-for="group in serviceFeeGroups" :key="group.type" class="section">
				<view class="section-title">{{ group.label }}</view>
				<view v-if="group.type === '保障服务'" class="insurance-list">
					<view 
						v-for="(plan, index) in insurancePlans" 
						:key="index"
						class="insurance-item"
						:class="{ selected: selectedInsurance === index }"
						@tap="selectInsurance(index)"
					>
						<view class="insurance-select">
							<u-icon 
								:name="selectedInsurance === index ? 'checkmark-circle-fill' : 'checkmark-circle'" 
								size="22" 
								:color="selectedInsurance === index ? 'var(--dd-action-primary)' : '#DDD'">
							</u-icon>
						</view>
						<view class="insurance-main">
							<view class="insurance-name-box">
								<text class="insurance-name">{{ plan.name }}</text>
								<text class="insurance-price">+¥{{ plan.price }}/天</text>
							</view>
						</view>
						<FeeDescriptionButton :fee="plan" @open="activeFee = $event" />
					</view>
				</view>
				<view class="services-list">
					<view 
						v-for="service in group.items"
						:key="service.id"
						class="service-item"
						@tap="toggleService(service.id)"
					>
						<view class="service-select">
							<u-icon 
								:name="service.selected ? 'checkmark-circle-fill' : 'checkmark-circle'" 
								size="22" 
								:color="service.selected ? 'var(--dd-action-primary)' : '#DDD'">
							</u-icon>
						</view>
						<view class="service-info">
							<text class="service-name">{{ service.name }}</text>
							<text class="service-price">+¥{{ service.price }}/{{ service.unit }}</text>
						</view>
						<FeeDescriptionButton :fee="service" @open="activeFee = $event" />
					</view>
				</view>
			</view>

			<!-- 仅展示适用于当前产品的优惠券 -->
			<view class="section coupon-section" @tap="selectCoupon">
				<view class="coupon-row">
					<text class="section-title">优惠券</text>
					<view class="coupon-value">
						<text class="coupon-text">{{ selectedCoupon ? selectedCoupon.name : '请选择' }}</text>
						<u-icon name="arrow-right" size="16" color="#999"></u-icon>
					</view>
				</view>
				<!-- 节省金额提示 -->
				<view v-if="selectedCoupon" class="savings-tip">
					<u-icon name="checkbox-mark" size="16" color="var(--dd-success)"></u-icon>
					<text v-if="selectedCoupon.couponKind === 'daily_rental_day'" class="savings-text">
						可抵扣{{ getApplicableRentalCouponDays(rentalDays, selectedCoupon.usableDays, selectedCoupon.remainingUnits) }}个租赁日
					</text>
					<text v-else class="savings-text">已为您节省 ¥{{ couponDiscount }}</text>
				</view>
			</view>

			<!-- 价格明细 -->
			<view class="section">
				<view class="section-title">价格明细</view>
				<view v-if="isSpecialOffer && !serverPriceDetail" class="tip-text">{{ quoteLoading ? '正在核对档期和费用' : quoteError || '请选择还车门店和取车时间后试算' }}</view>
				<view v-else class="price-detail">
					<view v-if="isSpecialOffer && Number(serverPriceDetail?.ordinaryReferencePrice) > 0" class="detail-row">
						<text class="detail-label">同程普通租车参考价</text>
						<text class="detail-value">¥{{ Number(serverPriceDetail?.ordinaryReferencePrice).toFixed(2) }}</text>
					</view>
					<view class="detail-row">
						<text v-if="isSpecialOffer" class="detail-label">{{ rentalDays }} 天套餐共</text>
						<text v-else class="detail-label">租金({{ rentalDays }}天 × ¥{{ orderData.dailyPrice }})</text>
						<text class="detail-value">¥{{ basePrice }}</text>
					</view>
					<view v-for="group in feeAmountGroups" :key="group.type" class="detail-row">
						<text class="detail-label">{{ group.type }}</text>
						<text class="detail-value">¥{{ group.amount.toFixed(2) }}</text>
					</view>
					<view v-if="selectedCoupon" class="detail-row discount">
						<text class="detail-label">优惠券抵扣</text>
						<text class="detail-value">-¥{{ couponDiscount }}</text>
					</view>
					<view v-if="Number(serverPriceDetail?.vehicleDepositAmount ?? 0) > 0" class="detail-row">
						<text class="detail-label">车辆保证金</text>
						<text class="detail-value">¥{{ Number(serverPriceDetail?.vehicleDepositAmount ?? 0).toFixed(2) }}</text>
					</view>
					<view v-if="Number(serverPriceDetail?.violationDepositAmount ?? 0) > 0" class="detail-row">
						<text class="detail-label">违章保证金</text>
						<text class="detail-value">¥{{ Number(serverPriceDetail?.violationDepositAmount ?? 0).toFixed(2) }}</text>
					</view>
					<view class="detail-row total">
						<text class="detail-label">租赁费用合计（不含保证金）</text>
						<text class="detail-value">¥{{ totalPrice }}</text>
					</view>
				</view>
			</view>

			<!-- 租车人资料 -->
			<view class="section renter-section">
				<view class="section-title">租车人资料</view>
				<view class="renter-form">
					<view class="form-item">
						<text class="form-label">租车人姓名</text>
						<u-input
							v-model="renterForm.name"
							placeholder="请输入真实姓名"
							clearable
						></u-input>
					</view>
					<view class="form-item">
						<text class="form-label">联系电话</text>
						<u-input
							v-model="renterForm.phone"
							placeholder="请输入手机号"
							type="number"
							maxlength="11"
							clearable
						></u-input>
					</view>
				</view>
				<view class="license-upload">
					<view class="license-grid">
						<view
							class="upload-item"
							v-for="field in licenseFields"
							:key="field.type"
						>
							<view class="upload-label">
								<text>{{ field.label }}</text>
								<text class="upload-tip">需清晰可辨识</text>
							</view>
							<view class="license-card">
								<view
									class="license-content"
									@tap="licensePreview[field.type] ? previewLicense(field.type) : handleChooseLicense(field.type)"
								>
									<image
										v-if="licensePreview[field.type]"
										:src="licensePreview[field.type]"
										class="license-image"
										mode="aspectFill"
									></image>
									<view v-else class="license-placeholder">
										<u-icon name="camera-fill" size="34" color="var(--dd-nav)"></u-icon>
										<text>{{ field.placeholder }}</text>
									</view>
									<view v-if="licenseUploading[field.type]" class="license-mask">
										<u-loading-icon mode="circle" size="26" color="#FFFFFF"></u-loading-icon>
										<text>上传中...</text>
									</view>
								</view>
								<view class="license-ops" v-if="licensePreview[field.type]">
									<text class="op-link" @tap.stop="previewLicense(field.type)">预览</text>
									<text class="op-link" @tap.stop="handleChooseLicense(field.type)">重新上传</text>
									<text class="op-link danger" @tap.stop="removeLicense(field.type)">删除</text>
								</view>
								<view v-else class="license-ops">
									<text class="op-link" @tap.stop="handleChooseLicense(field.type)">选择照片</text>
								</view>
							</view>
						</view>
					</view>
				</view>
			</view>
			<view class="ocr-status" v-if="renterForm.driverLicenseFront && renterForm.driverLicenseBack">
				<text v-if="ocrLoading">正在识别驾驶证…</text>
				<template v-else-if="ocrResult">
					<text>识别成功：{{ ocrResult.maskedNumber }} · {{ ocrResult.carClass }} · 有效期{{ ocrResult.validTo === '长期' ? '：长期' : `至 ${ocrResult.validTo}` }}</text>
					<text v-if="ocrResult.name !== renterForm.name.trim()" class="ocr-error">识别姓名与租车人姓名不一致，请核对或重拍</text>
				</template>
				<text v-else class="ocr-error">{{ ocrError || '等待识别驾驶证' }}</text>
				<text v-if="!ocrLoading && !ocrResult" class="op-link" @tap="recognizeLicense">重新识别</text>
			</view>

			<!-- 租车须知 -->
			<view class="section notice-section">
				<view class="notice-brief">
					<view class="brief-info">
						<text class="brief-title">租车须知</text>
						<text v-if="rentalNotice.version" class="brief-version">版本 {{ rentalNotice.version }}</text>
					</view>
					<view class="brief-action" @tap="openNoticePopup">
						<template v-if="noticesLoading">
							<u-loading-icon mode="circle" size="18" color="var(--dd-nav)"></u-loading-icon>
							<text class="action-text">加载中</text>
						</template>
						<template v-else>
							<u-icon name="file-text" size="18" color="var(--dd-nav)"></u-icon>
							<text class="action-text">查看须知</text>
						</template>
						<u-icon name="arrow-right" size="16" color="#999"></u-icon>
					</view>
				</view>
				<view class="notice-agreement" @tap="toggleNoticeAgreement">
					<u-icon
						:name="noticeAgreed ? 'checkmark-circle-fill' : 'checkmark-circle'"
						size="22"
						:color="noticeAgreed ? 'var(--dd-action-primary)' : '#C0C4CC'"
					></u-icon>
					<text>我已阅读并同意租车须知及租车人责任条款</text>
				</view>
			</view>

			<!-- 底部占位 -->
			<view class="bottom-placeholder"></view>
		</scroll-view>

		<FeeDescriptionPopup :fee="activeFee" @close="activeFee = null" />

		<view v-if="noticePopupVisible" class="notice-popup-overlay" @tap="closeNoticePopup">
			<view class="notice-popup-container" @tap.stop>
				<view class="notice-popup-header">
					<text class="popup-title-text">租车须知</text>
					<u-icon name="close" size="22" color="#999" @tap="closeNoticePopup"></u-icon>
				</view>
				<scroll-view scroll-y class="notice-popup-body">
					<view v-if="noticesLoading" class="notice-loading">
						<u-loading-icon mode="circle" size="24" color="var(--dd-nav)"></u-loading-icon>
						<text class="loading-text">正在加载须知...</text>
					</view>
					<view v-else-if="rentalNotice.sections?.length" class="notice-list">
						<view class="notice-block" v-for="section in rentalNotice.sections" :key="section.id">
							<view class="notice-block-header">
								<text class="notice-block-title">{{ section.title }}</text>
								<text v-if="section.highlight" class="notice-highlight">{{ section.highlight }}</text>
							</view>
							<text v-if="section.summary" class="notice-summary">{{ section.summary }}</text>
							<view v-if="section.items && section.items.length" class="notice-items">
								<view class="notice-item" v-for="(item, index) in section.items" :key="index">
									<text class="item-badge">{{ item.title }}</text>
									<text class="item-desc">{{ item.description }}</text>
								</view>
							</view>
							<rich-text v-if="section.richContent" class="notice-paragraphs" :nodes="renderRichContent(section.richContent)" />
						</view>
						<view class="notice-meta" v-if="rentalNotice.version">
							<text>规则版本：{{ rentalNotice.version }}</text>
						</view>
					</view>
					<view v-else class="notice-empty">
						<text>暂无须知内容，请稍后再试</text>
					</view>
				</scroll-view>
				<button class="notice-popup-btn" @tap="closeNoticePopup">我已阅读</button>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view v-if="pageReady && !activeFee && !noticePopupVisible" class="bottom-bar">
			<view class="total-info">
				<text class="total-label">总计</text>
				<view class="total-price">
					<text v-if="serverPriceDetail" class="currency">¥</text>
					<text class="price">{{ quoteLoading ? '计算中' : serverPriceDetail ? totalPrice : '待试算' }}</text>
				</view>
				<text v-if="quoteError" class="quote-error" @tap="retryQuote">{{ quoteError }}</text>
			</view>
			<button v-if="unconfirmedSubmission" class="submit-btn" @tap="checkSubmittedOrder()">查验订单</button>
			<button v-else class="submit-btn" :disabled="quoteLoading || isSubmitting || !!quoteError || !serverPriceDetail || !noticeAvailable" @tap="handleSubmit">提交订单</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import FeeDescriptionButton from '@/components/business/FeeDescriptionButton.vue'
import FeeDescriptionPopup from '@/components/business/FeeDescriptionPopup.vue'
import type { FeeDescription } from '@/utils/fee-description'

import { renderRichContent } from '@/utils/rich-content'
import { getApplicableRentalCouponDays } from '@/utils/coupon';
import { getVehicleTypeLabel } from '@/types/vehicle-types';
import { logger } from '@/utils/logger';
import { ref, computed, watch, onUnmounted } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { requireLogin, getCurrentUser, isLoggedIn, buildRedirectUrl } from '@/utils/auth';
import { calculatePrice, createOrder } from '@/api/order';

import type { PriceDetail } from '@/types/order';
import { getRentalRules } from '@/api/rules';
import { canAgreeToRentalNotice } from './rental-notice';
import { getRentalFeeGroup, rentalFeeGroupsForDisplay } from './rental-fee-display';
import type { RentalRuleResponse } from '@/api/rules';
import { uploadDriverLicenseImage } from '@/api/upload';
import { recognizeDriverLicense, type DriverLicenseOcrResult } from '@/api/driver-license';
import { resolveVehicleImageUrl } from '@/utils/image-url';
import { createSpecialOfferOrder, findSpecialOfferAttempt, getSpecialOfferDetail, calculateSpecialOfferQuote, checkSpecialOfferAvailability } from '@/api/special-offer';
import { getCustomerValueFees, type CustomerValueFeeOption } from '@/api/value-fees';
import { buildFeeSelections } from '@/utils/value-fee-contract';
import { getRentalQuoteAmounts, normalizeSpecialOfferQuote } from '@/utils/rental-quote';
import {
	buildSpecialOfferPickupDateTime,
	createSpecialBookingId,
	createEmptySpecialOfferDetail,
	specialPickupWindow, nextSpecialPickup, specialReturnMoment, specialOfferBlockReason,
	type SpecialOfferDetail
} from '@/utils/special-offer';

// 订单类型
const orderType = ref<'normal' | 'special-offer'>('normal');
const isSpecialOffer = computed(() => orderType.value === 'special-offer');
const pageReady = ref(false);
const initializationError = ref('');
const showAllOffers = () => uni.redirectTo({ url: '/pages/business/special-offer/list' });
type SubmittedBooking = { attemptId: string; key: string };
const attemptKey = (offerId: string) => `specialAttempt:${getCurrentUser()?.id}:${offerId}:${cachedRouteParams?.bookingSession}`;
let pageAttempt: SubmittedBooking | null = null;
function clearAttempt(booking: SubmittedBooking) {
	if (pageAttempt?.attemptId === booking.attemptId) pageAttempt = null;
	if (uni.getStorageSync(booking.key) === booking.attemptId) uni.removeStorageSync(booking.key);
}
const unconfirmedSubmission = ref<SubmittedBooking | null>(null);
const feeCatalogError = ref('');
const customerFeeOptions = ref<CustomerValueFeeOption[]>([]);
const customerFeeQuoteVersion = ref('');
const redirectUrl = ref('/pages/order/confirm');
const channelCode = ref('');
const shareTicket = ref('');

// 防重复提交状态
const isSubmitting = ref(false);
let cachedRouteParams: Record<string, any> | null = null;
let couponListener: ((coupon: any) => void) | null = null;

// 特惠套餐数据
const specialOfferData = ref<SpecialOfferDetail>(createEmptySpecialOfferDetail());
const selectionTime = ref(Date.now());
const specialOfferPickupStart = computed(() => nextSpecialPickup(
	specialOfferData.value.availableTimeRange, [specialOfferData.value.pickupStore.businessHours], selectionTime.value
)?.date || specialOfferData.value.availableTimeRange.start);
const storeAvailability = ref<Awaited<ReturnType<typeof checkSpecialOfferAvailability>>['returnOptions']>([]);
const returnStoreOptions = computed(() => specialOfferData.value.returnStores.map(store => {
	const option = storeAvailability.value.find(item => item.storeId === store.id);
	return { ...store, label: option && !option.available ? store.name + '（' + (option.message || '当前时段不可还') + '）' : store.name };
}));

// 订单数据
const orderData = ref({
	vehicleId: '',
	vehicleName: '上汽大通RG10',
	vehicleType: '房车类型待完善',
	vehicleImage: '/static/场景推荐2.jpg',
	seats: 6,
	beds: 4,
	dailyPrice: 680,
	pickupLocation: '成都市武侯区天府大道中段',
	pickupCityId: '',
	pickupStore: '成都双流店', // 取车门店名称
	pickupStoreId: '',
	pickupDate: '2024-12-01',
	pickupTime: '09:00',
	returnLocation: '成都市武侯区天府大道中段',
	returnCityId: '',
	returnStore: '成都双流店', // 还车门店名称
	returnStoreId: '',
	returnDate: '2024-12-05',
	returnTime: '18:00',
	isDifferentLocation: false // 是否异地还车
});

const returnStoreIndex = computed(() => Math.max(0, returnStoreOptions.value.findIndex(store => store.id === orderData.value.returnStoreId)));
const specialHours = computed(() => [
	specialOfferData.value.pickupStore.businessHours,
	specialOfferData.value.returnStores.find(store => store.id === orderData.value.returnStoreId)?.businessHours || ''
]);
const pickupWindow = computed(() => specialPickupWindow(orderData.value.pickupDate, specialHours.value, selectionTime.value));

// 门店名称到ID的映射
const STORE_NAME_TO_ID: Record<string, string> = {
	// 北京门店
	'北京朝阳店': '101',
	'北京海淀店': '102',
	'北京大兴店': '103',
	// 上海门店
	'上海虹桥店': '201',
	'上海浦东店': '202',
	'上海嘉定店': '203',
	// 成都门店
	'成都双流店': '301',
	'成都高新店': '302',
	'成都天府店': '303',
	// 深圳门店
	'深圳宝安店': '401',
	'深圳南山店': '402',
	'深圳龙岗店': '403',
	// 广州门店
	'广州白云店': '501',
	'广州天河店': '502',
	'广州番禺店': '503',
	// 杭州门店
	'杭州萧山店': '601',
	'杭州西湖店': '602',
	// 重庆门店
	'重庆江北店': '701',
	'重庆渝北店': '702',
	// 西安门店
	'西安未央店': '801',
	'西安雁塔店': '802',
	// 武汉门店
	'武汉洪山店': '901',
	'武汉江汉店': '902',
	// 长沙门店
	'长沙岳麓店': '1001',
	'长沙雨花店': '1002',
	// 南京门店
	'南京江宁店': '1101',
	'南京鼓楼店': '1102',
	// 苏州门店
	'苏州吴中店': '1201',
	'苏州工业园店': '1202',
	// 天津门店
	'天津滨海店': '1301',
	'天津南开店': '1302',
	// 青岛门店
	'青岛市南店': '1401',
	'青岛崂山店': '1402',
	// 厦门门店
	'厦门思明店': '1501',
	'厦门湖里店': '1502',
	// 昆明门店
	'昆明官渡店': '1601',
	'昆明盘龙店': '1602',
	// 三亚门店
	'三亚凤凰店': '1701',
	'三亚海棠湾店': '1702',
	// 海口门店
	'海口美兰店': '1801',
	'海口龙华店': '1802'
};

/**
 * 根据门店名称获取门店ID
 */
const getStoreIdByName = (storeName: string): string | null => {
	return STORE_NAME_TO_ID[storeName] || null;
};

type LicenseSide = 'front' | 'back';

const renterForm = ref({
	name: '',
	phone: '',
	driverLicenseFront: '',
	driverLicenseBack: ''
});
const licensePreview = ref<Record<LicenseSide, string>>({ front: '', back: '' });
const ocrLoading = ref(false);
const ocrResult = ref<DriverLicenseOcrResult | null>(null);
const ocrError = ref('');
let ocrRequestId = 0;
const licenseUploading = ref<Record<LicenseSide, boolean>>({ front: false, back: false });
const licenseUploadVersion: Record<LicenseSide, number> = { front: 0, back: 0 };
const rentalNotice = ref<RentalRuleResponse>({
	productType: 'vehicle',
	version: '',
	sections: []
});
const noticesLoading = ref(false);
const noticeAgreed = ref(false);
const noticeAvailable = computed(() => canAgreeToRentalNotice(
	rentalNotice.value,
	isSpecialOffer.value ? 'special-offer' : 'vehicle',
	noticesLoading.value
));
const noticePopupVisible = ref(false);
const licenseFields: Array<{ type: LicenseSide; label: string; placeholder: string }> = [
	{ type: 'front', label: '驾驶证正面', placeholder: '上传驾驶证正面' },
	{ type: 'back', label: '驾驶证反面', placeholder: '上传驾驶证反面' }
] ;

// 保险方案
const insurancePlans = ref<Array<{ code: string; name: string; price: number; description: string; descriptionContent?: unknown }>>([]);

const selectedInsurance = ref(0); // 默认选择基础险

// 附加服务
const additionalServices = ref<Array<{ id: string; name: string; price: number; unit: string; selected: boolean; description: string; descriptionContent?: unknown; feeType?: string }>>([]);
const serviceFeeGroups = computed(() => {
	const groups = new Map<string, typeof additionalServices.value>()
	for (const item of additionalServices.value) {
		const type = getRentalFeeGroup(item.feeType)
		if (!groups.has(type)) groups.set(type, [])
		groups.get(type)!.push(item)
	}
	return rentalFeeGroupsForDisplay.map(type => ({ type, label: type, items: groups.get(type) || [] }))
})

let feeCatalogRequestId = 0;
const loadCustomerFeeOptions = async (restoreSelection = false) => {
	const requestId = ++feeCatalogRequestId;
	const { vehicleId, pickupStoreId } = orderData.value;
	const specialOffer = isSpecialOffer.value;
	const isCurrent = () => !pageDisposed && requestId === feeCatalogRequestId && specialOffer === isSpecialOffer.value &&
		vehicleId === orderData.value.vehicleId && pickupStoreId === orderData.value.pickupStoreId;
	feeCatalogError.value = '';
	try {
		const response = await getCustomerValueFees('rental', specialOffer ? 'special-offer' : 'rental', { storeId: pickupStoreId || undefined, resourceType: 'vehicle', resourceId: vehicleId || undefined });
		if (!isCurrent()) return;
		customerFeeOptions.value = response.data;
		const insurance = response.data.filter(item => item.feeType === '保障服务');
		const services = response.data.filter(item => item.feeType !== '保障服务');
		const selectedCode = restoreSelection ? insurancePlans.value[selectedInsurance.value]?.code : undefined;
		const savedServices = new Map(restoreSelection ? additionalServices.value.map(item => [item.id, item.selected] as const) : []);
		insurancePlans.value = insurance.map(item => ({ code: item.feeId, name: item.name, price: item.price || 0, description: item.description || '', descriptionContent: item.descriptionContent }));
		const savedIndex = insurance.findIndex(item => item.feeId === selectedCode);
		selectedInsurance.value = savedIndex >= 0 ? savedIndex : Math.max(0, insurance.findIndex(item => item.defaultSelected || item.required));
		additionalServices.value = services.map(item => ({
			id: item.feeId, name: item.name, price: item.price || 0,
			unit: item.unitLabel || (item.pricingUnit === 'per_day' ? '天' : item.pricingUnit === 'per_night' ? '晚' : item.pricingUnit === 'per_person' ? '人' : '次'),
			selected: item.required || (savedServices.get(item.feeId) ?? item.defaultSelected),
			description: item.description || '', descriptionContent: item.descriptionContent, feeType: item.feeType
		}));
	} catch (error) {
		if (!isCurrent()) return;
		insurancePlans.value = [];
		additionalServices.value = [];
		feeCatalogError.value = '费用目录加载失败，请稍后重试';
		logger.warn(feeCatalogError.value, error);
	}
};

// 优惠券
const selectedCoupon = ref<any>(null);

const activeFee = ref<FeeDescription | null>(null)
const serverPriceDetail = ref<PriceDetail | null>(null);
const quoteLoading = ref(false);
const quoteError = ref('');
let quoteRequestId = 0;
let lastQuotedTemplate: number | undefined;
const quotedAmounts = computed(() => getRentalQuoteAmounts(serverPriceDetail.value));

// 计算租赁天数
const rentalDays = computed(() => {
	if (isSpecialOffer.value) {
		// 特惠套餐使用固定租期
		return specialOfferData.value.rentalDays;
	}
	// 常规订单计算租期
	const pickup = new Date(orderData.value.pickupDate);
	const returnDate = new Date(orderData.value.returnDate);
	const days = Math.ceil((returnDate.getTime() - pickup.getTime()) / (1000 * 60 * 60 * 24));
	return days > 0 ? days : 1;
});

// 计算基础租金
const basePrice = computed(() => {
	return quotedAmounts.value.rentalFee;
});

const feeAmountGroups = computed(() => {
	const quote = serverPriceDetail.value;
	const amounts = new Map(rentalFeeGroupsForDisplay.map(type => [type, 0]));
	for (const item of quote?.valueFees || []) {
		const type = getRentalFeeGroup(item.feeType);
		amounts.set(type, amounts.get(type)! + item.amountCents / 100);
	}
	amounts.set('门店服务', amounts.get('门店服务')! + (quote?.storeServiceFee || 0) + (quote?.crossStoreReturnFee || 0));
	if (!quote?.valueFees?.length && quote) {
		amounts.set('保障服务', quote.insuranceFee || 0);
		amounts.set('其他服务', isSpecialOffer.value
			? Math.max(0, quote.serviceFee - (quote.storeServiceFee || 0))
			: quote.serviceFee || 0);
	}
	return Array.from(amounts, ([type, amount]) => ({ type, amount }));
});

const selectedAdditionalServices = computed(() => {
	return additionalServices.value
		.filter(service => service.selected)
		.map(service => ({
			id: service.id,
			name: service.name,
			quantity: 1,
			perDay: service.unit === '天',
			price: service.price,
			totalPrice: Number((service.price * (service.unit === '天' ? rentalDays.value : 1)).toFixed(2))
		}));
});

const selectedFeeSelections = computed(() => buildFeeSelections([
	...customerFeeOptions.value.map(item => ({
		feeId: item.feeId,
		version: item.version,
		quantity: item.feeId === insurancePlans.value[selectedInsurance.value]?.code ? 1 : (additionalServices.value.find(service => service.id === item.feeId)?.selected ? 1 : 1),
		selected: item.feeId === insurancePlans.value[selectedInsurance.value]?.code || Boolean(additionalServices.value.find(service => service.id === item.feeId)?.selected)
	}))
]));

// 计算优惠券抵扣
const couponDiscount = computed(() => {
	return quotedAmounts.value.couponDiscount;
});

// 计算总价
const totalPrice = computed(() => {
	return quotedAmounts.value.payableAmount;
});

// 自动计算还车时间（特惠套餐）
const calculateReturnDateTime = () => {
	if (!isSpecialOffer.value) return;

	const result = specialReturnMoment(orderData.value.pickupDate, orderData.value.pickupTime, specialOfferData.value.rentalDays);
	orderData.value.returnDate = result.date;
	orderData.value.returnTime = result.time;
};

// 监听取车日期和时间变化，自动计算还车时间
watch([() => orderData.value.pickupDate, () => orderData.value.pickupTime], () => {
	if (isSpecialOffer.value) {
		calculateReturnDateTime();
	}
});

watch(() => isSpecialOffer.value, (val) => {
	if (val) {
		selectedCoupon.value = null;
	}
});

const resetRenterForm = () => {
	renterForm.value = {
		name: '',
		phone: '',
		driverLicenseFront: '',
		driverLicenseBack: ''
	};
	licensePreview.value = { front: '', back: '' };
	clearOcrResult();
};

const clearOcrResult = () => {
	ocrRequestId += 1;
	ocrResult.value = null;
	ocrError.value = '';
	ocrLoading.value = false;
};

const recognizeLicense = async () => {
	const frontAssetId = renterForm.value.driverLicenseFront;
	const backAssetId = renterForm.value.driverLicenseBack;
	if (!frontAssetId || !backAssetId || ocrLoading.value) return;
	const requestId = ++ocrRequestId;
	ocrResult.value = null;
	ocrError.value = '';
	ocrLoading.value = true;
	try {
		const result = await recognizeDriverLicense(frontAssetId, backAssetId);
		if (requestId !== ocrRequestId) return;
		ocrResult.value = result;
	} catch (error) {
		if (requestId !== ocrRequestId) return;
		logger.error('驾驶证识别失败', error);
		ocrError.value = (error as { message?: string }).message || '识别失败，请重拍或稍后重试';
	} finally {
		if (requestId === ocrRequestId) ocrLoading.value = false;
	}
};


const handleChooseLicense = (type: LicenseSide) => {
	if (licenseUploading.value[type]) return;
	uni.chooseImage({
		count: 1,
		sizeType: ['compressed'],
		sourceType: ['camera', 'album'],
		success: async (res) => {
			const tempPaths = res?.tempFilePaths || [];
			const tempFiles = res?.tempFiles || [];
			const path = tempPaths[0] || tempFiles[0]?.path || '';
			if (path) {
				if (tempFiles[0]?.size && tempFiles[0].size > 2 * 1024 * 1024) {
					uni.showToast({ title: '驾驶证照片需小于 2 MB', icon: 'none' });
					return;
				}
				clearOcrResult();
				licenseUploadVersion[type] += 1;
				renterForm.value[type === 'front' ? 'driverLicenseFront' : 'driverLicenseBack'] = '';
				licensePreview.value[type] = path;
				await uploadLicenseFile(type, path);
			}
		}
	});
};

const uploadLicenseFile = async (type: LicenseSide, localPath: string) => {
	const uploadVersion = licenseUploadVersion[type];
	licenseUploading.value[type] = true;
	uni.showLoading({ title: '上传中...' });
	try {
		const url = await uploadDriverLicenseImage(localPath, type);
		if (uploadVersion !== licenseUploadVersion[type]) return;
		if (type === 'front') {
			renterForm.value.driverLicenseFront = url;
		} else {
			renterForm.value.driverLicenseBack = url;
		}
		if (renterForm.value.driverLicenseFront && renterForm.value.driverLicenseBack) void recognizeLicense();
		// 保留本地临时路径作为缩略图（Mock 环境下 CDN URL 不存在）
		// licensePreview.value[type] = url;
		uni.showToast({ title: '上传成功', icon: 'success' });
	} catch (error) {
		if (uploadVersion !== licenseUploadVersion[type]) return;
		logger.error('上传驾驶证失败', error);
		const requestError = error as { code?: number; statusCode?: number };
		if (requestError.code === 401 || requestError.statusCode === 401) {
			licensePreview.value[type] = '';
			requireLogin(redirectUrl.value);
			return;
		}
		uni.showToast({ title: '上传失败，请重试', icon: 'none' });
	} finally {
		if (uploadVersion === licenseUploadVersion[type]) licenseUploading.value[type] = false;
		uni.hideLoading();
	}
};

const removeLicense = (type: LicenseSide) => {
	clearOcrResult();
	licenseUploadVersion[type] += 1;
	if (type === 'front') {
		renterForm.value.driverLicenseFront = '';
	} else {
		renterForm.value.driverLicenseBack = '';
	}
	licensePreview.value[type] = '';
	uni.showToast({ title: '已删除', icon: 'none' });
};

const previewLicense = (type: LicenseSide) => {
	const url = type === 'front' ? licensePreview.value.front : licensePreview.value.back;
	if (!url) {
		uni.showToast({ title: '暂无图片', icon: 'none' });
		return;
	}
	uni.previewImage({
		current: url,
		urls: [url]
	});
};

const validateRenterForm = () => {
	if (!renterForm.value.name.trim()) {
		uni.showToast({ title: '请输入租车人姓名', icon: 'none' });
		return false;
	}
	if (!/^1[3-9]\d{9}$/.test(renterForm.value.phone)) {
		uni.showToast({ title: '请输入有效手机号', icon: 'none' });
		return false;
	}
	if (!renterForm.value.driverLicenseFront) {
		uni.showToast({ title: '请上传驾驶证正面', icon: 'none' });
		return false;
	}
	if (!renterForm.value.driverLicenseBack) {
		uni.showToast({ title: '请上传驾驶证反面', icon: 'none' });
		return false;
	}
	if (!ocrResult.value || ocrLoading.value) {
		uni.showToast({ title: '请先完成驾驶证识别', icon: 'none' });
		return false;
	}
	if (ocrResult.value.name !== renterForm.value.name.trim()) {
		uni.showToast({ title: '驾驶证姓名不一致，请核对或重拍', icon: 'none' });
		return false;
	}
	return true;
};

const toggleNoticeAgreement = () => {
	if (!noticeAvailable.value) {
		uni.showToast({ title: '租车须知暂不可用，请稍后重试', icon: 'none' });
		return;
	}
	noticeAgreed.value = !noticeAgreed.value;
};

const loadRentalNotices = async () => {
	if (noticesLoading.value) return;
	noticeAgreed.value = false;
	noticesLoading.value = true;
	try {
		const res = await getRentalRules({
			productType: isSpecialOffer.value ? 'special-offer' : 'vehicle'
		});
		if (res?.sections) {
			rentalNotice.value = res;
			noticeAgreed.value = false;
		} else {
			// 如果返回数据为空，使用默认值
			rentalNotice.value = {
				productType: isSpecialOffer.value ? 'special-offer' : 'vehicle',
				version: '',
				sections: []
			};
		}
	} catch (error) {
		logger.error('加载租车须知失败', error);
		uni.showToast({ title: '租车须知加载失败', icon: 'none' });
		rentalNotice.value = {
			productType: isSpecialOffer.value ? 'special-offer' : 'vehicle',
			version: '',
			sections: []
		};
	} finally {
		noticesLoading.value = false;
	}
};

const rememberSelection = () => {
	if (!isSpecialOffer.value || !cachedRouteParams) return;
	const { pickupDate, pickupTime, returnStoreId } = orderData.value;
	cachedRouteParams = { ...cachedRouteParams, pickupDate, pickupTime, returnStoreId };
	redirectUrl.value = buildRedirectUrl('/pages/order/confirm', cachedRouteParams);
};

let refreshingVehicle = false;
const refreshServerPrice = async (afterVehicleRefresh = false): Promise<void> => {
	const requestId = ++quoteRequestId;
	const refreshChangedVehicle = async () => {
		noticeAgreed.value = false;
		if (afterVehicleRefresh) {
			quoteError.value = '套餐车辆已变化，请重新获取报价';
			return;
		}
		refreshingVehicle = true;
		try {
			rememberSelection();
			await loadSpecialOfferData(specialOfferData.value.id, requestId);
			if (requestId !== quoteRequestId || pageDisposed) return;
			await Promise.all([loadCustomerFeeOptions(true), loadRentalNotices()]);
		} finally {
			noticeAgreed.value = false;
			refreshingVehicle = false;
		}
		if (requestId !== quoteRequestId || pageDisposed) return;
		uni.showToast({ title: '套餐车辆已更新，请重新确认', icon: 'none' });
		await refreshServerPrice(true);
	};
	serverPriceDetail.value = null;
	quoteLoading.value = false;
	quoteError.value = '';
	customerFeeQuoteVersion.value = '';
	rememberSelection();
	if (!orderData.value.vehicleId || !orderData.value.pickupStoreId || (!isSpecialOffer.value && !orderData.value.returnStoreId)) {
		return;
	}

	quoteLoading.value = true;
	try {
		if (isSpecialOffer.value) {
			selectionTime.value = Date.now();
			const { pickupDate, pickupTime, returnStoreId } = orderData.value;
			const window = pickupWindow.value;
			storeAvailability.value = [];
			if (!window || pickupTime < window.start || pickupTime > window.end) {
				quoteError.value = '当前时刻不可取还车，请重新选择时间或门店';
				return;
			}
			const availability = await checkSpecialOfferAvailability(specialOfferData.value.id, pickupDate, pickupTime, returnStoreId);
			if (requestId !== quoteRequestId) return;
			if (availability.vehicleId && availability.vehicleId !== orderData.value.vehicleId) {
				await refreshChangedVehicle();
				return;
			}
			storeAvailability.value = availability.returnOptions;
			if (availability.remainingQuota === 0) {
				quoteError.value = '活动名额已售罄';
				return;
			}
			if (!availability.available || !returnStoreId) {
				quoteError.value = !availability.available
					? availability.message || '所选时段无车，请更换时间或门店'
					: '请选择还车门店';
				return;
			}
		}
		if (feeCatalogError.value) {
			quoteError.value = '费用目录加载失败，点击重试';
			return;
		}
		const quote = isSpecialOffer.value ? normalizeSpecialOfferQuote(await calculateSpecialOfferQuote({
			offerId: specialOfferData.value.id,
			expectedVehicleId: orderData.value.vehicleId,
			returnStoreId: orderData.value.returnStoreId,
			pickupDate: orderData.value.pickupDate,
			pickupTime: orderData.value.pickupTime,
			insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
			feeSelections: selectedFeeSelections.value, couponCode: selectedCoupon.value?.id || ''
		})) : await calculatePrice({
			vehicleId: orderData.value.vehicleId,
			pickupStoreId: orderData.value.pickupStoreId,
			returnStoreId: orderData.value.returnStoreId,
			isDifferentLocation: orderData.value.isDifferentLocation,
			pickupTime: `${orderData.value.pickupDate} ${orderData.value.pickupTime}:00`,
			returnTime: `${orderData.value.returnDate} ${orderData.value.returnTime}:00`,
			feeSelections: selectedFeeSelections.value,
			insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
			insurancePlanName: insurancePlans.value[selectedInsurance.value]?.name || '',
			additionalServices: selectedAdditionalServices.value,
			couponId: selectedCoupon.value?.id || ''
		});
		if (requestId !== quoteRequestId) return;
		if (isSpecialOffer.value && !quote.quoteVersion) {
			quoteError.value = '报价已失效，点击重试';
			return;
		}
		if (isSpecialOffer.value) {
			if (!quote.vehicleId || quote.vehicleId !== orderData.value.vehicleId) {
				noticeAgreed.value = false;
				if (!quote.vehicleId) {
					quoteError.value = '套餐车辆已变化，请重新获取报价';
					return;
				}
				await refreshChangedVehicle();
				return;
			}
			const days = quote.rentalDays;
			if (days !== undefined && (!Number.isSafeInteger(days) || days < 1 || days > 30)) {
				quoteError.value = '套餐租期无效，请重新获取报价';
				return;
			}
			const durationChanged = days !== undefined && days !== specialOfferData.value.rentalDays;
			if (durationChanged) {
				specialOfferData.value = { ...specialOfferData.value, rentalDays: days };
				calculateReturnDateTime();
			}
			if (durationChanged || (lastQuotedTemplate !== undefined && lastQuotedTemplate !== quote.templateVersion)) {
				noticeAgreed.value = false;
				uni.showToast({ title: '套餐说明已更新，请重新确认', icon: 'none' });
			}
			lastQuotedTemplate = quote.templateVersion;
		}
		serverPriceDetail.value = quote;
		if (serverPriceDetail.value) serverPriceDetail.value.priceVersion = String((serverPriceDetail.value as any).priceVersion || '');
		customerFeeQuoteVersion.value = String(quote.quoteVersion || '');
	} catch (error) {
		if (requestId !== quoteRequestId) return;
		serverPriceDetail.value = null;
		const requestError = error as { code?: number; statusCode?: number; message?: string; raw?: { data?: { reason?: string } } };
		if (isSpecialOffer.value && requestError.statusCode === 409 && requestError.raw?.data?.reason === 'vehicle_changed') {
			try {
				await refreshChangedVehicle();
			} catch {
				if (requestId === quoteRequestId) quoteError.value = '套餐车辆刷新失败，点击重试';
			}
			return;
		}
		if (requestError.code === 401 || requestError.statusCode === 401) {
			pageReady.value = false;
			initializationError.value = '请先登录，再确认预订信息';
			requireLogin(redirectUrl.value);
			return;
		}
		quoteError.value = requestError.statusCode === 409 && requestError.message?.includes('未配置车辆日租价格')
			? '所选日期的车辆日租价格未配置，请重新选择日期'
			: isSpecialOffer.value && requestError.message && [400, 404, 409].includes(requestError.statusCode ?? requestError.code ?? 0)
				? requestError.message
				: '订单报价暂不可用，点击重试';
		logger.warn('服务端订单报价暂不可用，请重新试算后提交', error);
	} finally {
		if (requestId === quoteRequestId) quoteLoading.value = false;
	}
};

const retryQuote = async () => {
	if (feeCatalogError.value) await loadCustomerFeeOptions();
	await refreshServerPrice();
};

watch([selectedInsurance, selectedAdditionalServices, selectedCoupon,
	() => orderData.value.pickupDate, () => orderData.value.pickupTime,
	() => orderData.value.returnDate, () => orderData.value.returnTime,
	() => orderData.value.returnStoreId], () => {
	if (pageReady.value && !refreshingVehicle) void refreshServerPrice();
}, { deep: true });

const openNoticePopup = async () => {
	noticePopupVisible.value = true;
	if (!noticeAvailable.value && !noticesLoading.value) {
		await loadRentalNotices();
	}
};

const vehicleImagePlaceholder = resolveVehicleImageUrl(undefined);
let remainingVehicleImages: string[] = [];

const useVehicleImageFallback = () => {
	orderData.value.vehicleImage = remainingVehicleImages.shift() ?? vehicleImagePlaceholder;
};

const setVehicleImages = (images: unknown, cover: unknown) => {
	const candidates = [...(Array.isArray(images) ? images : []), cover];
	remainingVehicleImages = [...new Set(candidates
		.filter((image): image is string => typeof image === 'string')
		.map(resolveVehicleImageUrl)
		.filter(image => image !== vehicleImagePlaceholder))];
	useVehicleImageFallback();
};

const closeNoticePopup = () => {
	noticePopupVisible.value = false;
};

// 格式化日期范围
const formatDateRange = (range: { start: string; end: string }) => {
	const formatDate = (dateStr: string) => {
		const date = new Date(dateStr);
		if (!dateStr || Number.isNaN(date.getTime())) {
			return '待确认';
		}
		return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
	};
	return `${formatDate(range.start)} - ${formatDate(range.end)}`;
};

const ensureValidPickupTime = () => {
	selectionTime.value = Date.now();
	const window = pickupWindow.value;
	if (window && (orderData.value.pickupTime < window.start || orderData.value.pickupTime > window.end)) {
		orderData.value.pickupTime = window.start;
	}
};

// 日期选择变化
const onDateChange = (e: any) => {
	orderData.value.pickupDate = e.detail.value;
	ensureValidPickupTime();
};

// 时间选择变化
const onTimeChange = (e: any) => {
	orderData.value.pickupTime = e.detail.value;
	ensureValidPickupTime();
};

const onSpecialReturnStoreChange = (event: { detail: { value: string | number } }) => {
	const store = specialOfferData.value.returnStores[Number(event.detail.value)];
	if (!store) return;
	orderData.value.returnLocation = [store.name, store.address].filter(Boolean).join(' - ');
	orderData.value.returnStore = store.name;
	orderData.value.returnStoreId = store.id;
	orderData.value.isDifferentLocation = orderData.value.pickupStoreId !== store.id;
	ensureValidPickupTime();
};

// 加载特惠套餐数据
const loadSpecialOfferData = async (offerId: string, requestId?: number) => {
	const normalizedOfferId = typeof offerId === 'string' ? offerId.trim() : '';
	if (!normalizedOfferId) {
		throw new Error('特惠套餐信息缺失');
	}

	try {
		uni.showLoading({ title: '加载中...' });
		const detail = await getSpecialOfferDetail(normalizedOfferId);
		if (pageDisposed || (requestId !== undefined && requestId !== quoteRequestId)) return;
		const reason = specialOfferBlockReason(detail);
		if (reason) {
			initializationError.value = reason;
			throw new Error(reason);
		}
		specialOfferData.value = detail;

		orderData.value.vehicleId = detail.vehicle.id || '';
		orderData.value.vehicleName = detail.vehicle.name || '待确认车型';
		orderData.value.vehicleType = getVehicleTypeLabel(detail.vehicle.type);
		setVehicleImages(detail.vehicle.images, detail.vehicle.image);
		orderData.value.seats = detail.vehicle.seats || 0;
		orderData.value.beds = detail.vehicle.beds || 0;
		orderData.value.pickupLocation = [detail.pickupStore.name, detail.pickupStore.address].filter(Boolean).join(' - ');
		orderData.value.pickupStore = detail.pickupStore.name || '';
		orderData.value.pickupStoreId = detail.pickupStore.id;
		orderData.value.returnLocation = '';
		orderData.value.returnStore = '';
		orderData.value.returnStoreId = '';
		const saved = cachedRouteParams || {};
		const storeIndex = detail.returnStores.findIndex(store => store.id === saved.returnStoreId);
		if (storeIndex >= 0 || detail.returnStores.length === 1) {
			onSpecialReturnStoreChange({ detail: { value: storeIndex >= 0 ? storeIndex : 0 } });
		}
		const first = nextSpecialPickup(detail.availableTimeRange, specialHours.value);
		const validDate = first && typeof saved.pickupDate === 'string' && saved.pickupDate >= first.date && saved.pickupDate <= detail.availableTimeRange.end;
		orderData.value.pickupDate = validDate ? saved.pickupDate : first?.date || specialOfferPickupStart.value;
		orderData.value.pickupTime = validDate && /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.pickupTime)
			? saved.pickupTime : first?.time || '09:00';
		ensureValidPickupTime();

		calculateReturnDateTime();
	} catch (error) {
		logger.error('加载特惠套餐失败:', error);
		if ((error as {statusCode?: number}).statusCode === 404) initializationError.value = '套餐已下架或活动已结束';
		throw error;
	} finally {
		uni.hideLoading();
	}
};

const handleCouponSelected = (coupon: any) => {
	selectedCoupon.value = coupon || null;
	logger.debug('选中优惠券:', coupon);
};

const setupOrderPage = async (options: any) => {
	channelCode.value = typeof options?.channelCode === 'string' ? options.channelCode.trim() : '';
	if (options.type === 'special-offer') {
		orderType.value = 'special-offer';
		shareTicket.value = typeof options.shareTicket === 'string' ? options.shareTicket : '';
		await loadSpecialOfferData(options.offerId);
		selectedCoupon.value = null;
	} else if (options.vehicleId) {
		orderType.value = 'normal';
		orderData.value.vehicleId = options.vehicleId;

		// 从本地存储读取完整的预订数据
		const bookingData = uni.getStorageSync('order_booking_data');

		if (bookingData && bookingData.vehicle && bookingData.searchParams) {
			const { vehicle, searchParams } = bookingData;
			shareTicket.value = bookingData.shareTicket || '';

			// 更新车辆信息
			orderData.value.vehicleName = vehicle.name;
			orderData.value.vehicleType = getVehicleTypeLabel(vehicle.vehicleType || vehicle.typeCode || vehicle.type);
			setVehicleImages(vehicle.images, vehicle.image);
			orderData.value.seats = vehicle.seats;
			orderData.value.beds = vehicle.beds;
			orderData.value.dailyPrice = vehicle.rentalPricing?.finalDailyPrice ?? vehicle.price;

			// 更新取还车信息（使用搜索参数中的真实数据）
			orderData.value.pickupLocation = `${searchParams.pickupStore} - ${searchParams.pickupCity}`;
			orderData.value.pickupStore = searchParams.pickupStore;
			orderData.value.pickupCityId = searchParams.pickupCityId || '';
			orderData.value.pickupStoreId = searchParams.pickupStoreId || getStoreIdByName(searchParams.pickupStore) || '';
			orderData.value.returnLocation = `${searchParams.returnStore} - ${searchParams.returnCity}`;
			orderData.value.returnStore = searchParams.returnStore;
			orderData.value.returnCityId = searchParams.returnCityId || '';
			orderData.value.returnStoreId = searchParams.returnStoreId || getStoreIdByName(searchParams.returnStore) || '';
			orderData.value.isDifferentLocation = searchParams.isDifferentLocation === true || searchParams.isDifferentLocation === 'true' || searchParams.isDifferentLocation === 1 || searchParams.isDifferentLocation === '1';
			orderData.value.pickupDate = searchParams.pickupDate;
			orderData.value.pickupTime = searchParams.pickupTime;
			orderData.value.returnDate = searchParams.returnDate;
			orderData.value.returnTime = searchParams.returnTime;

			logger.debug('加载常规订单确认页(从存储):', {
				vehicleId: options.vehicleId,
				vehicleName: vehicle.name,
				storeName: vehicle.storeName,
				pickupLocation: orderData.value.pickupLocation,
				returnLocation: orderData.value.returnLocation
			});
		} else {
			// 兼容旧版本：没有存储数据时使用 Mock
			logger.debug('加载常规订单确认页(Mock):', options.vehicleId);
		}
	}

	if (!couponListener) {
		couponListener = handleCouponSelected;
		uni.$on('couponSelected', couponListener);
	}

	resetRenterForm();
	await loadRentalNotices();
	noticeAgreed.value = false;

};

let initialization: Promise<void> | null = null;
let pageDisposed = false;
const initializeOrderPage = () => {
	if (pageReady.value || pageDisposed || !cachedRouteParams || !isLoggedIn()) return initialization;
	if (initialization) return initialization;
	initializationError.value = '';
	initialization = (async () => {
		if (cachedRouteParams.type === 'special-offer' && cachedRouteParams.offerId) {
			const key = attemptKey(cachedRouteParams.offerId);
			const attemptId = pageAttempt?.key === key ? pageAttempt.attemptId : uni.getStorageSync(key);
			if (attemptId) {
				pageAttempt = { key, attemptId };
				unconfirmedSubmission.value = pageAttempt;
				await checkSubmittedOrder();
				if (unconfirmedSubmission.value) return;
			}
		}
		await setupOrderPage(cachedRouteParams);
		if (pageDisposed) return;
		await loadCustomerFeeOptions();
		if (pageDisposed) return;
		await refreshServerPrice();
		if (!pageDisposed && isLoggedIn()) pageReady.value = true;
	})().catch(error => {
		if (!pageDisposed && !initializationError.value) initializationError.value = '预订信息加载失败，请重试';
		logger.warn('预订信息加载失败', error);
	}).finally(() => { initialization = null; });
	return initialization;
};

const ensureAuth = (options: any) => {
	redirectUrl.value = buildRedirectUrl('/pages/order/confirm', options || {});
	if (isLoggedIn()) {
		return true;
	}
	return requireLogin(redirectUrl.value);
};

const retryInitialization = () => {
	if (ensureAuth(cachedRouteParams)) void initializeOrderPage();
};

onLoad(async (options: any) => {
	cachedRouteParams = options || {};
	if (options?.type === 'special-offer' && !options.bookingSession) {
		cachedRouteParams = { ...options, bookingSession: createSpecialBookingId() };
	}
	pageDisposed = false;
	pageReady.value = false;
	if (!ensureAuth(cachedRouteParams)) {
		initializationError.value = '请先登录，再确认预订信息';
		return;
	}
	await initializeOrderPage();
});

function specialOfferTerms() {
	const detail = specialOfferData.value;
	return JSON.stringify([
		rentalNotice.value, detail.vehicle.id, detail.rentalDays, detail.packagePrice, detail.availableTimeRange,
		detail.pickupStore, detail.returnStores, detail.announcement, detail.packageIncludes, detail.bookingNotices, detail.cancellationPolicy
	]);
}

onShow(async () => {
	if (pageReady.value && isSpecialOffer.value && !isSubmitting.value && !unconfirmedSubmission.value) {
		if (!ensureAuth(cachedRouteParams)) {
			pageReady.value = false;
			initializationError.value = '请先登录，再确认预订信息';
			return;
		}
		rememberSelection();
		quoteRequestId++;
		serverPriceDetail.value = null;
		pageReady.value = false;
		const previous = specialOfferTerms();
		const agreed = noticeAgreed.value;
		initialization = (async () => {
			await Promise.all([loadSpecialOfferData(specialOfferData.value.id), loadRentalNotices()]);
			if (pageDisposed) return;
			noticeAgreed.value = agreed && previous === specialOfferTerms();
			await loadCustomerFeeOptions(true);
			if (pageDisposed) return;
			await refreshServerPrice();
			if (!pageDisposed && isLoggedIn()) pageReady.value = true;
		})().catch(() => {
			initializationError.value ||= '套餐信息刷新失败，请重试';
		}).finally(() => { initialization = null; });
		return initialization;
	}
	await initializeOrderPage();
});

// 页面卸载时移除监听
onUnmounted(() => {
	pageDisposed = true;
	quoteRequestId++;
	if (couponListener) {
		uni.$off('couponSelected', couponListener);
		couponListener = null;
	}
});

const selectInsurance = (index: number) => {
	selectedInsurance.value = index;
};

const toggleService = (feeId: string) => {
	const service = additionalServices.value.find(item => item.id === feeId);
	if (service) service.selected = !service.selected;
};

const selectCoupon = () => {
	if (isSpecialOffer.value && !serverPriceDetail.value && !selectedCoupon.value) {
		uni.showToast({ title: '请先选择有效的门店和取车时间', icon: 'none' });
		return;
	}
	const productType = isSpecialOffer.value ? 'special-offer' : 'vehicle';
	const amount = Number(totalPrice.value) + couponDiscount.value;
	uni.navigateTo({
		url: `/pages/order/select-coupon?amount=${amount}&selectedId=${selectedCoupon.value?.id || ''}&productType=${productType}&rentalDays=${rentalDays.value}`
	});
};

const checkSubmittedOrder = async (showEmptyToast = true): Promise<'missing' | void> => {
	const query = unconfirmedSubmission.value;
	if (!query || isSubmitting.value) return;
	isSubmitting.value = true;
	uni.showLoading({ title: '正在查验订单', mask: true });
	let orderId: string | null | undefined;
	try {
		orderId = await findSpecialOfferAttempt(query.attemptId);
	} catch (error) {
		logger.warn('暂时无法核实特惠订单', error);
	} finally {
		uni.hideLoading();
		isSubmitting.value = false;
	}
	if (pageDisposed) return;
	if (orderId) {
		clearAttempt(query);
		uni.redirectTo({ url: '/pages/order/detail?id=' + encodeURIComponent(orderId) });
		return;
	}
	if (orderId === null) {
		unconfirmedSubmission.value = null;
		if (showEmptyToast) uni.showToast({ title: '暂未查到订单，可重新确认后提交', icon: 'none' });
		if (!pageReady.value && !initialization) await initializeOrderPage();
		return 'missing';
	}
	const result = await uni.showModal({
		title: '订单提交结果待确认',
		content: '请到我的订单核对提交结果，避免重复预订。网络恢复后也可以再次查验。',
		confirmText: '我的订单',
		cancelText: '稍后查验'
	});
	if (result.confirm) uni.redirectTo({ url: '/pages/order/list' });
};

const handleSubmit = async () => {
	if (unconfirmedSubmission.value || isSubmitting.value) return;
	if (!isLoggedIn()) {
		rememberSelection();
		pageReady.value = false;
		initializationError.value = '请先登录，再确认预订信息';
		requireLogin(redirectUrl.value);
		return;
	}
	if (!validateRenterForm()) {
		return;
	}
	if (!noticeAvailable.value) {
		uni.showToast({ title: '租车须知暂不可用，请稍后重试', icon: 'none' });
		return;
	}
	if (!noticeAgreed.value) {
		uni.showToast({
			title: '请先阅读并同意租车须知',
			icon: 'none'
		});
		return;
	}
	// 特惠套餐验证取车时间
	if (isSpecialOffer.value) {
		const range = specialOfferData.value.availableTimeRange;
		const pickupDate = new Date(orderData.value.pickupDate);
		const startDate = range.start ? new Date(range.start) : null;
		const endDate = range.end ? new Date(range.end) : null;

		if (!orderData.value.vehicleId) {
			uni.showToast({
				title: '套餐车辆信息缺失',
				icon: 'none'
			});
			return;
		}

		selectionTime.value = Date.now();
		const window = pickupWindow.value;
		if (!window || orderData.value.pickupTime < window.start || orderData.value.pickupTime > window.end) {
			uni.showToast({ title: '请重新选择有效取车时间', icon: 'none' });
			await refreshServerPrice();
			return;
		}

		if (!range.start || !range.end || Number.isNaN(pickupDate.getTime()) || !startDate || !endDate || pickupDate < startDate || pickupDate > endDate) {
			uni.showToast({
				title: '请选择有效的取车日期',
				icon: 'none'
			});
			return;
		}
	}

	isSubmitting.value = true;
	let submittedBooking: SubmittedBooking | null = null;
	let retryingUnresolved = false;

	// 调用真实的创建订单 API
	uni.showLoading({ title: '提交中...', mask: true });

	try {
		if (!isSpecialOffer.value) await refreshServerPrice();
		if (quoteLoading.value || !serverPriceDetail.value) throw new Error(quoteError.value || '订单报价暂不可用，请稍后重试');
		const renterInfo = { name: renterForm.value.name.trim(), phone: renterForm.value.phone.trim(), ocrToken: ocrResult.value!.ocrToken };

		const pickupStoreId = orderData.value.pickupStoreId || getStoreIdByName(orderData.value.pickupStore) || '';
		const returnStoreId = orderData.value.returnStoreId || getStoreIdByName(orderData.value.returnStore) || '';
		const pickupTime = isSpecialOffer.value
			? buildSpecialOfferPickupDateTime(orderData.value.pickupDate, orderData.value.pickupTime)
			: `${orderData.value.pickupDate} ${orderData.value.pickupTime}:00`;
		const returnTime = isSpecialOffer.value
			? buildSpecialOfferPickupDateTime(orderData.value.returnDate, orderData.value.returnTime)
			: `${orderData.value.returnDate} ${orderData.value.returnTime}:00`;

		// 构建订单数据（使用后端 API 要求的参数名称）
		const orderParams = {
			shareTicket: shareTicket.value || undefined,
			rentalNoticeVersion: rentalNotice.value.version,
			rentalNoticeAccepted: true as const,
			vehicleId: orderData.value.vehicleId,
			pickupStoreId,
			returnStoreId,
			isDifferentLocation: orderData.value.isDifferentLocation,
			pickupTime,
			returnTime,
			feeSelections: selectedFeeSelections.value,
			quoteVersion: customerFeeQuoteVersion.value || undefined,
			insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
			insurancePlanName: insurancePlans.value[selectedInsurance.value]?.name || '',
			additionalServices: selectedAdditionalServices.value,
			couponId: selectedCoupon.value?.id || '',
			contactInfo: {
				name: renterInfo.name,
				phone: renterInfo.phone,
				idCard: '',
				ocrToken: renterInfo.ocrToken
			},
			remarks: ''
		};

		if (!orderParams.pickupStoreId || !orderParams.returnStoreId) {
			throw new Error('门店信息缺失，请返回重新选择门店');
		}
		if (!orderParams.pickupTime || !orderParams.returnTime) {
			throw new Error('取还车时间缺失，请重新选择');
		}

		logger.debug('提交租赁订单', { vehicleId: orderParams.vehicleId });

		if (isSpecialOffer.value) {
			const key = attemptKey(specialOfferData.value.id);
			retryingUnresolved = pageAttempt?.key === key;
			if (pageAttempt?.key !== key) {
				pageAttempt = { key, attemptId: createSpecialBookingId() };
			}
			uni.setStorageSync(key, pageAttempt.attemptId);
			submittedBooking = pageAttempt;
		}
		// 调用创建订单 API
		const createdOrder = isSpecialOffer.value
				? await createSpecialOfferOrder({
					attemptId: submittedBooking!.attemptId,
					rentalNoticeVersion: orderParams.rentalNoticeVersion,
					rentalNoticeAccepted: orderParams.rentalNoticeAccepted,
					offerId: specialOfferData.value.id,
					returnStoreId: orderParams.returnStoreId,
					pickupDate: orderData.value.pickupDate,
					pickupTime: orderData.value.pickupTime,
					insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
					feeSelections: orderParams.feeSelections,
					quoteVersion: orderParams.quoteVersion,
					couponCode: orderParams.couponId,
					channelCode: channelCode.value || undefined,
					shareTicket: shareTicket.value || undefined,
					remarks: '',
					contactInfo: {
						name: renterInfo.name,
						phone: renterInfo.phone,
						idCard: '',
						ocrToken: renterInfo.ocrToken
					}
				})
				: await createOrder(orderParams);

		uni.hideLoading();

		if (submittedBooking) clearAttempt(submittedBooking);
		const orderResult = createdOrder as any;
		const orderId = orderResult.orderId ?? orderResult.id;
		if (isSpecialOffer.value && orderResult.recovered) {
			uni.redirectTo({ url: '/pages/order/detail?id=' + encodeURIComponent(orderId) });
			return;
		}
		const orderNo = orderResult.orderNo;
		const payableAmount = Number(orderResult.amount?.totalAmount ?? orderResult.actualAmount ?? orderResult.actualPrice ?? orderResult.totalAmount ?? orderResult.totalPrice ?? totalPrice.value);

		logger.debug('订单信息', { orderId, orderNo, payableAmount });

		uni.redirectTo({
			url: `/pages/order/pay?orderId=${orderId}&orderNo=${orderNo}&amount=${payableAmount}`,
			fail: () => uni.redirectTo({ url: '/pages/order/detail?id=' + encodeURIComponent(orderId) })
		});
	} catch (error) {
		logger.error('创建订单失败', error);
		uni.hideLoading();
		isSubmitting.value = false;

		// 401 会由 request 层清理会话。不要继续停留在确认页让用户重复点击，
		// 而是保留当前确认页参数并回到登录页，登录成功后可继续订单流程。
		if (!isLoggedIn()) {
			pageReady.value = false;
			initializationError.value = '请先登录，再确认预订信息';
			requireLogin(redirectUrl.value);
			return;
		}

		const { statusCode: status, message: errorMessage } = (error ?? {}) as { statusCode?: number; message?: string };
		const noticeVersionConflict = status === 409 && errorMessage?.includes('租车须知版本已更新');
		if (submittedBooking && (retryingUnresolved || !status || status === 408 || status >= 500 || (status === 409 && error instanceof Error && error.message.includes('本次提交已生成订单')))) {
			unconfirmedSubmission.value = submittedBooking;
			const result = await checkSubmittedOrder(!noticeVersionConflict);
			if (!noticeVersionConflict || result !== 'missing') return;
		}

		if (submittedBooking && !retryingUnresolved) clearAttempt(submittedBooking);
		const message = errorMessage?.includes('未配置车辆日租价格')
			? '所选日期的车辆日租价格未配置，请重新选择日期'
			: (errorMessage || '订单创建失败，请重试');
		if (isSpecialOffer.value && (status === 409 || status === 404)) {
			noticeAgreed.value = false;
			await refreshServerPrice();
		}
		if (message.includes('租车须知')) {
			noticeAgreed.value = false;
			noticePopupVisible.value = true;
			await loadRentalNotices();
		}
		uni.showToast({
			title: message,
			icon: 'none',
			duration: 2000
		});
	}
};
</script>

<style scoped lang="scss">
.confirmation-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 24rpx;
	padding: 120rpx 32rpx;
}

.order-confirm-page {
	height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.content-scroll {
	flex: 1;
	height: 0;
}

.section {
	margin: 16rpx 24rpx;
	padding: 24rpx;
	background-color: var(--dd-surface);
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius-lg);
	box-shadow: var(--dd-shadow-card);
}

.section-title {
	margin-bottom: 16rpx;
	color: var(--dd-ink);
	font-size: var(--dd-mini-title);
	font-weight: 700;
	line-height: var(--dd-leading-title);
}

// 车辆信息
.vehicle-info {
	display: flex;
	gap: $uni-spacing-md;
}

.vehicle-image {
	width: 180rpx;
	height: 140rpx;
	flex-shrink: 0;
	border-radius: $uni-radius-sm;
	background-color: var(--dd-line-soft);
}

.vehicle-details {
	flex: 1;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: $uni-spacing-sm;
}

.vehicle-name {
	font-size: 30rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.vehicle-spec {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

// 租赁信息
.rental-info {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

// 租期概览
.rental-duration {
	display: flex;
	align-items: center;
	gap: $uni-spacing-md;
	padding: 20rpx;
	background: var(--dd-teal-50);
	border-radius: $uni-radius-sm;
	border: 1px solid var(--dd-teal-100);
}

.duration-icon {
	width: 48rpx;
	height: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--dd-teal-100);
	border-radius: 50%;
}

.duration-info {
	flex: 1;
	display: flex;
	align-items: baseline;
	gap: $uni-spacing-sm;
	flex-wrap: wrap;
}

.duration-label {
	font-size: 26rpx;
	color: $uni-text-color-secondary;
}

.duration-value {
	font-size: 36rpx;
	font-weight: bold;
	color: var(--dd-link);
}

.duration-tip {
	font-size: 22rpx;
	color: $uni-text-color-placeholder;
	margin-left: $uni-spacing-xs;
}

// 取车时间选择器（特惠套餐）
.pickup-time-selector {
	margin-top: $uni-spacing-md;
	padding: $uni-spacing-md;
	background: var(--dd-bg);
	border-radius: $uni-radius-sm;
	border: 1px solid var(--dd-line);
}

.selector-title {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	margin-bottom: $uni-spacing-sm;
}

.title-text {
	font-size: var(--dd-mini-body);
	font-weight: bold;
	color: $uni-text-color;
}

.selector-tip {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	margin-bottom: 20rpx;
	padding: $uni-spacing-sm;
	background-color: var(--dd-orange-100);
	border-radius: $uni-radius-xs;
}

.tip-text {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-secondary;
	line-height: 1.5;
}

.time-picker-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 20rpx;
	margin-bottom: $uni-spacing-sm;
	background-color: #FFFFFF;
	border-radius: $uni-radius-sm;
	border: 1rpx solid $uni-border-color-light;
	transition: all 0.3s ease;

	&:active {
		background-color: $uni-bg-color;
		border-color: $uni-color-primary;
	}

	&:last-of-type {
		margin-bottom: 0;
	}
}

.picker-label {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
}

.label-text {
	font-size: var(--dd-mini-body);
	color: $uni-text-color-secondary;
}

.picker-value {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
}

.value-text {
	font-size: var(--dd-mini-body);
	color: $uni-text-color;
	font-weight: 500;
}

.auto-calc-tip {
	display: flex;
	align-items: flex-start;
	gap: 8rpx;
	margin-top: 16rpx;
	padding: 12rpx;
	background-color: rgba(76, 175, 80, 0.1);
	border-radius: 8rpx;
	border-left: 4rpx solid #4CAF50;
}

.calc-tip-text {
	flex: 1;
	font-size: var(--dd-mini-body);
	color: $uni-text-color;
	line-height: 1.5;
	font-weight: 500;
}

// 时间线
.rental-timeline {
	display: flex;
	flex-direction: column;
	gap: 0;
	margin-top: 24rpx;
}

.timeline-item {
	display: flex;
	gap: 16rpx;
	position: relative;
	padding-bottom: 32rpx;

	&:last-child {
		padding-bottom: 0;

		.timeline-dot::after {
			display: none;
		}
	}
}

.timeline-dot {
	width: 32rpx;
	height: 32rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	position: relative;
	flex-shrink: 0;
	margin-top: 4rpx;

	&::after {
		content: '';
		position: absolute;
		top: 32rpx;
		left: 50%;
		transform: translateX(-50%);
		width: 2rpx;
		height: 100%;
		background: linear-gradient(180deg, #E0E0E0 0%, #F5F5F5 100%);
	}
}

.dot-inner {
	width: 12rpx;
	height: 12rpx;
	border-radius: 50%;
	background: var(--dd-nav);
}

.timeline-content {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.timeline-header {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.timeline-title {
	font-size: var(--dd-mini-body);
	font-weight: bold;
	color: $uni-text-color;
}

.timeline-badge {
	margin-left: 8rpx;
	padding: 4rpx 12rpx;
	font-size: 20rpx;
	color: var(--dd-link);
	background-color: var(--dd-orange-100);
	border-radius: 6rpx;
	font-weight: 500;
}

.timeline-detail {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	padding-left: 26rpx;
}

.detail-item {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.detail-text {
	font-size: 26rpx;
	color: $uni-text-color-secondary;
	line-height: 1.5;
}

// 特惠套餐重要提示
.special-notice {
	display: flex;
	align-items: flex-start;
	gap: 8rpx;
	margin-top: 24rpx;
	padding: 16rpx;
	background: var(--dd-warning-soft);
	border-radius: $uni-radius-sm;
	border-left: 4rpx solid var(--dd-warning);
}

.notice-text {
	flex: 1;
	font-size: var(--dd-mini-support);
	color: var(--dd-warning);
	line-height: 1.6;
}

// 保险方案
.insurance-list {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.insurance-item {
	padding: 24rpx;
	display: flex;
	align-items: center;
	gap: 16rpx;
	border: 2rpx solid #E0E0E0;
	border-radius: $uni-radius-sm;
	background-color: #FFFFFF;
	transition: all 0.3s ease;

	&.selected {
		background-color: var(--dd-orange-50);
		border-color: var(--dd-action-primary);

		.insurance-name {
			color: var(--dd-action-primary);
		}
	}
}

.insurance-select {
	width: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.insurance-main {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.insurance-name-box {
	display: flex;
	align-items: baseline;
	gap: 12rpx;
}

.insurance-name {
	font-size: var(--dd-mini-body);
	font-weight: bold;
	color: $uni-text-color;
	transition: color 0.3s ease;
}

.insurance-price {
	font-size: var(--dd-mini-support);
	color: $uni-color-primary;
	font-weight: 600;
}

// 附加服务
.services-list {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.service-item {
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 20rpx 0;
	border-bottom: 1rpx solid #F5F5F5;

	&:last-child {
		border-bottom: none;
	}
}

.service-select {
	width: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.service-info {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
	flex: 1;
}

.service-name {
	font-size: var(--dd-mini-body);
	color: $uni-text-color;
}

.service-price {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

.renter-section {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.ocr-status {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	margin: 0 24rpx 24rpx;
	padding: 20rpx;
	border-radius: 12rpx;
	background: var(--dd-teal-50);
	color: var(--dd-ink);
	font-size: var(--dd-mini-support);
	line-height: 1.5;
	word-break: break-all;
}

.ocr-error { color: var(--dd-danger); }

.contact-selector {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 20rpx 24rpx;
	background-color: var(--dd-teal-50);
	border-radius: $uni-radius-sm;
	border: 1rpx solid var(--dd-line);
}

.selector-left {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.selector-label {
	font-size: 26rpx;
	color: $uni-text-color-secondary;
}

.selector-action {
	display: flex;
	align-items: center;
	gap: 8rpx;
	color: $uni-text-color;
	font-size: 26rpx;
	font-weight: 500;
}

.action-text {
	max-width: 320rpx;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.contact-helper {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

.helper-link {
	color: var(--dd-link);
}

.helper-tip {
	color: $uni-text-color-placeholder;
}

.renter-form {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.form-item {
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.form-label {
	font-size: 26rpx;
	color: $uni-text-color-secondary;
}

.license-upload {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.license-grid {
	display: flex;
	gap: 20rpx;
	flex-wrap: wrap;
}

.upload-item {
	flex: 1;
	min-width: 45%;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.upload-label {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 26rpx;
	color: $uni-text-color-secondary;
}

.upload-tip {
	font-size: 22rpx;
	color: $uni-text-color-placeholder;
}

.license-card {
	padding: 20rpx;
	border: 1rpx dashed var(--dd-line);
	border-radius: $uni-radius-sm;
	background-color: var(--dd-bg);
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.license-content {
	position: relative;
	height: 180rpx;
	border-radius: $uni-radius-sm;
	overflow: hidden;
	background-color: #fff;
	display: flex;
	align-items: center;
	justify-content: center;
}

.license-image {
	width: 100%;
	height: 100%;
}

.license-placeholder {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	color: $uni-text-color-placeholder;
	font-size: 26rpx;
}

.license-mask {
	position: absolute;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	background-color: rgba(0, 0, 0, 0.4);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	color: #fff;
	font-size: var(--dd-mini-support);
}

.license-ops {
	display: flex;
	align-items: center;
	gap: 24rpx;
	flex-wrap: wrap;
	justify-content: flex-start;
	font-size: var(--dd-mini-support);
	color: $uni-color-primary;
}

.op-link {
	color: var(--dd-link);
}

.op-link.danger {
	color: var(--dd-danger);
}

.notice-section {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.notice-brief {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}

.brief-info {
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.brief-title {
	font-size: 30rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.brief-version {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

.brief-action {
	display: flex;
	align-items: center;
	gap: 6rpx;
	font-size: 26rpx;
	color: var(--dd-link);
	padding: 8rpx 12rpx;
	border-radius: 999rpx;
	background-color: var(--dd-orange-100);
}

.brief-action .action-text {
	font-size: 26rpx;
	color: inherit;
}

.notice-loading {
	display: flex;
	align-items: center;
	gap: 12rpx;
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

.notice-list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.notice-block {
	padding: 24rpx;
	border-radius: $uni-radius-sm;
	border: 1rpx solid #f0f0f0;
	background-color: #fdfdfd;
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.notice-block-header {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.notice-block-title {
	font-size: var(--dd-mini-body);
	font-weight: bold;
	color: $uni-text-color;
}

.notice-highlight {
	font-size: var(--dd-mini-support);
	color: var(--dd-link);
	background-color: var(--dd-teal-100);
	padding: 6rpx 12rpx;
	border-radius: 8rpx;
}

.notice-summary {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-secondary;
	line-height: 1.5;
}

.notice-items {
	display: flex;
	flex-direction: column;
	gap: 12rpx;
}

.notice-item {
	display: flex;
	align-items: flex-start;
	gap: 12rpx;
}

.item-badge {
	font-size: 22rpx;
	color: var(--dd-link);
	background-color: var(--dd-teal-100);
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
}

.item-desc {
	flex: 1;
	font-size: var(--dd-mini-support);
	color: #555;
	line-height: 1.6;
}

.notice-paragraphs {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.paragraph-text {
	font-size: var(--dd-mini-support);
	color: #555;
	line-height: 1.6;
}

.notice-empty {
	padding: 24rpx;
	border-radius: $uni-radius-sm;
	background-color: #f9fafb;
	text-align: center;
	color: $uni-text-color-placeholder;
	font-size: var(--dd-mini-support);
}

.notice-meta {
	font-size: 22rpx;
	color: $uni-text-color-placeholder;
	text-align: right;
}

.notice-agreement {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 20rpx;
	background-color: var(--dd-teal-50);
	border: 1rpx dashed var(--dd-line);
	border-radius: $uni-radius-sm;
	font-size: var(--dd-mini-support);
	color: #555;
}

.notice-agreement text {
	flex: 1;
	line-height: 1.5;
}

.notice-popup-overlay {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	background-color: rgba(0, 0, 0, 0.4);
	display: flex;
	align-items: flex-end;
	justify-content: center;
	padding: 40rpx 32rpx;
	z-index: 210;
}

.notice-popup-container {
	width: 100%;
	background-color: #fff;
	border-radius: 24rpx 24rpx 0 0;
	padding: 32rpx;
	box-shadow: 0 -12rpx 24rpx rgba(0, 0, 0, 0.1);
	display: flex;
	flex-direction: column;
	gap: 24rpx;
	max-height: 90vh;
}

.notice-popup-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.notice-popup-body {
	flex: 1;
	max-height: 60vh;
}

.notice-popup-btn {
	width: 100%;
	height: 88rpx;
	line-height: 88rpx;
	background: var(--dd-action-primary);
	color: var(--dd-action-primary-text);
	border-radius: var(--dd-radius);
	font-size: var(--dd-mini-button);
	font-weight: bold;
	border: none;

	&::after {
		border: none;
	}
}
.notice-popup-btn:not([disabled]):hover,
.notice-popup-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.popup-title-text {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-text-color;
}

// 优惠券
.coupon-section {
	padding: 24rpx 32rpx;
}

.coupon-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.coupon-value {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.coupon-text {
	font-size: var(--dd-mini-body);
	color: $uni-text-color-placeholder;
}

.savings-tip {
	display: flex;
	align-items: center;
	gap: 8rpx;
	margin-top: 16rpx;
	padding: 12rpx 16rpx;
	background: var(--dd-success-soft);
	border-radius: 8rpx;
	border-left: 4rpx solid var(--dd-success);
}

.savings-text {
	font-size: 26rpx;
	color: var(--dd-success);
	font-weight: 500;
}

// 价格明细
.price-detail {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
}

.detail-row {
	display: flex;
	align-items: center;
	justify-content: space-between;

	&.discount {
		.detail-value {
			color: var(--dd-success);
		}
	}

	&.total {
		padding-top: 16rpx;
		border-top: 1rpx solid #E0E0E0;

		.detail-label {
			font-size: 32rpx;
			font-weight: bold;
		}

		.detail-value {
			font-size: var(--dd-mini-price);
			font-weight: bold;
			font-variant-numeric: tabular-nums;
			color: var(--dd-action-primary);
		}
	}
}

.detail-label {
	font-size: var(--dd-mini-body);
	color: $uni-text-color-secondary;
}

.detail-value {
	font-size: var(--dd-mini-body);
	color: $uni-text-color;
}

.bottom-placeholder {
	height: 180rpx;
}

// 底部操作栏
.bottom-bar {
	position: fixed;
	bottom: 0;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 20rpx 32rpx;
	padding-bottom: calc(20rpx + env(safe-area-inset-bottom));
	background: var(--dd-surface);
	border-top: 1px solid var(--dd-line);
	gap: 16rpx;
	z-index: 100;
}

.total-info {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.quote-error {
	max-width: 380rpx;
	color: var(--dd-danger);
	font-size: var(--dd-mini-support);
	line-height: var(--dd-leading-support);
}

.total-label {
	font-size: var(--dd-mini-support);
	color: $uni-text-color-placeholder;
}

.total-price {
	display: flex;
	align-items: baseline;
	color: $uni-color-primary;

	.currency {
		font-size: var(--dd-mini-support);
		font-weight: bold;
	}

	.price {
		font-size: var(--dd-mini-price);
		font-weight: bold;
		font-variant-numeric: tabular-nums;
		margin-left: 4rpx;
	}
}

.submit-btn {
	flex-shrink: 0;
	margin: 0;
	padding: 0 40rpx;
	height: 88rpx;
	line-height: 88rpx;
	font-size: var(--dd-mini-button);
	background: var(--dd-action-primary);
	color: var(--dd-action-primary-text);
	border-radius: var(--dd-radius);
	font-weight: 700;

	&::after {
		border: none;
	}

	&:active {
		background: var(--dd-orange-700);
	}

	&[disabled] {
		background: #F0F2F5;
		color: #B3B3B3;
	}
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
