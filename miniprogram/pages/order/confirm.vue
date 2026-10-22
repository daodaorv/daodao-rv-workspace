<template>
	<view class="order-confirm-page">
		<scroll-view scroll-y class="content-scroll">
			<!-- 车辆信息 -->
			<view class="section">
				<view class="section-title">车辆信息</view>
				<view class="vehicle-info">
					<image class="vehicle-image" :src="orderData.vehicleImage" mode="aspectFill"></image>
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
							<u-icon name="calendar-fill" size="20" color="#FF9F29"></u-icon>
						</view>
						<view class="duration-info">
							<text class="duration-label">租期</text>
							<text class="duration-value">{{ rentalDays }}天</text>
							<text v-if="isSpecialOffer" class="duration-tip">(固定租期)</text>
						</view>
					</view>

					<!-- 特惠套餐：取车时间选择 -->
					<view v-if="isSpecialOffer" class="pickup-time-selector">
						<view class="selector-title">
							<u-icon name="calendar" size="18" color="#FF9F29"></u-icon>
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
							:start="specialOfferData.availableTimeRange.start"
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

						<!-- 自动计算提示 -->
						<view class="auto-calc-tip">
							<u-icon name="info-circle-fill" size="16" color="#4CAF50"></u-icon>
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
									<u-icon name="pushpin-fill" size="18" color="#4CAF50"></u-icon>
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
									<u-icon name="checkbox-mark" size="18" color="#FF9F29"></u-icon>
									<text class="timeline-title">还车</text>
									<text v-if="isSpecialOffer" class="timeline-badge">固定门店</text>
								</view>
								<view class="timeline-detail">
									<view class="detail-item">
										<u-icon name="map-fill" size="14" color="#999"></u-icon>
										<text class="detail-text">{{ orderData.returnLocation }}</text>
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
						<u-icon name="info-circle-fill" size="16" color="#FF9F29"></u-icon>
						<text class="notice-text">取车门店、还车门店、租期均为固定，不可更改。如需改变行程，订单将转为常规订单按原价计费。</text>
					</view>
				</view>
			</view>

			<!-- 保险方案 -->
			<view class="section">
				<view class="section-title">选择保险方案</view>
				<view class="insurance-list">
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
								:color="selectedInsurance === index ? '#FF9F29' : '#DDD'">
							</u-icon>
						</view>
						<view class="insurance-main">
							<view class="insurance-name-box">
								<text class="insurance-name">{{ plan.name }}</text>
								<text class="insurance-price">+¥{{ plan.price }}/天</text>
							</view>
							<text class="insurance-desc">{{ plan.description }}</text>
						</view>
						<view class="insurance-detail-trigger" @tap.stop="openDetailPopup({
							title: plan.name,
							subtitle: `+¥${plan.price}/天`,
							content: plan.description
						})">
							<u-icon name="info-circle" size="20" color="#999"></u-icon>
							<text class="insurance-detail-text">详情</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 附加服务 -->
			<view class="section">
				<view class="section-title">附加服务(可选)</view>
				<view class="services-list">
					<view 
						v-for="(service, index) in additionalServices" 
						:key="index"
						class="service-item"
						@tap="toggleService(index)"
					>
						<view class="service-select">
							<u-icon 
								:name="service.selected ? 'checkmark-circle-fill' : 'checkmark-circle'" 
								size="22" 
								:color="service.selected ? '#FF9F29' : '#DDD'">
							</u-icon>
						</view>
						<view class="service-info">
							<text class="service-name">{{ service.name }}</text>
							<text class="service-price">+¥{{ service.price }}/{{ service.unit }}</text>
						</view>
						<view class="service-detail-trigger" @tap.stop="openDetailPopup({
							title: service.name,
							subtitle: `+¥${service.price}/${service.unit}`,
							content: service.description || '暂无详情信息'
						})">
							<u-icon name="info-circle" size="20" color="#999"></u-icon>
							<text class="service-detail-text">详情</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 租车人资料 -->
			<view class="section renter-section">
				<view class="section-title">租车人资料</view>
				<view class="contact-selector">
					<view class="selector-left">
						<u-icon name="server-man" size="20" color="#FF9F29"></u-icon>
						<text class="selector-label">常用联系人</text>
					</view>
					<view class="selector-action" @tap="openContactSelector">
						<text class="action-text">{{ contactDisplayText }}</text>
						<u-icon name="arrow-right" size="16" color="#999"></u-icon>
					</view>
				</view>
				<view class="contact-helper">
					<text class="helper-link" @tap="goToContactManage">管理常用联系人</text>
					<text class="helper-tip">首次手动填写将自动保存</text>
				</view>
				<view class="renter-form">
					<view class="form-item">
						<text class="form-label">租车人姓名</text>
						<u-input
							v-model="renterForm.name"
							placeholder="请输入真实姓名"
							clearable
							@input="onRenterFieldInput"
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
							@input="onRenterFieldInput"
						></u-input>
					</view>
					<view class="form-item">
						<text class="form-label">驾驶证号</text>
						<u-input
							v-model="renterForm.driverLicenseNo"
							placeholder="请输入驾驶证号码"
							maxlength="20"
							clearable
							@input="onRenterFieldInput"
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
										<u-icon name="camera-fill" size="34" color="#FF9F29"></u-icon>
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

			<!-- 租车须知 -->
			<view class="section notice-section">
				<view class="notice-brief">
					<view class="brief-info">
						<text class="brief-title">租车须知</text>
						<text v-if="rentalNotice.version" class="brief-version">版本 {{ rentalNotice.version }}</text>
					</view>
					<view class="brief-action" @tap="openNoticePopup">
						<template v-if="noticesLoading">
							<u-loading-icon mode="circle" size="18" color="#FF9F29"></u-loading-icon>
							<text class="action-text">加载中</text>
						</template>
						<template v-else>
							<u-icon name="file-text" size="18" color="#FF9F29"></u-icon>
							<text class="action-text">查看须知</text>
						</template>
						<u-icon name="arrow-right" size="16" color="#999"></u-icon>
					</view>
				</view>
				<view class="notice-agreement" @tap="toggleNoticeAgreement">
					<u-icon
						:name="noticeAgreed ? 'checkmark-circle-fill' : 'checkmark-circle'"
						size="22"
						:color="noticeAgreed ? '#FF9F29' : '#C0C4CC'"
					></u-icon>
					<text>我已阅读并同意租车须知及租车人责任条款</text>
				</view>
			</view>

			<!-- 优惠券（特惠套餐不支持） -->
			<view v-if="!isSpecialOffer" class="section coupon-section" @tap="selectCoupon">
				<view class="coupon-row">
					<text class="section-title">优惠券</text>
					<view class="coupon-value">
						<text class="coupon-text">{{ selectedCoupon ? selectedCoupon.name : '请选择' }}</text>
						<u-icon name="arrow-right" size="16" color="#999"></u-icon>
					</view>
				</view>
				<!-- 节省金额提示 -->
				<view v-if="selectedCoupon" class="savings-tip">
					<u-icon name="checkbox-mark" size="16" color="#52C41A"></u-icon>
					<text class="savings-text">已为您节省 ¥{{ couponDiscount }}</text>
				</view>
			</view>

			<!-- 价格明细 -->
			<view class="section">
				<view class="section-title">价格明细</view>
				<view class="price-detail">
					<view class="detail-row">
						<text class="detail-label">租金({{ rentalDays }}天 × ¥{{ orderData.dailyPrice }})</text>
						<text class="detail-value">¥{{ basePrice }}</text>
					</view>
					<view class="detail-row">
						<text class="detail-label">保险费用</text>
						<text class="detail-value">¥{{ insurancePrice }}</text>
					</view>
					<view v-if="servicesPrice > 0" class="detail-row">
						<text class="detail-label">附加服务</text>
						<text class="detail-value">¥{{ servicesPrice }}</text>
					</view>
					<view v-if="remoteReturnFee > 0" class="detail-row">
						<text class="detail-label">异地还车费({{ orderData.pickupStore }}→{{ orderData.returnStore }} 约{{ remoteReturnDistance }}km)</text>
						<text class="detail-value">¥{{ remoteReturnFee }}</text>
					</view>
					<view v-if="!isSpecialOffer && selectedCoupon" class="detail-row discount">
						<text class="detail-label">优惠券抵扣</text>
						<text class="detail-value">-¥{{ couponDiscount }}</text>
					</view>
					<view class="detail-row total">
						<text class="detail-label">合计</text>
						<text class="detail-value">¥{{ totalPrice }}</text>
					</view>
				</view>
			</view>

			<!-- 底部占位 -->
			<view class="bottom-placeholder"></view>
		</scroll-view>

		<!-- 功能详情弹窗 -->
		<view v-if="detailPopup.visible" class="detail-popup-overlay" @tap="closeDetailPopup">
			<view class="detail-popup-container" @tap.stop>
				<view class="detail-popup-header">
					<view class="detail-popup-title">
						<text class="popup-title-text">{{ detailPopup.title }}</text>
						<text v-if="detailPopup.subtitle" class="popup-subtitle-text">{{ detailPopup.subtitle }}</text>
					</view>
					<u-icon name="close" size="22" color="#999" @tap="closeDetailPopup"></u-icon>
				</view>
				<scroll-view scroll-y class="detail-popup-body">
					<text class="detail-popup-content">{{ detailPopup.content }}</text>
				</scroll-view>
				<button class="detail-popup-btn" @tap="closeDetailPopup">我知道了</button>
			</view>
		</view>

		<view v-if="noticePopupVisible" class="notice-popup-overlay" @tap="closeNoticePopup">
			<view class="notice-popup-container" @tap.stop>
				<view class="notice-popup-header">
					<text class="popup-title-text">租车须知</text>
					<u-icon name="close" size="22" color="#999" @tap="closeNoticePopup"></u-icon>
				</view>
				<scroll-view scroll-y class="notice-popup-body">
					<view v-if="noticesLoading" class="notice-loading">
						<u-loading-icon mode="circle" size="24" color="#FF9F29"></u-loading-icon>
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

		<u-action-sheet
			:show="contactSheetVisible"
			:actions="contactActions"
			title="选择常用联系人"
			@select="handleContactSelect"
			@close="contactSheetVisible = false"
		></u-action-sheet>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<view class="total-info">
				<text class="total-label">总计</text>
				<view class="total-price">
					<text class="currency">¥</text>
					<text class="price">{{ quoteLoading ? '计算中' : serverPriceDetail ? totalPrice : '待试算' }}</text>
				</view>
			</view>
			<button class="submit-btn" :disabled="quoteLoading || isSubmitting" @tap="handleSubmit">提交订单</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import { renderRichContent } from '@/utils/rich-content'
