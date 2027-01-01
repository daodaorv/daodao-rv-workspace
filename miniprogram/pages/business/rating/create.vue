<template>
	<view class="rating-create-page">
		<!-- 订单信息 -->
		<view class="order-info">
			<view class="info-row">
				<text class="label">订单类型</text>
				<text class="value">{{ getTypeName(ratingType) }}</text>
			</view>
			<view class="info-row">
				<text class="label">服务名称</text>
				<text class="value">{{ targetName }}</text>
			</view>
		</view>

		<!-- 评分区域 -->
		<view class="rating-section">
			<view class="section-title">
				<text>服务评分</text>
				<text class="required">*</text>
			</view>
			<view class="star-rating">
				<view
					v-for="star in 5"
					:key="star"
					class="star-item"
					@click="handleStarClick(star)"
				>
					<u-icon
						:name="star <= rating ? 'star-filled' : 'star'"
						:color="star <= rating ? '#FF8A1F' : '#E0E0E0'"
						size="40"
					/>
				</view>
			</view>
			<view class="rating-desc">
				<text>{{ getRatingDesc(rating) }}</text>
			</view>
		</view>

		<!-- 评价标签 -->
		<view class="tags-section">
			<view class="section-title">
				<text>选择标签</text>
			</view>
			<view class="tags-list">
				<view
					v-for="tag in availableTags"
					:key="tag"
					class="tag-item"
					:class="selectedTags.includes(tag) ? 'selected' : ''"
					@click="toggleTag(tag)"
				>
					<text>{{ tag }}</text>
				</view>
			</view>
		</view>

		<!-- 评价内容 -->
		<view class="content-section">
			<view class="section-title">
				<text>评价内容</text>
				<text class="required">*</text>
			</view>
			<textarea
				v-model="content"
				class="content-textarea"
				placeholder="分享您的使用体验，帮助其他用户做出选择（10-500字）"
				:maxlength="500"
				:show-confirm-bar="false"
			/>
			<view class="char-count">
				<text>{{ content.length }}/500</text>
			</view>
		</view>

		<!-- 图片上传 -->
		<view class="images-section">
			<view class="section-title">
				<text>上传图片</text>
				<text class="tip">（最多9张）</text>
			</view>
			<view class="images-grid">
				<view
					v-for="(image, index) in images"
					:key="index"
					class="image-item"
				>
					<image :src="image" mode="aspectFill" class="image"></image>
					<view v-if="canEditImages" class="image-delete" @click="deleteImage(index)">
						<u-icon name="close" color="#FFFFFF" size="16" />
					</view>
				</view>
				<view
					v-if="canEditImages && images.length < 9"
					class="image-upload"
					@click="chooseImage"
				>
					<u-icon name="camera" color="#999999" size="40" />
					<text class="upload-text">上传图片</text>
				</view>
			</view>
		</view>

		<!-- 评价激励 -->
		<view v-if="!ratingId" class="reward-section">
			<view class="reward-card">
				<view class="reward-icon">
					<u-icon name="gift-fill" color="#FF8A1F" size="32" />
				</view>
				<view class="reward-content">
					<text class="reward-title">评价奖励</text>
					<text class="reward-desc">晒图评价可获得积分奖励</text>
				</view>
			</view>
		</view>

		<!-- 底部操作栏 -->
		<view class="bottom-bar">
			<button class="submit-btn" @click="handleSubmit" :disabled="!canSubmit">
				提交评价
			</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { createRating, getMyRating, updateRating, uploadRatingImage, type RatingType } from '@/api/rating'

// 页面参数
const orderId = ref('')
const ratingId = ref('')
const ratingType = ref<RatingType>('VEHICLE')
const targetId = ref('')
const targetName = ref('')
const ready = ref(false)
const submitting = ref(false)

// 评分
const rating = ref(5)

// 选中的标签
const selectedTags = ref<string[]>([])

// 评价内容
const content = ref('')

// 上传的图片
const images = ref<string[]>([])
const imageAssetIds = ref<string[]>([])
const canEditImages = ref(true)
let expectedUpdatedAt = ''
let originalMedia = ''

