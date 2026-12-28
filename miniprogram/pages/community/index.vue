<template>
	<view class="community-page" :style="navigationStyle">
		<!-- 顶部占位 / 标题栏 -->
		<view class="custom-header" v-if="!nativeNavigation">
			<text class="page-title">社区</text>
		</view>

		<!-- 业务入口 (沉浸式卡片) -->
		<view class="business-grid">
			<view
				v-for="card in businessCards"
				:key="card.id"
				class="biz-card"
				:class="{ 'has-image': card.image }"
				@click="navigateTo(card.link)"
			>
				<image v-if="card.image" :src="card.image" class="card-bg-image" mode="aspectFill"></image>
				<view v-if="card.image" class="card-overlay"></view>
				<view class="biz-content">
					<view class="biz-header">
						<text class="biz-title">{{ card.title }}</text>
						<u-icon name="arrow-right" :color="card.image ? '#FFFFFF' : '#055E6B'" :size="14"></u-icon>
					</view>
					<text class="biz-desc">{{ card.subtitle }}</text>
				</view>
			</view>
		</view>

		<!-- 粘性分类 Tab -->
		<view class="sticky-tabs">
			<scroll-view scroll-x class="tabs-scroll" :show-scrollbar="false">
				<view class="tabs-wrapper">
					<view
						v-for="item in categories"
						:key="item.id"
						class="tab-pill"
						:class="{ active: currentCategory === item.id }"
						@click="switchCategory(item.id)"
					>
						{{ item.name }}
					</view>
				</view>
			</scroll-view>
		</view>

		<!-- 瀑布流内容 -->
		<view class="waterfall-container">
			<view class="column">
				<view
					v-for="post in leftPosts"
					:key="post.id"
					class="post-card"
					@click="goToDetail(post.id)"
				>
					<image :src="post.cover" class="post-img" mode="widthFix" @error="useCoverFallback(post)"></image>
					<view class="post-body">
						<text class="post-title">{{ post.title }}</text>
						<text v-if="post.statusLabel" class="meta-text">{{ post.statusLabel }}</text>
						<view class="post-footer">
							<view class="user-box">
								<image :src="post.userAvatar" class="avatar" mode="aspectFill"></image>
								<text class="username">{{ post.userName }}</text>
							</view>
							<view class="like-box">
								<u-icon name="heart" :size="16" color="#999"></u-icon>
								<text class="count">{{ post.likeCount }}</text>
							</view>
						</view>
					</view>
				</view>
			</view>

			<view class="column">
				<view
					v-for="post in rightPosts"
					:key="post.id"
					class="post-card"
					@click="goToDetail(post.id)"
				>
					<image :src="post.cover" class="post-img" mode="widthFix" @error="useCoverFallback(post)"></image>
					<view class="post-body">
						<text class="post-title">{{ post.title }}</text>
						<text v-if="post.statusLabel" class="meta-text">{{ post.statusLabel }}</text>
						<view class="post-footer">
							<view class="user-box">
								<image :src="post.userAvatar" class="avatar" mode="aspectFill"></image>
								<text class="username">{{ post.userName }}</text>
							</view>
							<view class="like-box">
								<u-icon name="heart" :size="16" color="#999"></u-icon>
								<text class="count">{{ post.likeCount }}</text>
							</view>
						</view>
					</view>
				</view>
			</view>
		</view>

		<!-- 发布按钮 (FAB) -->
		<view class="fab-btn" @click="goToPublish">
			<u-icon name="plus" :size="20" color="#FFFFFF"></u-icon>
			<text class="fab-text">发布</text>
		</view>
	</view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import { ref, computed } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getCommunityFeatureCards, type FeatureCardItem } from '@/api/content'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { readCommunityViewerKey } from '@/utils/community-comment-likes'
import { logger } from '@/utils/logger'
import { getPosts, PostType } from '@/api/community'

const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

// 状态栏高度

// 分类数据
const categories = ref([
	{ id: 'all', name: '全部' },
	{ id: 'travel', name: '旅行日记' },
	{ id: 'guide', name: '攻略分享' },
	{ id: 'equipment', name: '装备测评' },
	{ id: 'camping', name: '露营生活' },
	{ id: 'food', name: '美食推荐' }
])

// 当前分类
const currentCategory = ref('all')

const fallbackBusinessCards: FeatureCardItem[] = [
	{
		id: 'community-card-campsite',
		key: 'campsite',
		title: '营地预订',
		subtitle: '精选全国 200+ 优质营地',
		image: '',
		link: '/pages/business/campsite/list',
		sort: 0
	},
	{
		id: 'community-card-tour',
		key: 'tour',
		title: '房车旅游',
		subtitle: '跟团自驾 · 深度体验',
		image: '',
		link: '/pages/business/tour/list',
		sort: 1
	}
]