import { getVehicleTypeLabel } from '@/types/vehicle-types';
import { logger } from '@/utils/logger';
import { ref, computed, watch, onUnmounted } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { storeToRefs } from 'pinia';
import { requireLogin, isLoggedIn, buildRedirectUrl } from '@/utils/auth';
import { calculatePrice, createOrder } from '@/api/order';
import { NEXT_API_BASE_URL } from '@/config/api';
import type { PriceDetail } from '@/types/order';
import { useContactStore } from '@/stores/contact';
import { getRentalRules } from '@/api/rules';
import type { RentalRuleResponse } from '@/api/rules';
import { uploadDriverLicenseImage } from '@/api/upload';
import { downloadPrivateAsset } from '@/utils/private-media';
import { resolveImageUrl, resolveVehicleImageUrl } from '@/utils/image-url';
import { createSpecialOfferOrder, getSpecialOfferDetail, calculateSpecialOfferQuote } from '@/api/special-offer';
import { getCustomerValueFees, type CustomerValueFeeOption } from '@/api/value-fees';
import { buildFeeSelections } from '@/utils/value-fee-contract';
import { getRentalQuoteAmounts, normalizeSpecialOfferQuote } from '@/utils/rental-quote';
import {
	buildSpecialOfferPickupDateTime,
	createEmptySpecialOfferDetail,
	type SpecialOfferDetail
} from '@/utils/special-offer';

// 订单类型
const orderType = ref<'normal' | 'special-offer'>('normal');
const isSpecialOffer = computed(() => orderType.value === 'special-offer');
const pageReady = ref(false);
const feeCatalogError = ref('');
const customerFeeOptions = ref<CustomerValueFeeOption[]>([]);
const customerFeeQuoteVersion = ref('');
const redirectUrl = ref('/pages/order/confirm');
const channelCode = ref('');

// 防重复提交状态
const isSubmitting = ref(false);
let cachedRouteParams: Record<string, any> | null = null;
let couponListener: ((coupon: any) => void) | null = null;

// 特惠套餐数据
const specialOfferData = ref<SpecialOfferDetail>(createEmptySpecialOfferDetail());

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

const contactStore = useContactStore();
const { contactList } = storeToRefs(contactStore);
type LicenseSide = 'front' | 'back';