// 可用标签（根据类型动态变化）
const availableTags = computed(() => {
	const tagMap: Record<RatingType, string[]> = {
		VEHICLE: ['车况好', '服务好', '性价比高', '驾驶舒适', '设施齐全', '清洁卫生'],
		CAMPSITE: ['环境好', '设施完善', '服务周到', '位置便利', '安静舒适', '性价比高'],
		TOUR: ['行程好', '领队专业', '风景美', '体验棒', '安排合理', '值得推荐']
	}
	return tagMap[ratingType.value] || []
})

// 是否可以提交
const canSubmit = computed(() => {
	const length = content.value.trim().length
	return ready.value && !submitting.value && rating.value > 0 && length >= 10 && length <= 500
})

// 获取类型名称
const getTypeName = (type: RatingType) => {
	const names: Record<RatingType, string> = {
		VEHICLE: '房车租赁',
		CAMPSITE: '营地预订',
		TOUR: '房车旅游'
	}
	return names[type]
}

// 获取评分描述
const getRatingDesc = (score: number) => {
	const descs = ['', '非常不满意', '不满意', '一般', '满意', '非常满意']
	return descs[score] || ''
}

// 处理星星点击
const handleStarClick = (star: number) => {
	rating.value = star
}

// 切换标签
const toggleTag = (tag: string) => {
	const index = selectedTags.value.indexOf(tag)
	if (index > -1) {
		selectedTags.value.splice(index, 1)
	} else {
		selectedTags.value.push(tag)
	}
}

// 选择图片
const chooseImage = () => {
	if (!ready.value || !canEditImages.value) return
	const remainCount = 9 - images.value.length
	uni.chooseImage({
		count: remainCount,
		sizeType: ['compressed'],
		sourceType: ['album', 'camera'],
		success: async (res) => {
			try {
				uni.showLoading({ title: '上传中...' })
				const paths = Array.isArray(res.tempFilePaths) ? res.tempFilePaths : [res.tempFilePaths]
				const uploaded = await Promise.all(paths.filter(Boolean).map((filePath) => uploadRatingImage(filePath)))
				images.value.push(...uploaded.map((item) => item.url))
				imageAssetIds.value.push(...uploaded.map((item) => item.assetId))
				uni.hideLoading()
			} catch (error) {
				logger.error('上传评价图片失败:', error)
				uni.hideLoading()
				uni.showToast({ title: '图片上传失败', icon: 'none' })
			}
		}
	})
}

// 删除图片
const deleteImage = (index: number) => {
	if (!canEditImages.value) return
	uni.showModal({
		title: '提示',
		content: '确定删除这张图片吗？',
		success: (res) => {
			if (res.confirm) {
				images.value.splice(index, 1)
				imageAssetIds.value.splice(index, 1)
			}
		}
	})
}


// 提交评价
const handleSubmit = async () => {
	if (submitting.value) return
	if (!canSubmit.value) {
		uni.showToast({
			title: '请完善评价内容',
			icon: 'none'
		})
		return
	}

	try {
		submitting.value = true
		uni.showLoading({ title: '提交中...' })

		const details = {
			rating: rating.value,
			content: content.value.trim(),
			tags: selectedTags.value
		}
		const media = { images: images.value, imageAssetIds: imageAssetIds.value }
		const changedMedia = canEditImages.value && JSON.stringify(media) !== originalMedia
		const result = ratingId.value
			? await updateRating(ratingId.value, { expectedUpdatedAt, ...details, ...(changedMedia ? media : {}) })
			: await createRating({
				orderId: orderId.value,
				type: ratingType.value,
				targetId: targetId.value,
				targetName: targetName.value || undefined,
				...details,
				...media
			})

		uni.hideLoading()
		ready.value = false

		uni.showModal({
			title: ratingId.value ? '修改成功' : '评价成功',
			content: !ratingId.value && result.rewardPoints > 0
				? `感谢您的评价！已获得${result.rewardPoints}积分`
				: '感谢您的评价！',
			showCancel: false,
			success: () => {
				uni.navigateBack()
			}
		})
	} catch (error) {
		logger.error('提交评价失败:', error)
		uni.hideLoading()
		uni.showToast({
			title: error instanceof Error && error.message.includes('评价已更新') ? '评价已更新，请重新打开后再修改' : '提交失败',
			icon: 'none'
		})
	} finally {
		submitting.value = false
	}
}