const businessCards = ref<FeatureCardItem[]>(fallbackBusinessCards)

const posts = ref<Array<{ id: string; cover: string; title: string; userName: string; userAvatar: string; likeCount: number; statusLabel: string }>>([])

let viewer = readCommunityViewerKey()
let postRevision = 0
let cardsRevision = 0
let unloaded = false

function syncViewer() {
	const next = readCommunityViewerKey()
	if (next === viewer) return
	viewer = next
	postRevision++
	cardsRevision++
	posts.value = []
	businessCards.value = fallbackBusinessCards
}

function statusLabel(status: string) {
	const labels: Record<string, string> = { PENDING: '审核中', REJECTED: '未通过', HIDDEN: '已下架' }
	return status === 'PUBLISHED' ? '' : labels[status] || '未公开'
}

const loadBusinessCards = async () => {
	const revision = ++cardsRevision
	const actor = viewer
	const current = () => !unloaded && revision === cardsRevision && actor === readCommunityViewerKey()
	try {
		const cards = await getCommunityFeatureCards()
		if (!current()) return
		businessCards.value = Array.isArray(cards) && cards.length > 0 ? cards : fallbackBusinessCards
	} catch (error) {
		if (!current()) return
		logger.warn('加载社区业务入口卡片失败，使用本地兜底', error)
		businessCards.value = fallbackBusinessCards
	}
}

function resolvePostCover(images?: string[]) {
	const image = images?.find((item) => typeof item === 'string' && item.trim())
	if (!image || image.includes('example.com/')) {
		return '/static/images/post1.jpg'
	}
	return image
}

function useCoverFallback(post: { cover: string }) {
	post.cover = '/static/images/post1.jpg'
}

function resolveAvatar(avatar?: string) {
	if (!avatar || avatar.includes('example.com/')) {
		return '/static/default-avatar.png'
	}
	return avatar
}

// 瀑布流分栏
const leftPosts = computed(() => {
	if (!posts.value || !Array.isArray(posts.value)) return []
	return posts.value.filter((_, index) => index % 2 === 0)
})

const rightPosts = computed(() => {
	if (!posts.value || !Array.isArray(posts.value)) return []
	return posts.value.filter((_, index) => index % 2 === 1)
})

onLoad(() => {
})

// 切换分类
const switchCategory = (categoryId: string) => {
	currentCategory.value = categoryId
	posts.value = []
	logger.debug('切换分类', { categoryId })
	loadPosts()
}

// 加载帖子数据
const loadPosts = async () => {
	syncViewer()
	const revision = ++postRevision
	const actor = viewer
	const current = () => !unloaded && revision === postRevision && actor === readCommunityViewerKey()
	const viewerId = actor ? (JSON.parse(actor) as [string, string])[1] : ''
	logger.debug('加载帖子数据', { category: currentCategory.value })
	try {
		const typeMap: Record<string, PostType | undefined> = {
			all: undefined,
			travel: PostType.EXPERIENCE,
			guide: PostType.GUIDE,
			equipment: PostType.GUIDE,
			camping: PostType.EXPERIENCE,
			food: PostType.EXPERIENCE
		}
		const response = await getPosts({
			type: typeMap[currentCategory.value],
			page: 1,
			pageSize: 20
		})
		if (!current()) return
		const list = Array.isArray(response?.list) ? response.list : []
		posts.value = list.filter((item) => item.status === 'PUBLISHED' || (viewerId !== '' && item.userId === viewerId)).map((item) => ({
			id: String(item.id),
			cover: resolvePostCover(item.images),
			title: item.title,
			userName: item.userName || '匿名用户',
			userAvatar: resolveAvatar(item.userAvatar),
			likeCount: item.likeCount || 0,
			statusLabel: statusLabel(item.status)
		}))
	} catch (error) {
		if (!current()) return
		logger.error('加载社区帖子失败', error)
		posts.value = []
	}
}

// 跳转到帖子详情
const goToDetail = (postId: string) => {
	if (viewer !== readCommunityViewerKey() || !posts.value.some((post) => post.id === postId)) return
	uni.navigateTo({
		url: `/pages/community-sub/detail?id=${postId}`
	})
}

// 跳转到发布页面
const goToPublish = () => {
	uni.navigateTo({
		url: '/pages/community-sub/publish'
	})
}

// 页面跳转
const navigateTo = (url?: string) => {
	if (!url) {
		return
	}
	uni.navigateTo({ url })
}

function refresh() {
	syncViewer()
	void loadBusinessCards()
	void loadPosts()
}