const renterForm = ref({
	name: '',
	phone: '',
	driverLicenseNo: '',
	driverLicenseFront: '',
	driverLicenseBack: ''
});
const licensePreview = ref<Record<LicenseSide, string>>({ front: '', back: '' });
const selectedContactId = ref('');
const contactSheetVisible = ref(false);
const contactLoading = ref(false);
const licenseUploading = ref<Record<LicenseSide, boolean>>({ front: false, back: false });
const rentalNotice = ref<RentalRuleResponse>({
	productType: 'vehicle',
	version: '',
	sections: []
});
const noticesLoading = ref(false);
const noticeAgreed = ref(false);
const noticePopupVisible = ref(false);
const licenseFields: Array<{ type: LicenseSide; label: string; placeholder: string }> = [
	{ type: 'front', label: '驾驶证正面', placeholder: '上传驾驶证正面' },
	{ type: 'back', label: '驾驶证反面', placeholder: '上传驾驶证反面' }
] ;

// 保险方案
const insurancePlans = ref([
	{
		code: 'basic',
		name: '基础险',
		price: 50,
		description: '第三者责任险,保障第三方人身和财产损失'
	},
	{
		code: 'standard',
		name: '标准险',
		price: 80,
		description: '基础险+车辆损失险(80%赔付),更全面的保障'
	},
	{
		code: 'comprehensive',
		name: '全险',
		price: 120,
		description: '标准险+车辆损失险(100%赔付)+驾意险,无忧出行'
	}
]);

const selectedInsurance = ref(0); // 默认选择基础险

// 附加服务
const additionalServices = ref([
	{
		id: 'gps_navigation',
		name: 'GPS导航',
		price: 20,
		unit: '天',
		selected: false,
		description: '便携导航设备，支持最新地图与离线路线兜底。'
	},
	{
		id: 'child_seat',
		name: '儿童安全座椅',
		price: 30,
		unit: '天',
		selected: false,
		description: '适合 9-18kg 儿童使用的认证安全座椅，配备快速锁扣。'
	},
	{
		id: 'vehicle_wifi',
		name: '车载WiFi',
		price: 15,
		unit: '天',
		selected: false,
		description: '车载 Wi-Fi 热点，最多支持 5 台设备同时连接。'
	},
	{
		id: 'cross_city_return',
		name: '异地还车',
		price: 500,
		unit: '次',
		selected: false,
		description: '支持在其他城市还车，并由门店安排车辆调度。'
	}
]);

const loadCustomerFeeOptions = async () => {
	feeCatalogError.value = '';
	try {
		const response = await getCustomerValueFees('rental', 'rental', { storeId: orderData.value.pickupStoreId || undefined, resourceType: 'vehicle', resourceId: orderData.value.vehicleId || undefined });
		customerFeeOptions.value = response.data;
		const insurance = response.data.filter(item => item.feeType.toLowerCase().includes('insurance'));
		const services = response.data.filter(item => !item.feeType.toLowerCase().includes('insurance'));
		if (insurance.length) {
			insurancePlans.value = insurance.map(item => ({ code: item.feeId, name: item.name, price: item.price || 0, description: item.description || '' }));
			selectedInsurance.value = Math.max(0, insurance.findIndex(item => item.defaultSelected || item.required));
		}
		additionalServices.value = services.map(item => ({ id: item.feeId, name: item.name, price: item.price || 0, unit: item.pricingUnit === 'per_day' ? '天' : item.pricingUnit === 'per_night' ? '晚' : item.pricingUnit === 'per_person' ? '人' : '次', selected: item.defaultSelected || item.required, description: item.description || '' }));
	} catch (error) {
		feeCatalogError.value = '费用目录加载失败，请稍后重试';
		logger.warn(feeCatalogError.value, error);
	}
};

// 优惠券
const selectedCoupon = ref<any>(null);
// 详情弹窗
const detailPopup = ref({
	visible: false,
	title: '',
	subtitle: '',
	content: ''
});
const serverPriceDetail = ref<PriceDetail | null>(null);
const quoteLoading = ref(false);
let quoteRequestId = 0;
const quotedAmounts = computed(() => getRentalQuoteAmounts(serverPriceDetail.value));
const orderIdempotencyKey = ref('');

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

// 计算保险费用
const insurancePrice = computed(() => {
	return quotedAmounts.value.insuranceFee;
});