onLoad(async (options) => {
	ratingId.value = options?.id || ''
	if (ratingId.value) {
		try {
			const existing = await getMyRating(ratingId.value)
			if (!existing.updatedAt) throw new Error('评价版本缺失')
			expectedUpdatedAt = existing.updatedAt
			orderId.value = existing.orderId
			ratingType.value = existing.type
			targetId.value = existing.targetId
			targetName.value = existing.targetName
			rating.value = existing.rating
			content.value = existing.content
			selectedTags.value = existing.tags
			images.value = existing.images
			imageAssetIds.value = existing.imageAssetIds ?? []
			originalMedia = JSON.stringify({ images: images.value, imageAssetIds: imageAssetIds.value })
			canEditImages.value = images.value.length === imageAssetIds.value.length
			ready.value = true
		} catch (error) {
			logger.error('加载评价失败:', error)
			uni.showToast({ title: '评价加载失败', icon: 'none' })
		}
		return
	}

	const type = options?.type
	if (!options?.orderId || !options.targetId || (type !== 'VEHICLE' && type !== 'CAMPSITE' && type !== 'TOUR')) {
		uni.showToast({ title: '评价信息不完整', icon: 'none' })
		return
	}
	orderId.value = options.orderId
	ratingType.value = type
	targetId.value = options.targetId
	const name = options.targetName || ''
	try {
		targetName.value = decodeURIComponent(name)
	} catch {
		targetName.value = name
	}
	ready.value = true
})
</script>

<style lang="scss" scoped>
.rating-create-page {
	min-height: 100vh;
	background: $uni-bg-color;
	padding-bottom: calc(144rpx + env(safe-area-inset-bottom));
	overflow-x: hidden;
	box-sizing: border-box;
}

// 订单信息
.order-info {
	margin: $uni-spacing-xl;
	background: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-xl;
	border: 1rpx solid $uni-border-color;
	box-shadow: $uni-shadow-card;

	.info-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: $uni-spacing-lg 0;

		&:not(:last-child) {
			border-bottom: 1rpx solid $uni-border-color-light;
		}

		.label {
			flex-shrink: 0;
			font-size: $uni-font-size-base;
			color: $uni-text-color-placeholder;
		}

		.value {
			min-width: 0;
			margin-left: $uni-spacing-lg;
			font-size: $uni-font-size-base;
			color: $uni-text-color;
			font-weight: 500;
			text-align: right;
			word-break: break-word;
		}
	}
}

// 通用区块样式
.rating-section,
.tags-section,
.content-section,
.images-section,
.reward-section {
	margin: $uni-spacing-xl;
	background: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-xl;
	border: 1rpx solid $uni-border-color;
	box-shadow: $uni-shadow-card;
}

.section-title {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: $uni-spacing-sm;
	font-size: $uni-font-size-lg;
	font-weight: bold;
	color: $uni-text-color;
	margin-bottom: $uni-spacing-xl;

	.required {
		color: $uni-color-error;
		margin-left: $uni-spacing-sm;
	}

	.tip {
		font-size: $uni-font-size-xs;
		color: $uni-text-color-placeholder;
		font-weight: normal;
		margin-left: 0;
	}
}

// 评分区域
.star-rating {
	display: flex;
	justify-content: center;
	gap: $uni-spacing-lg;
	padding: $uni-spacing-xl 0;
	max-width: 100%;

	.star-item {
		cursor: pointer;
		transition: all 0.2s ease;

		&:active {
			transform: scale(1.1);
		}
	}
}

.rating-desc {
	text-align: center;

	text {
		font-size: $uni-font-size-base;
		color: $uni-color-primary;
		font-weight: 500;
	}
}