uni.$on(AUTH_SESSION_CLEARED_EVENT, refresh)
onShow(refresh)
onUnload(() => {
	unloaded = true
	uni.$off(AUTH_SESSION_CLEARED_EVENT, refresh)
	posts.value = []
	businessCards.value = fallbackBusinessCards
})
</script>

<style scoped lang="scss">
.community-page {
	min-height: 100vh;
	background-color: $uni-bg-color;
	padding-bottom: 120rpx;
}

/* 自定义标题栏 */
.custom-header {
	position: relative;
	z-index: 10;
	padding: var(--navigation-top) var(--navigation-right) 0 var(--navigation-left);
	min-height: calc(var(--navigation-top) + var(--navigation-row));
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
}

.page-title {
	font-size: 36rpx;
	font-weight: bold;
	color: $uni-text-color;
}

/* 业务卡片 */
.business-grid {
	position: relative;
	z-index: 1;
	padding: $uni-spacing-md $uni-spacing-lg $uni-spacing-lg;
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 20rpx;
}

.biz-card {
	position: relative;
	height: 220rpx;
	border-radius: 24rpx;
	overflow: hidden;
	background-color: $uni-bg-color-card;
	border: 1rpx solid $uni-border-color;
	box-shadow: $uni-shadow-card;
	transition: transform 0.2s ease;

	&:active { transform: scale(0.98); }
}

.card-bg-image {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
}

.card-overlay {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
	background: linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.6) 100%);
}

.biz-content {
	position: absolute;
	left: 0;
	bottom: 0;
	width: 100%;
	padding: 24rpx;
	z-index: 2;
	box-sizing: border-box;
}

.biz-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 8rpx;
}

.biz-title {
	font-size: 32rpx;
	font-weight: bold;
	color: $uni-color-secondary;
}

.biz-desc {
	font-size: 22rpx;
	color: $uni-text-color-secondary;
	display: block;
}

.has-image .biz-title,
.has-image .biz-desc {
	color: $uni-text-color-inverse;
}

/* 分类 */
.sticky-tabs {
	position: sticky;
	top: 0;
	z-index: 99;
	background-color: $uni-bg-color;
	padding: $uni-spacing-md 0;
}

.tabs-wrapper {
	display: flex;
	padding: 0 $uni-spacing-lg;
	gap: 20rpx;
}

.tab-pill {
	padding: 10rpx $uni-spacing-lg;
	border-radius: 32rpx;
	background-color: #FFFFFF;
	color: $uni-text-color-secondary;
	font-size: 28rpx;
	white-space: nowrap;
	border: 1rpx solid $uni-border-color;
	transition: all 0.2s ease;

	&.active {
		background-color: $dd-teal-50;
		border-color: $uni-color-secondary;
		color: $uni-color-secondary;
		font-weight: bold;
	}
}

/* 瀑布流 */
.waterfall-container {
	display: flex;
	align-items: flex-start;
	padding: 0 $uni-spacing-md;
	gap: 20rpx;
}

.column {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.post-card {
	background-color: #FFFFFF;
	border-radius: $uni-radius-md;
	overflow: hidden;
	box-shadow: $uni-shadow-card;
	transition: opacity 0.2s ease;

	&:active { opacity: 0.9; }
}

.post-img {
	width: 100%;
	display: block;
	background-color: #EEE;
}

.post-body {
	padding: $uni-spacing-md;
}

.post-title {
	font-size: 28rpx;
	font-weight: 600;
	color: $uni-text-color;
	line-height: 1.4;
	margin-bottom: $uni-spacing-md;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}

.post-footer {
	display: flex;
	justify-content: space-between;
	align-items: center;
}

.user-box {
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
}

.avatar {
	width: 32rpx;
	height: 32rpx;
	border-radius: 50%;
	background-color: #EEE;
}

.username {
	font-size: 22rpx;
	color: $uni-text-color-secondary;
	max-width: 120rpx;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.like-box {
	display: flex;
	align-items: center;
	gap: 4rpx;

	.count {
		font-size: 22rpx;
		color: $uni-text-color-secondary;
	}
}

/* FAB */
.fab-btn {
	position: fixed;
	right: $uni-spacing-lg;
	bottom: 160rpx;
	background: $uni-color-primary;
	color: var(--dd-action-primary-text);
	padding: 0 $uni-spacing-lg;
	height: 88rpx;
	border-radius: 44rpx;
	display: flex;
	align-items: center;
	gap: $uni-spacing-xs;
	box-shadow: $uni-shadow-card;
	z-index: 100;
	transition: transform 0.2s ease;

	&:active { transform: scale(0.95); }

	.fab-text {
		font-size: 30rpx;
		font-weight: bold;
	}
}
.fab-btn:not([disabled]):hover,
.fab-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