// 计算附加服务费用
const servicesPrice = computed(() => {
	return quotedAmounts.value.serviceFee;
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

// 计算异地还车距离(公里)
const remoteReturnDistance = computed(() => {
	// 特惠套餐不支持异地还车
	if (isSpecialOffer.value) {
		return 0;
	}

	// 如果不是异地还车,返回0
	if (!orderData.value.isDifferentLocation) {
		return 0;
	}

	return serverPriceDetail.value?.crossStoreReturnDistanceKm ?? 0;
});

// 计算异地还车费用
const remoteReturnFee = computed(() => {
	return serverPriceDetail.value?.crossStoreReturnFee ?? 0;
});

// 计算优惠券抵扣
const couponDiscount = computed(() => {
	return quotedAmounts.value.couponDiscount;
});

// 计算总价
const totalPrice = computed(() => {
	return quotedAmounts.value.payableAmount;
});

const contactActions = computed(() => {
	return contactList.value.map((item: any) => ({
		name: item.name || '未命名联系人',
		subname: item.phone,
		id: item.id
	}));
});

const contactDisplayText = computed(() => {
	if (contactLoading.value) {
		return '联系人加载中...';
	}
	if (selectedContactId.value) {
		const target = contactList.value.find((item: any) => item.id === selectedContactId.value);
		if (target) {
			return `${target.name} · ${formatPhone(target.phone)}`;
		}
	}
	if (renterForm.value.name || renterForm.value.phone) {
		return '使用自定义信息';
	}
	return contactList.value.length > 0 ? '请选择联系人' : '暂无联系人';
});

// 自动计算还车时间（特惠套餐）
const calculateReturnDateTime = () => {
	if (!isSpecialOffer.value) return;

	const pickupDateTime = new Date(`${orderData.value.pickupDate} ${orderData.value.pickupTime}`);
	const returnDateTime = new Date(pickupDateTime.getTime() + specialOfferData.value.rentalDays * 24 * 60 * 60 * 1000);

	const year = returnDateTime.getFullYear();
	const month = String(returnDateTime.getMonth() + 1).padStart(2, '0');
	const day = String(returnDateTime.getDate()).padStart(2, '0');
	const hours = String(returnDateTime.getHours()).padStart(2, '0');
	const minutes = String(returnDateTime.getMinutes()).padStart(2, '0');

	orderData.value.returnDate = `${year}-${month}-${day}`;
	orderData.value.returnTime = `${hours}:${minutes}`;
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

watch(contactList, () => {
	tryPrefillFromContacts();
});


const formatPhone = (phone?: string) => {
	if (!phone) return '无手机号';
	return phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
};

const resetRenterForm = () => {
	renterForm.value = {
		name: '',
		phone: '',
		driverLicenseNo: '',
		driverLicenseFront: '',
		driverLicenseBack: ''
	};
	selectedContactId.value = '';
	licensePreview.value = { front: '', back: '' };
};

const resolveLicensePreviewUrl = (url: string) => resolveImageUrl(url, '/static/empty-contacts.png');

const applyContactToForm = (contact: any) => {
	if (!contact) return;
	renterForm.value = {
		name: contact.name || '',
		phone: contact.phone || '',
		driverLicenseNo: contact.driverLicenseNo || '',
		driverLicenseFront: contact.driverLicenseFront || '',
		driverLicenseBack: contact.driverLicenseBack || ''
	};
	selectedContactId.value = contact.id || '';
	syncLicensePreview();
};

const tryPrefillFromContacts = () => {
	if (
		selectedContactId.value ||
		renterForm.value.name ||
		renterForm.value.phone ||
		!contactList.value.length
	) {
		return;
	}
	const defaultContact = contactList.value.find((item: any) => item.isDefault) || contactList.value[0];
	if (defaultContact) {
		applyContactToForm(defaultContact);
	}
};

const loadContacts = async () => {
	contactLoading.value = true;
	try {
		await contactStore.fetchContacts();
		tryPrefillFromContacts();
	} catch (error) {
		logger.error('加载联系人失败', error);
	} finally {
		contactLoading.value = false;
	}
};

const openContactSelector = () => {
	if (contactLoading.value) {
		return;
	}
	if (!contactList.value.length) {
		uni.showModal({
			title: '提示',
			content: '暂无常用联系人，是否前往添加？',
			confirmText: '去添加',
			cancelText: '暂不',
			success: (res) => {
				if (res.confirm) {
					goToContactManage();
				}
			}
		});
		return;
	}
	contactSheetVisible.value = true;
};

const handleContactSelect = (action: any) => {
	const selected = contactList.value.find((item: any) => item.id === action.id);
	if (selected) {
		applyContactToForm(selected);
	}
	contactSheetVisible.value = false;
};

const goToContactManage = () => {
	uni.navigateTo({
		url: '/pages/profile-sub/contacts'
	});
};

const onRenterFieldInput = () => {
	// 当用户手动修改表单时，清除已选择的联系人
	// v-model 会自动更新 renterForm 的值，这里只需要清除联系人选择状态
	if (selectedContactId.value) {
		selectedContactId.value = '';
	}
};

const syncLicensePreview = async () => {
	licensePreview.value = {
		front: renterForm.value.driverLicenseFront ? resolveLicensePreviewUrl(renterForm.value.driverLicenseFront) : '',
		back: renterForm.value.driverLicenseBack ? resolveLicensePreviewUrl(renterForm.value.driverLicenseBack) : ''
	};
  await Promise.all([
    renterForm.value.driverLicenseFront
      ? downloadPrivateAsset(renterForm.value.driverLicenseFront).then((url) => { licensePreview.value.front = url }).catch(() => undefined)
      : Promise.resolve(),
    renterForm.value.driverLicenseBack
      ? downloadPrivateAsset(renterForm.value.driverLicenseBack).then((url) => { licensePreview.value.back = url }).catch(() => undefined)
      : Promise.resolve()
  ])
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
				licensePreview.value[type] = path;
				await uploadLicenseFile(type, path);
			}
		}
	});
};

const uploadLicenseFile = async (type: LicenseSide, localPath: string) => {
	licenseUploading.value[type] = true;
	uni.showLoading({ title: '上传中...' });
	try {
		const url = await uploadDriverLicenseImage(localPath, type);
		if (type === 'front') {
			renterForm.value.driverLicenseFront = url;
		} else {
			renterForm.value.driverLicenseBack = url;
		}
		// 保留本地临时路径作为缩略图（Mock 环境下 CDN URL 不存在）
		// licensePreview.value[type] = url;
		if (selectedContactId.value) {
			selectedContactId.value = '';
		}
		uni.showToast({ title: '上传成功', icon: 'success' });
	} catch (error) {
		logger.error('上传驾驶证失败', error);
		uni.showToast({ title: '上传失败，请重试', icon: 'none' });
	} finally {
		licenseUploading.value[type] = false;
		uni.hideLoading();
	}
};

