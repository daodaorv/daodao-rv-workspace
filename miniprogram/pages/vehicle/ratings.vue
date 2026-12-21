<template>
	<view class="ratings-page">
		<view v-if="total > 0" class="card summary">
			<text>平均评分 {{ averageRating.toFixed(1) }} / 5</text>
			<text>共 {{ total }} 条评价</text>
		</view>
		<view v-for="review in reviews" :key="review.id" class="card review">
			<view class="review-header">
				<text>{{ review.userName || '用户' }}</text>
				<text class="metadata">{{ review.date }} · {{ review.rating }} 星</text>
			</view>
			<text class="review-content">{{ review.content }}</text>
			<view v-if="review.images.length" class="photos">
				<button
					v-for="(image, index) in review.images"
					:key="index"
					class="photo-button"
					:aria-label="`查看第 ${index + 1} 张评价图片`"
					@tap="previewImage(review.images, index)"
				>
					<image :src="image" mode="aspectFill" lazy-load />
				</button>
			</view>
		</view>
		<view v-if="error" class="card feedback" role="alert">
			<text>{{ error }}</text>
			<button v-if="vehicleId" class="action" @tap="loadRatings">重试</button>
		</view>
		<view v-else-if="loading" class="card feedback" role="status">正在加载评价</view>
		<view v-else-if="!reviews.length" class="card feedback">暂无评价</view>
		<button v-else-if="hasMore" class="action" @tap="loadRatings">加载更多评价</button>
	</view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getVehicleRatings, type VehicleRatingsResponse } from '@/api/rating'

const vehicleId = ref('')
const reviews = ref<VehicleRatingsResponse['list']>([])
const averageRating = ref(0)
const total = ref(0)
const hasMore = ref(true)
const loading = ref(false)
const error = ref('')
let nextPage = 1

async function loadRatings() {
	if (!vehicleId.value || loading.value || !hasMore.value) return
	loading.value = true
	error.value = ''
	try {
		const result = await getVehicleRatings(vehicleId.value, { page: nextPage, pageSize: 10 })
		const seenIds = new Set(reviews.value.map((review) => review.id))
		for (const review of result.list) {
			if (seenIds.has(review.id)) continue
			seenIds.add(review.id)
			reviews.value.push(review)
		}
		averageRating.value = result.averageRating
		total.value = result.total
		hasMore.value = result.hasMore
		nextPage = result.page + 1
	} catch {
		error.value = '评价加载失败，请重试'
	} finally {
		loading.value = false
	}
}

function previewImage(images: string[], index: number) {
	uni.previewImage({ urls: images, current: images[index] })
}

onLoad((options) => {
	vehicleId.value = options?.id?.trim() || ''
	if (!vehicleId.value) {
		error.value = '缺少车辆信息，请返回车辆详情后重试'
		return
	}
	void loadRatings()
})
</script>

<style scoped>
.ratings-page {
	min-height: 100vh;
	box-sizing: border-box;
	padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
	background: var(--dd-bg);
	color: var(--dd-ink);
	font-size: var(--dd-mini-body);
}

.card {
	margin-bottom: 16rpx;
	padding: 24rpx;
	border: 1px solid var(--dd-line);
	border-radius: var(--dd-radius-lg);
	background: var(--dd-surface);
}

.summary, .review-header {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	gap: 12rpx;
}

.summary {
	font-weight: 600;
	color: var(--dd-teal-800);
}

.metadata, .feedback {
	color: var(--dd-text-secondary);
}

.metadata {
	font-size: var(--dd-mini-support);
}

.review-content {
	display: block;
	margin-top: 12rpx;
	line-height: var(--dd-leading-body);
	overflow-wrap: anywhere;
}

.photos {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 16rpx;
}

.photo-button {
	width: 144rpx;
	height: 144rpx;
	margin: 0;
	padding: 0;
	overflow: hidden;
	border-radius: var(--dd-radius);
}

.photo-button image {
	width: 100%;
	height: 100%;
}

.feedback {
	text-align: center;
}

.action {
	margin-top: 16rpx;
	background: var(--dd-teal-700);
	color: var(--dd-surface);
	font-size: var(--dd-mini-button);
}
</style>
