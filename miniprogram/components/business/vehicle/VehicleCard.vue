<template>
	<view class="vehicle-card" @tap="handleClick">
		<!-- 大图展示区域 -->
		<view class="image-wrapper">
			<image class="vehicle-image" :src="displayImage" mode="aspectFill"></image>
			<!-- 收藏按钮 (悬浮) -->
			<view v-if="showFavoriteButton" class="favorite-btn" @tap.stop="handleFavorite">
				<u-icon 
					:name="favoritedState ? 'heart-fill' : 'heart'" 
					size="20" 
					:color="favoritedState ? 'var(--dd-danger)' : '#FFFFFF'"
				></u-icon>
			</view>
			<!-- 品牌Logo/水印 (可选) -->
			<view v-if="data.brand" class="brand-tag">{{ data.brand }}</view>
		</view>

		<!-- 信息区域 -->
		<view class="card-body">
			<text class="title">{{ displayName }}</text>

			<!-- 标签行 -->
			<view class="tags-row">
				<view v-for="(tag, index) in displayTags" :key="index" class="tag-item">
					{{ tag }}
				</view>
			</view>

			<!-- 规格参数 (图标化) -->
			<view class="card-footer">
				<view class="specs-row">
					<view class="spec-item">
						<u-icon name="car" size="14" color="var(--dd-nav)"></u-icon>
						<text class="spec-text">{{ displayType }}</text>
					</view>
					<view class="spec-item">
						<u-icon name="account-fill" size="14" color="var(--dd-nav)"></u-icon>
						<text class="spec-text">{{ seatBedText }}</text>
					</view>
					<view class="spec-item">
						<u-icon name="setting-fill" size="14" color="var(--dd-nav)"></u-icon>
						<text class="spec-text">{{ displayTransmission }}</text>
					</view>
				</view>
				<view class="price-box">
					<text v-if="displayPrice !== '待配置'" class="currency">¥</text>
					<text class="amount" :class="{ 'amount--unavailable': displayPrice === '待配置' }">{{ displayPrice }}</text>
					<text v-if="displayPrice !== '待配置'" class="unit">/日</text>
				</view>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getVehicleTypeLabel } from '@/types/vehicle-types'
import { resolveVehicleImageUrl } from '@/utils/image-url'

export interface VehicleCardData {
	id: string
	name?: string
	image?: string
	images?: string[]
	type?: string
	seats?: number
	beds?: number
	transmission?: string
	price?: number | string
	priceUnavailable?: boolean
	tags?: string[]
	brand?: string
	// 兼容字段
	rentalPricing?: { finalDailyPrice?: number | string }
	pricePerDay?: number | string
	basePrice?: number | string
	specs?: { seats?: number; beds?: number }
	specifications?: { seats?: number; beds?: number }
	features?: string[]
}

const props = defineProps<{
	data: VehicleCardData
	favorited?: boolean
	showFavoriteButton?: boolean
}>()

const emit = defineEmits<{
	(e: 'click', data: VehicleCardData): void
	(e: 'favorite-change', favorited: boolean): void
}>()

const favoritedState = ref(!!props.favorited)

watch(() => props.favorited, (val) => { favoritedState.value = !!val }, { immediate: true })

const showFavoriteButton = computed(() => props.showFavoriteButton !== false)

const displayImage = computed(() => resolveVehicleImageUrl(props.data.image || props.data.images?.[0]))
const displayName = computed(() => props.data.name || '房车')

const displayType = computed(() => getVehicleTypeLabel(props.data.type))
const seatCount = computed(() => props.data.seats ?? props.data.specs?.seats)
const bedCount = computed(() => props.data.beds ?? props.data.specs?.beds)

const seatBedText = computed(() => {
	const s = seatCount.value;
	const b = bedCount.value;
	if (s && b) return `${s}座${b}卧`;
	if (s) return `${s}座`;
	return '配置待确认';
})

const displayTransmission = computed(() => props.data.transmission || '自动/手动')

const displayPrice = computed(() => {
	if (props.data.priceUnavailable) return '待配置'
	const p = props.data.price ?? props.data.rentalPricing?.finalDailyPrice ?? props.data.pricePerDay
	return p == null || !Number.isFinite(Number(p)) ? '待配置' : Number(p).toFixed(0)
})

const displayTags = computed(() => {
	// 优先显示自定义标签，否则显示自动生成的标签
	if (props.data.tags && props.data.tags.length) return props.data.tags.slice(0, 3);
	const tags: string[] = [];
	if (props.data.brand) tags.push(props.data.brand);
	return tags;
})

const handleClick = () => emit('click', props.data)
const handleFavorite = () => {
	favoritedState.value = !favoritedState.value
	emit('favorite-change', favoritedState.value)
}
</script>

<style scoped lang="scss">
.vehicle-card {
	background-color: var(--dd-surface);
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius-lg);
	overflow: hidden;
	box-shadow: $uni-shadow-card;
	position: relative;
	
	&:active {
		transform: scale(0.99);
		box-shadow: $uni-shadow-sm;
	}
}

.image-wrapper {
	position: relative;
	width: 100%;
	height: 288rpx;
}

.vehicle-image {
	width: 100%;
	height: 100%;
	background-color: #F2F3F5;
}

.favorite-btn {
	position: absolute;
	top: 24rpx;
	right: 24rpx;
	width: 64rpx;
	height: 64rpx;
	background: rgba(0,0,0,0.3);
	backdrop-filter: blur(4px);
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.brand-tag {
	position: absolute;
	bottom: 24rpx;
	left: 24rpx;
	background: rgba(0,0,0,0.6);
	color: #FFF;
	font-size: 20rpx;
	padding: 4rpx 12rpx;
	border-radius: 8rpx;
	backdrop-filter: blur(4px);
}

.card-body {
	padding: 16rpx 20rpx;
}

.title {
	display: block;
	margin-bottom: 8rpx;
	font-size: var(--dd-mini-title);
	font-weight: bold;
	color: $uni-text-color;
	line-height: var(--dd-leading-title);
}

.price-box {
	display: flex;
	align-items: baseline;
	color: var(--dd-action-primary);
	flex-shrink: 0;
	margin-left: auto;
}

.currency {
	font-size: 24rpx;
	font-weight: bold;
}

.amount {
	font-size: var(--dd-mini-price);
	font-weight: bold;
	font-variant-numeric: tabular-nums;
	margin: 0 2rpx;
}

.amount--unavailable {
	color: var(--dd-text-secondary);
	font-size: var(--dd-mini-support);
}

.unit {
	font-size: 22rpx;
	color: $uni-text-color-secondary;
}

.tags-row {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-bottom: 8rpx;
}

.tag-item {
	font-size: var(--dd-mini-support);
	color: var(--dd-nav);
	background-color: var(--dd-teal-50);
	padding: 4rpx 16rpx;
	border-radius: 20rpx;
}

.card-footer {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	justify-content: space-between;
	gap: 8rpx 16rpx;
}

.specs-row {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx 16rpx;
}

.spec-item {
	display: flex;
	align-items: center;
	gap: 8rpx;
}

.spec-text {
	font-size: 24rpx;
	color: $uni-text-color-secondary;
}
</style>