const removeLicense = (type: LicenseSide) => {
	if (type === 'front') {
		renterForm.value.driverLicenseFront = '';
	} else {
		renterForm.value.driverLicenseBack = '';
	}
	licensePreview.value[type] = '';
	if (selectedContactId.value) {
		selectedContactId.value = '';
	}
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
	if (!/^[A-Za-z0-9]{6,20}$/.test(renterForm.value.driverLicenseNo)) {
		uni.showToast({ title: '请输入正确的驾驶证号', icon: 'none' });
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
	return true;
};

const persistContactIfNeeded = async () => {
	const createCurrentContact = async (isDefault: boolean) => {
		const payload = {
			name: renterForm.value.name.trim(),
			phone: renterForm.value.phone.trim(),
			idCard: '',
			driverLicenseNo: renterForm.value.driverLicenseNo.trim(),
			driverLicenseFront: renterForm.value.driverLicenseFront,
			driverLicenseBack: renterForm.value.driverLicenseBack,
			isDefault
		};
		const success = await contactStore.addContact(payload);
		if (success) {
			const latest = contactList.value.find(
				(item: any) => item.phone === renterForm.value.phone.trim()
			);
			if (latest) {
				selectedContactId.value = latest.id;
				logger.debug('创建新联系人', payload);
				return latest.id;
			}
		}
		return '';
	};

	// 如果已选择联系人，检查是否需要更新信息
	if (selectedContactId.value) {
		const selectedContact = contactList.value.find((item: any) => item.id === selectedContactId.value);
		if (selectedContact) {
			// 检查是否有新增或更新的信息
			const needsUpdate =
				(renterForm.value.driverLicenseNo && renterForm.value.driverLicenseNo !== selectedContact.driverLicenseNo) ||
				(renterForm.value.driverLicenseFront && renterForm.value.driverLicenseFront !== selectedContact.driverLicenseFront) ||
				(renterForm.value.driverLicenseBack && renterForm.value.driverLicenseBack !== selectedContact.driverLicenseBack);

			if (needsUpdate) {
				// 更新联系人信息
				const updatePayload = {
					id: selectedContactId.value,
					name: renterForm.value.name.trim(),
					phone: renterForm.value.phone.trim(),
					idCard: selectedContact.idCard || '',
					driverLicenseNo: renterForm.value.driverLicenseNo.trim() || selectedContact.driverLicenseNo,
					driverLicenseFront: renterForm.value.driverLicenseFront || selectedContact.driverLicenseFront,
					driverLicenseBack: renterForm.value.driverLicenseBack || selectedContact.driverLicenseBack,
					isDefault: selectedContact.isDefault
				};
				const updated = await contactStore.editContact(selectedContactId.value, updatePayload);
				if (!updated) {
					selectedContactId.value = '';
					return createCurrentContact(contactList.value.length === 0);
				}
				logger.debug('更新联系人信息', updatePayload);
			}
		}
		return selectedContactId.value;
	}

	// 查找已存在的联系人（优先匹配手机号）
	const existingByPhone = contactList.value.find(
		(item: any) => item.phone === renterForm.value.phone.trim()
	);

	if (existingByPhone) {
		// 找到同手机号的联系人，合并更新信息
		const updatePayload = {
			id: existingByPhone.id,
			name: renterForm.value.name.trim() || existingByPhone.name,
			phone: renterForm.value.phone.trim(),
			idCard: existingByPhone.idCard || '',
			driverLicenseNo: renterForm.value.driverLicenseNo.trim() || existingByPhone.driverLicenseNo,
			driverLicenseFront: renterForm.value.driverLicenseFront || existingByPhone.driverLicenseFront,
			driverLicenseBack: renterForm.value.driverLicenseBack || existingByPhone.driverLicenseBack,
			isDefault: existingByPhone.isDefault
		};
		const updated = await contactStore.editContact(existingByPhone.id, updatePayload);
		if (!updated) {
			selectedContactId.value = '';
			return createCurrentContact(contactList.value.length === 0);
		}
		selectedContactId.value = existingByPhone.id;
		logger.debug('合并更新联系人信息', updatePayload);
		return existingByPhone.id;
	}

	// 没有找到已存在的联系人，创建新记录
	return createCurrentContact(contactList.value.length === 0);
};

const toggleNoticeAgreement = () => {
	noticeAgreed.value = !noticeAgreed.value;
};

const loadRentalNotices = async () => {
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

const refreshServerPrice = async () => {
	const requestId = ++quoteRequestId;
	serverPriceDetail.value = null;
	quoteLoading.value = false;
	if (!orderData.value.vehicleId || !orderData.value.pickupStoreId || !orderData.value.returnStoreId) {
		return;
	}

	quoteLoading.value = true;
	try {
		if (feeCatalogError.value) throw new Error(feeCatalogError.value);
		const quote = isSpecialOffer.value ? normalizeSpecialOfferQuote(await calculateSpecialOfferQuote({
			offerId: specialOfferData.value.id,
			pickupDate: orderData.value.pickupDate,
			pickupTime: orderData.value.pickupTime,
			insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
			selectedServices: [], couponCode: ''
		})) : await calculatePrice({
			vehicleId: orderData.value.vehicleId,
			pickupStoreId: orderData.value.pickupStoreId,
			returnStoreId: orderData.value.returnStoreId,
			pickupTime: `${orderData.value.pickupDate} ${orderData.value.pickupTime}:00`,
			returnTime: `${orderData.value.returnDate} ${orderData.value.returnTime}:00`,
			feeSelections: selectedFeeSelections.value,
			insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
			insurancePlanName: insurancePlans.value[selectedInsurance.value]?.name || '',
			additionalServices: selectedAdditionalServices.value,
			couponId: selectedCoupon.value?.id || ''
		});
		if (requestId !== quoteRequestId) return;
		serverPriceDetail.value = quote;
		if (serverPriceDetail.value) serverPriceDetail.value.priceVersion = String((serverPriceDetail.value as any).priceVersion || '');
		customerFeeQuoteVersion.value = String((serverPriceDetail.value as any).quoteVersion || '');
	} catch (error) {
		if (requestId !== quoteRequestId) return;
		serverPriceDetail.value = null;
		logger.warn('服务端订单报价暂不可用，请重新试算后提交', error);
	} finally {
		if (requestId === quoteRequestId) quoteLoading.value = false;
	}
};

watch([selectedInsurance, selectedAdditionalServices, selectedCoupon,
	() => orderData.value.pickupDate, () => orderData.value.pickupTime,
	() => orderData.value.returnDate, () => orderData.value.returnTime], () => {
	if (pageReady.value) void refreshServerPrice();
}, { deep: true });

const openNoticePopup = async () => {
	if (!rentalNotice.value.sections.length && !noticesLoading.value) {
		await loadRentalNotices();
	}
	noticePopupVisible.value = true;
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

// 日期选择变化
const onDateChange = (e: any) => {
	orderData.value.pickupDate = e.detail.value;
};

// 时间选择变化
const onTimeChange = (e: any) => {
	orderData.value.pickupTime = e.detail.value;
};

// 加载特惠套餐数据
const loadSpecialOfferData = async (offerId: string) => {
	const normalizedOfferId = typeof offerId === 'string' ? offerId.trim() : '';
	if (!normalizedOfferId) {
		throw new Error('特惠套餐信息缺失');
	}

	try {
		uni.showLoading({ title: '加载中...' });
		const detail = await getSpecialOfferDetail(normalizedOfferId);
		specialOfferData.value = detail;

		orderData.value.vehicleId = detail.vehicle.id || '';
		orderData.value.vehicleName = detail.vehicle.name || '待确认车型';
		orderData.value.vehicleType = getVehicleTypeLabel(detail.vehicle.vehicleType || detail.vehicle.typeCode);
		orderData.value.vehicleImage = resolveVehicleImageUrl(detail.vehicle.image || detail.vehicle.images?.[0]);
		orderData.value.seats = detail.vehicle.seats || 0;
		orderData.value.beds = detail.vehicle.beds || 0;
		orderData.value.dailyPrice = detail.packagePrice;
		orderData.value.pickupLocation = [detail.pickupStore.name, detail.pickupStore.address].filter(Boolean).join(' - ');
		orderData.value.pickupStore = detail.pickupStore.name || '';
		orderData.value.pickupStoreId = detail.pickupStore.id || getStoreIdByName(detail.pickupStore.name) || '';
		orderData.value.returnLocation = [detail.returnStore.name, detail.returnStore.address].filter(Boolean).join(' - ');
		orderData.value.returnStore = detail.returnStore.name || '';
		orderData.value.returnStoreId = detail.returnStore.id || getStoreIdByName(detail.returnStore.name) || '';
		orderData.value.isDifferentLocation = detail.pickupStore.id
			? detail.pickupStore.id !== detail.returnStore.id
			: detail.pickupStore.name !== detail.returnStore.name;
		orderData.value.pickupDate = detail.availableTimeRange.start || orderData.value.pickupDate;
		orderData.value.pickupTime = orderData.value.pickupTime || '09:00';

		calculateReturnDateTime();
	} catch (error) {
		logger.error('加载特惠套餐失败:', error);
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		});
		throw error;
	} finally {
		uni.hideLoading();
	}
};

const handleCouponSelected = (coupon: any) => {
	if (isSpecialOffer.value) return;
	selectedCoupon.value = coupon || null;
	logger.debug('选中优惠券:', coupon);
};

const setupOrderPage = async (options: any) => {
	channelCode.value = typeof options?.channelCode === 'string' ? options.channelCode.trim() : '';
	if (options.type === 'special-offer' && options.offerId) {
		orderType.value = 'special-offer';
		await loadSpecialOfferData(options.offerId);
		selectedCoupon.value = null;
	} else if (options.vehicleId) {
		orderType.value = 'normal';
		orderData.value.vehicleId = options.vehicleId;

		// 从本地存储读取完整的预订数据
		const bookingData = uni.getStorageSync('order_booking_data');

		if (bookingData && bookingData.vehicle && bookingData.searchParams) {
			const { vehicle, searchParams } = bookingData;

			// 更新车辆信息
			orderData.value.vehicleName = vehicle.name;
			orderData.value.vehicleType = getVehicleTypeLabel(vehicle.vehicleType || vehicle.typeCode);
			orderData.value.vehicleImage = resolveVehicleImageUrl(vehicle.image || vehicle.images?.[0]);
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
			orderData.value.isDifferentLocation = searchParams.isDifferentLocation || false;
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
	await refreshServerPrice();
	if (contactList.value.length) {
		tryPrefillFromContacts();
	} else {
		loadContacts();
	}
	loadRentalNotices();
	noticeAgreed.value = false;

	pageReady.value = true;
};

const ensureAuth = (options: any) => {
	redirectUrl.value = buildRedirectUrl('/pages/order/confirm', options || {});
	if (isLoggedIn()) {
		return true;
	}
	return requireLogin(redirectUrl.value);
};

onLoad(async (options: any) => {
	cachedRouteParams = options || {};
	pageReady.value = false;
	if (!ensureAuth(cachedRouteParams)) {
		return;
	}
	await setupOrderPage(cachedRouteParams);
	await loadCustomerFeeOptions();
});

onShow(async () => {
	if (!pageReady.value && cachedRouteParams && isLoggedIn()) {
		await setupOrderPage(cachedRouteParams);
			await loadCustomerFeeOptions();
	}
});

// 页面卸载时移除监听
onUnmounted(() => {
	if (couponListener) {
		uni.$off('couponSelected', couponListener);
		couponListener = null;
	}
});

const selectInsurance = (index: number) => {
	selectedInsurance.value = index;
};

const toggleService = (index: number) => {
	additionalServices.value[index].selected = !additionalServices.value[index].selected;
};

const openDetailPopup = (payload: { title: string; subtitle?: string; content: string }) => {
	detailPopup.value = {
		visible: true,
		title: payload.title,
		subtitle: payload.subtitle || '',
		content: payload.content || '暂无详情信息'
	};
};

const closeDetailPopup = () => {
	detailPopup.value.visible = false;
};

const selectCoupon = () => {
	if (isSpecialOffer.value) {
		uni.showToast({
			title: '特惠套餐不支持使用优惠券',
			icon: 'none'
		});
		return;
	}
	// 跳转到优惠券选择页面
	uni.navigateTo({
		url: `/pages/order/select-coupon?amount=${totalPrice.value}&selectedId=${selectedCoupon.value?.id || ''}&productType=vehicle`
	});
};

const handleSubmit = async () => {
	if (!isLoggedIn()) {
		requireLogin(redirectUrl.value);
		return;
	}
	if (!validateRenterForm()) {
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

		if (!range.start || !range.end || Number.isNaN(pickupDate.getTime()) || !startDate || !endDate || pickupDate < startDate || pickupDate > endDate) {
			uni.showToast({
				title: '请选择有效的取车日期',
				icon: 'none'
			});
			return;
		}
	}

	// 防重复提交
	if (isSubmitting.value) return;
	isSubmitting.value = true;

	// 调用真实的创建订单 API
	uni.showLoading({ title: '提交中...' });

	try {
		await refreshServerPrice();
		if (quoteLoading.value || !serverPriceDetail.value) throw new Error('订单报价暂不可用，请稍后重试');
		const submittedQuoteId = quoteRequestId;
		// 联系人保存和订单创建必须处于同一条可恢复的提交链路中。
		// 联系人接口返回 401 时，request 层会清理本地会话；此处统一捕获，
		// 避免异常发生在 try 外导致按钮看起来无响应。
		const contactId = await persistContactIfNeeded();
		if (submittedQuoteId !== quoteRequestId || quoteLoading.value || !serverPriceDetail.value) throw new Error('订单选项已变化，请确认最新报价后重新提交');
		const renterInfo = {
			id: contactId,
			contactId,
			name: renterForm.value.name.trim(),
			phone: renterForm.value.phone.trim(),
			driverLicenseNo: renterForm.value.driverLicenseNo.trim(),
			driverLicenseFront: renterForm.value.driverLicenseFront,
			driverLicenseBack: renterForm.value.driverLicenseBack
		};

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
			vehicleId: orderData.value.vehicleId,
			pickupStoreId,
			returnStoreId,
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
				driverLicense: renterInfo.driverLicenseNo || ''
			},
			remarks: `租车人：${renterInfo.name}，电话：${renterInfo.phone}`
		};
		if (NEXT_API_BASE_URL) {
			if (!serverPriceDetail.value?.priceVersion || !Number.isFinite(Number(serverPriceDetail.value.totalAmount))) {
				throw new Error('订单价格版本缺失，请重新试算');
			}
			orderIdempotencyKey.value ||= `rental-${Date.now()}-${Math.random().toString(36).slice(2)}`;
			Object.assign(orderParams, {
				totalAmount: serverPriceDetail.value.totalAmount,
				priceVersion: serverPriceDetail.value.priceVersion,
				idempotencyKey: orderIdempotencyKey.value
			});
		}

		if (!orderParams.pickupStoreId || !orderParams.returnStoreId) {
			throw new Error('门店信息缺失，请返回重新选择门店');
		}
		if (!orderParams.pickupTime || !orderParams.returnTime) {
			throw new Error('取还车时间缺失，请重新选择');
		}

		logger.debug('创建订单参数', orderParams);

		// 调用创建订单 API
		const createdOrder = isSpecialOffer.value
				? await createSpecialOfferOrder({
					offerId: specialOfferData.value.id,
					pickupDate: orderData.value.pickupDate,
					pickupTime: orderData.value.pickupTime,
					insuranceType: insurancePlans.value[selectedInsurance.value]?.code || '',
					selectedServices: [],
					couponCode: '',
					channelCode: channelCode.value || undefined,
					remarks: `租车人：${renterInfo.name}，电话：${renterInfo.phone}`,
					contactInfo: {
						name: renterInfo.name,
						phone: renterInfo.phone,
						idCard: '',
						driverLicense: renterInfo.driverLicenseNo || ''
					}
				})
				: await createOrder(orderParams);

		logger.debug('订单创建成功', createdOrder);

		uni.hideLoading();
		isSubmitting.value = false;

		const orderResult = createdOrder as any;
		const orderId = orderResult.id;
		const orderNo = orderResult.orderNo;
		const payableAmount = Number(orderResult.actualAmount ?? orderResult.actualPrice ?? orderResult.totalAmount ?? orderResult.totalPrice ?? totalPrice.value);

		logger.debug('订单信息', { orderId, orderNo, payableAmount });

		uni.navigateTo({
			url: `/pages/order/pay?orderId=${orderId}&orderNo=${orderNo}&amount=${payableAmount}`
		});
	} catch (error) {
		logger.error('创建订单失败', error);
		uni.hideLoading();
		isSubmitting.value = false;

		// 401 会由 request 层清理会话。不要继续停留在确认页让用户重复点击，
		// 而是保留当前确认页参数并回到登录页，登录成功后可继续订单流程。
		if (!isLoggedIn()) {
			requireLogin(redirectUrl.value);
			return;
		}

		uni.showToast({
			title: '订单创建失败，请重试',
			icon: 'none',
			duration: 2000
		});
	}
};
</script>

<style scoped lang="scss">
.order-confirm-page {
	min-height: 100vh;
	background-color: $uni-bg-color;
	display: flex;
	flex-direction: column;
}

.content-scroll {
	flex: 1;
	height: 0;
}

.section {
	background-color: #FFFFFF;
	padding: $uni-spacing-lg;
	margin-bottom: $uni-spacing-md;
	border-radius: $uni-radius-lg;
	box-shadow: $uni-shadow-card;
}

.section-title {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-text-color;
	margin-bottom: $uni-spacing-md;
	position: relative;
	padding-left: $uni-spacing-md;

	&::before {
		content: '';
		position: absolute;
		left: 0;
		top: 50%;
		transform: translateY(-50%);
		width: 6rpx;
		height: 28rpx;
		background: $uni-color-primary-gradient;
		border-radius: 3rpx;
	}
}

// 车辆信息
.vehicle-info {
	display: flex;
	gap: $uni-spacing-md;
	padding: 20rpx;
	background: linear-gradient(135deg, #FFF9F0 0%, #FFFFFF 100%);
	border-radius: $uni-radius-sm;
	border: 1rpx solid #FFE8CC;
}

.vehicle-image {
	width: 160rpx;
	height: 120rpx;
	border-radius: $uni-radius-sm;
	background-color: #F5F5F5;
	box-shadow: 0 4rpx 12rpx rgba(0, 0, 0, 0.08);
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
	font-size: 24rpx;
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
	background: linear-gradient(135deg, #FFF5E9 0%, #FFFBF5 100%);
	border-radius: $uni-radius-sm;
	border: 2rpx solid #FFE4C4;
}

.duration-icon {
	width: 48rpx;
	height: 48rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: $uni-color-primary-gradient;
	border-radius: 50%;
	box-shadow: 0 4rpx 12rpx rgba(255, 159, 41, 0.3);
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
	color: $uni-color-primary;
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
	background: linear-gradient(135deg, #FFF9F0 0%, #FFFFFF 100%);
	border-radius: $uni-radius-sm;
	border: 2rpx solid #FFE8CC;
}

.selector-title {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	margin-bottom: $uni-spacing-sm;
}

.title-text {
	font-size: 28rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.selector-tip {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	margin-bottom: 20rpx;
	padding: $uni-spacing-sm;
	background-color: rgba(255, 159, 41, 0.1);
	border-radius: $uni-radius-xs;
}

.tip-text {
	font-size: 24rpx;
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
	font-size: 28rpx;
	color: $uni-text-color-secondary;
}

.picker-value {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
}

.value-text {
	font-size: 28rpx;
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
	font-size: 28rpx;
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
	background: linear-gradient(135deg, #4CAF50 0%, #66BB6A 100%);
	box-shadow: 0 0 0 4rpx rgba(76, 175, 80, 0.15);
}

.timeline-item.return .dot-inner {
	background: linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%);
	box-shadow: 0 0 0 4rpx rgba(255, 159, 41, 0.15);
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
	font-size: 28rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.timeline-badge {
	margin-left: 8rpx;
	padding: 4rpx 12rpx;
	font-size: 20rpx;
	color: #FF9F29;
	background-color: rgba(255, 159, 41, 0.1);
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
	background: linear-gradient(135deg, rgba(255, 159, 41, 0.1) 0%, rgba(255, 184, 77, 0.05) 100%);
	border-radius: $uni-radius-sm;
	border-left: 4rpx solid #FF9F29;
}

.notice-text {
	flex: 1;
	font-size: 24rpx;
	color: $uni-text-color-secondary;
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
		border-color: transparent;
		background: linear-gradient(white, white) padding-box,
		            linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%) border-box;
		box-shadow: 0 4rpx 16rpx rgba(255, 159, 41, 0.15);
		
		.insurance-name {
			color: #FF9F29;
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
	font-size: 28rpx;
	font-weight: bold;
	color: $uni-text-color;
	transition: color 0.3s ease;
}

.insurance-price {
	font-size: 24rpx;
	color: $uni-color-primary;
	font-weight: 600;
}

.insurance-desc {
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
	line-height: 1.6;
}

.insurance-detail-trigger {
	display: flex;
	align-items: center;
	gap: 4rpx;
	color: $uni-text-color-placeholder;
	padding-left: 8rpx;
}

.insurance-detail-text {
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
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
	font-size: 28rpx;
	color: $uni-text-color;
}

.service-price {
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
}

.service-detail-trigger {
	display: flex;
	align-items: center;
	gap: 4rpx;
	color: $uni-text-color-placeholder;
	padding-left: 12rpx;
}

.service-detail-text {
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
}

.renter-section {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.contact-selector {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 20rpx 24rpx;
	background-color: #fff7ed;
	border-radius: $uni-radius-sm;
	border: 1rpx solid rgba(255, 159, 41, 0.3);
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
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
}

.helper-link {
	color: $uni-color-primary;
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
	border: 1rpx dashed rgba(255, 159, 41, 0.5);
	border-radius: $uni-radius-sm;
	background-color: #fffaf4;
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
	font-size: 24rpx;
}

.license-ops {
	display: flex;
	align-items: center;
	gap: 24rpx;
	flex-wrap: wrap;
	justify-content: flex-start;
	font-size: 24rpx;
	color: $uni-color-primary;
}

.op-link {
	color: $uni-color-primary;
}

.op-link.danger {
	color: #f56c6c;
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
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
}

.brief-action {
	display: flex;
	align-items: center;
	gap: 6rpx;
	font-size: 26rpx;
	color: $uni-color-primary;
	padding: 8rpx 12rpx;
	border-radius: 999rpx;
	background-color: rgba(255, 159, 41, 0.1);
}

.brief-action .action-text {
	font-size: 26rpx;
	color: inherit;
}

.notice-loading {
	display: flex;
	align-items: center;
	gap: 12rpx;
	font-size: 24rpx;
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
	font-size: 28rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.notice-highlight {
	font-size: 24rpx;
	color: #ff9f29;
	background-color: rgba(255, 159, 41, 0.12);
	padding: 6rpx 12rpx;
	border-radius: 8rpx;
}

.notice-summary {
	font-size: 24rpx;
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
	color: #ff9f29;
	background-color: rgba(255, 159, 41, 0.15);
	padding: 4rpx 12rpx;
	border-radius: 999rpx;
}

.item-desc {
	flex: 1;
	font-size: 24rpx;
	color: #555;
	line-height: 1.6;
}

.notice-paragraphs {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.paragraph-text {
	font-size: 24rpx;
	color: #555;
	line-height: 1.6;
}

.notice-empty {
	padding: 24rpx;
	border-radius: $uni-radius-sm;
	background-color: #f9fafb;
	text-align: center;
	color: $uni-text-color-placeholder;
	font-size: 24rpx;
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
	background-color: #fff7ed;
	border: 1rpx dashed rgba(255, 159, 41, 0.5);
	border-radius: $uni-radius-sm;
	font-size: 24rpx;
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
	height: 80rpx;
	line-height: 80rpx;
	background: linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%);
	color: #FFFFFF;
	border-radius: 40rpx;
	font-size: 28rpx;
	font-weight: bold;
	border: none;
	
	&::after {
		border: none;
	}
}

// 功能详情弹窗
.detail-popup-overlay {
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
	z-index: 200;
}

.detail-popup-container {
	width: 100%;
	background-color: #FFFFFF;
	border-radius: 24rpx 24rpx 0 0;
	padding: 32rpx;
	box-shadow: 0 -12rpx 24rpx rgba(0, 0, 0, 0.1);
}

.detail-popup-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 16rpx;
}

.detail-popup-title {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}

.popup-title-text {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-text-color;
}

.popup-subtitle-text {
	font-size: 26rpx;
	color: #FF9F29;
}

.detail-popup-body {
	max-height: 300rpx;
	margin-bottom: 24rpx;
}

.detail-popup-content {
	font-size: 26rpx;
	color: $uni-text-color-secondary;
	line-height: 1.6;
}

.detail-popup-btn {
	width: 100%;
	height: 80rpx;
	line-height: 80rpx;
	background: linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%);
	color: #FFFFFF;
	border-radius: 40rpx;
	font-size: 28rpx;
	font-weight: bold;
	border: none;
	
	&::after {
		border: none;
	}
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
	font-size: 28rpx;
	color: $uni-text-color-placeholder;
}

.savings-tip {
	display: flex;
	align-items: center;
	gap: 8rpx;
	margin-top: 16rpx;
	padding: 12rpx 16rpx;
	background: linear-gradient(135deg, rgba(82, 196, 26, 0.1) 0%, rgba(82, 196, 26, 0.05) 100%);
	border-radius: 8rpx;
	border-left: 4rpx solid #52C41A;
}

.savings-text {
	font-size: 26rpx;
	color: #52C41A;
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
			color: #F44336;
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
			font-size: 36rpx;
			font-weight: bold;
			color: $uni-color-primary;
		}
	}
}

.detail-label {
	font-size: 28rpx;
	color: $uni-text-color-secondary;
}

.detail-value {
	font-size: 28rpx;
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
	background: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 1) 100%);
	backdrop-filter: blur(20rpx);
	border-top: 1rpx solid rgba(0, 0, 0, 0.05);
	box-shadow: 0 -8rpx 24rpx rgba(0, 0, 0, 0.08);
	z-index: 100;
}

.total-info {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.total-label {
	font-size: 24rpx;
	color: $uni-text-color-placeholder;
}

.total-price {
	display: flex;
	align-items: baseline;
	color: $uni-color-primary;
	
	.currency {
		font-size: 24rpx;
		font-weight: bold;
	}
	
	.price {
		font-size: 40rpx;
		font-weight: bold;
		margin-left: 4rpx;
	}
}

.submit-btn {
	margin: 0;
	padding: 0 56rpx;
	height: 88rpx;
	line-height: 88rpx;
	font-size: 32rpx;
	background: linear-gradient(135deg, #FF9F29 0%, #FFB84D 100%);
	color: #FFFFFF;
	border-radius: 44rpx;
	font-weight: bold;
	box-shadow: 0 8rpx 24rpx rgba(255, 159, 41, 0.35);
	transition: all 0.3s ease;
	
	&::after {
		border: none;
	}
	
	&:active {
		transform: scale(0.98);
		box-shadow: 0 4rpx 16rpx rgba(255, 159, 41, 0.3);
	}
}
</style>