// 标签区域
.tags-list {
	display: flex;
	flex-wrap: wrap;
	gap: $uni-spacing-lg;

	.tag-item {
		padding: $uni-spacing-lg $uni-spacing-xl;
		background: $uni-bg-color-grey;
		border-radius: $uni-radius-btn;
		border: 2rpx solid transparent;
		transition: all 0.3s;

		text {
			font-size: $uni-font-size-sm;
			color: $uni-text-color-secondary;
		}

		&.selected {
			background: rgba($uni-color-primary, 0.08);
			border-color: $uni-color-primary;

			text {
				color: $uni-color-primary;
			}
		}
	}
}

// 评价内容
.content-textarea {
	width: 100%;
	max-width: 100%;
	min-height: 300rpx;
	padding: $uni-spacing-xl;
	background: $uni-bg-color-grey;
	border-radius: $uni-radius-lg;
	font-size: $uni-font-size-base;
	color: $uni-text-color;
	line-height: 1.6;
}

.char-count {
	text-align: right;
	margin-top: $uni-spacing-lg;

	text {
		font-size: $uni-font-size-xs;
		color: $uni-text-color-placeholder;
	}
}

// 图片上传
.images-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: $uni-spacing-lg;

	.image-item {
		position: relative;
		width: 100%;
		padding-bottom: 100%;
		border-radius: $uni-radius-lg;
		overflow: hidden;

		.image {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			height: 100%;
		}

		.image-delete {
			position: absolute;
			top: $uni-spacing-sm;
			right: $uni-spacing-sm;
			width: 48rpx;
			height: 48rpx;
			background: rgba(0, 0, 0, 0.5);
			border-radius: $uni-radius-circle;
			display: flex;
			align-items: center;
			justify-content: center;
			transition: all 0.2s ease;

			&:active {
				transform: scale(0.9);
			}
		}
	}

	.image-upload {
		width: 100%;
		padding-bottom: 100%;
		position: relative;
		background: $uni-bg-color-grey;
		border: 2rpx dashed $uni-border-color;
		border-radius: $uni-radius-lg;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		transition: all 0.2s ease;

		&:active {
			border-color: $uni-color-primary;
		}

		&::before {
			content: '';
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			bottom: 0;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
		}

		.upload-text {
			position: absolute;
			bottom: 30%;
			font-size: $uni-font-size-xs;
			color: $uni-text-color-placeholder;
		}
	}
}

// 评价激励
.reward-card {
	display: flex;
	align-items: center;
	padding: $uni-spacing-xl;
	background: $dd-orange-100;
	border-radius: $uni-radius-lg;

	.reward-icon {
		width: 64rpx;
		height: 64rpx;
		background: $uni-bg-color-card;
		border-radius: $uni-radius-circle;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-right: $uni-spacing-xl;
	}

	.reward-content {
		flex: 1;

		.reward-title {
			display: block;
			font-size: $uni-font-size-base;
			font-weight: 500;
			color: $uni-text-color;
			margin-bottom: $uni-spacing-sm;
		}

		.reward-desc {
			display: block;
			font-size: $uni-font-size-xs;
			color: $uni-color-primary;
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
	padding: $uni-spacing-md $uni-spacing-lg;
	padding-bottom: calc(#{$uni-spacing-md} + env(safe-area-inset-bottom));
	border-top: 1rpx solid $uni-border-color;
	z-index: 100;

	.submit-btn {
		width: 100%;
		height: 88rpx;
		line-height: 88rpx;
		background: $uni-color-primary;
		color: var(--dd-action-primary-text);
		border-radius: $uni-radius-btn;
		font-size: $uni-font-size-md;
		font-weight: bold;
		border: none;

		&::after {
			border: none;
		}
		transition: all 0.2s ease;

		&:active {
			transform: scale(0.98);
			opacity: 0.9;
		}

		&[disabled] {
			opacity: 0.5;
			box-shadow: none;
		}
	}
	.submit-btn:not([disabled]):hover,
	.submit-btn:not([disabled]):active {
	  color: var(--dd-action-primary-interactive-text);
	  background: var(--dd-orange-700);
	}
}
</style>
