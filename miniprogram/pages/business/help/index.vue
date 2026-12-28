<template>
	<view class="help-page">
		<!-- 搜索框 -->
		<view class="search-section">
			<view class="search-box">
				<u-icon name="search" size="20" color="#999999" />
				<input
					v-model="searchKeyword"
					class="search-input"
					placeholder="搜索帮助内容"
					confirm-name="search"
					@confirm="handleSearch"
				/>
				<view v-if="searchKeyword" class="clear-btn" @click="clearSearch">
					<u-icon name="close" size="16" color="#999999" />
				</view>
			</view>
		</view>

		<!-- 搜索结果 -->
		<view v-if="searchKeyword && (searching || searchResults.length > 0)" class="search-result-section">
			<view class="section-header">
				<text class="section-title">搜索结果</text>
			</view>
			<view v-if="searching" class="article-list">
				<view class="article-item">
					<text class="article-summary">搜索中...</text>
				</view>
			</view>
			<view v-else class="article-list">
				<view
					v-for="article in searchResults"
					:key="article.id"
					class="article-item"
					@click="viewArticle(article.id)"
				>
					<view class="article-header">
						<text class="article-category">{{ article.categoryName }}</text>
						<view class="article-stats">
							<u-icon name="eye" size="14" color="#999999" />
							<text class="stat-text">{{ article.views }}</text>
						</view>
					</view>
					<text class="article-title">{{ article.title }}</text>
					<text class="article-summary">{{ article.summary }}</text>
				</view>
			</view>
		</view>

		<!-- 客服服务 -->
		<view class="service-section">
			<view class="section-header service-header">
				<text class="section-title">客服服务</text>
				<text class="service-hours">{{ entry?.serviceHours }}</text>
			</view>
			<view class="service-grid">
				<CustomerServiceEntry class="service-item service-contact">
					<view class="service-icon"><image class="vi-icon" src="/static/icons/customer-service.png" mode="aspectFit" /></view>
					<text>联系客服</text>
				</CustomerServiceEntry>
				<view
					v-for="item in serviceEntries"
					:key="item.id"
					class="service-item"
					@tap="handleServiceAction()"
				>
					<view class="service-icon">
						<image class="vi-icon" src="/static/icons/help.png" mode="aspectFit" />
					</view>
					<view class="service-info">
						<text class="service-title">{{ item.title }}</text>
						<text class="service-desc">{{ item.desc }}</text>
					</view>
					<u-icon name="arrow-right" size="16" color="#CCCCCC" />
				</view>
			</view>
		</view>

		<!-- 热门问题 -->
		<view class="hot-section" id="faq-hot">
			<view class="section-header">
				<text class="section-title">热门问题</text>
				<u-icon class="brand-icon" name="star-fill" size="20" color="#FF8A1F" />
			</view>
			<view class="hot-list">
				<view
					v-for="article in hotArticles"
					:key="article.id"
					class="hot-item"
					@click="viewArticle(article.id)"
				>
					<view class="hot-icon">
						<u-icon class="brand-icon" name="question-circle" size="20" color="#FF8A1F" />
					</view>
					<view class="hot-content">
						<text class="hot-title">{{ article.title }}</text>
						<text class="hot-summary">{{ article.summary }}</text>
					</view>
					<view class="hot-arrow">
						<u-icon name="arrow-right" size="16" color="#CCCCCC" />
					</view>
				</view>
			</view>
		</view>

		<!-- 帮助分类 -->
		<view class="category-section">
			<view class="section-header">
				<text class="section-title">问题分类</text>
			</view>
			<view class="category-grid">
				<view
					v-for="category in categories"
					:key="category.id"
					class="category-item"
					@click="viewCategory(category.id, category.name)"
				>
					<view class="category-icon">
						<u-icon class="brand-icon" :name="getCategoryIcon(category.icon)" size="32" color="#FF8A1F" />
					</view>
					<text class="category-name">{{ category.name }}</text>
					<text class="category-count">{{ category.articleCount }}篇</text>
				</view>
			</view>
		</view>

		<!-- 最近文章 -->
		<view class="article-section">
			<view class="section-header">
				<text class="section-title">最近更新</text>
			</view>
			<view class="article-list">
				<view
					v-for="article in recentArticles"
					:key="article.id"
					class="article-item"
					@click="viewArticle(article.id)"
				>
					<view class="article-header">
						<text class="article-category">{{ article.categoryName }}</text>
						<view class="article-stats">
							<u-icon name="eye" size="14" color="#999999" />
							<text class="stat-text">{{ article.views }}</text>
						</view>
					</view>
					<text class="article-title">{{ article.title }}</text>
					<text class="article-summary">{{ article.summary }}</text>
				</view>
			</view>
		</view>

		<!-- 联系客服 -->
		<view class="contact-section">
			<view class="contact-card">
				<view class="contact-icon">
					<image class="vi-icon" src="/static/icons/customer-service.png" mode="aspectFit" />
				</view>
				<view class="contact-content">
					<text class="contact-title">没有找到答案？</text>
					<text class="contact-desc">{{ entry?.hotline || '暂无客服电话' }} {{ entry?.serviceHours }}</text>
				</view>
				<button v-if="entry?.hotline" class="contact-btn" @click="contactService">
					立即致电
				</button>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
import CustomerServiceEntry from '@/components/CustomerServiceEntry.vue'
import { receptionEntry, callService, type ReceptionEntry } from '@/api/reception'
import { logger } from '@/utils/logger';
import { ref, onMounted } from 'vue'
import { getHelpCategories, getHelpArticles, getHotArticles, searchHelpArticles, type HelpCategory, type HelpArticle } from '@/api/help'

type ServiceAction = 'chat' | 'phone' | 'faq'

interface ServiceEntry {
	id: string
	title: string
	desc: string
	icon: string
	action: ServiceAction
}

// 搜索关键词
const searchKeyword = ref('')

// 客服服务入口
const entry = ref<ReceptionEntry>()
const serviceEntries = ref<ServiceEntry[]>([
	{
		id: 'faq',
		title: '常见问题',
		desc: '查看政策与使用指南',
		icon: 'question-circle',
		action: 'faq'
	}
])

// 热门问题
const hotArticles = ref<HelpArticle[]>([])

// 搜索结果
const searchResults = ref<HelpArticle[]>([])
const searching = ref(false)

// 帮助分类
const categories = ref<HelpCategory[]>([])

// 最近文章
const recentArticles = ref<HelpArticle[]>([])

// 获取分类图标
const getCategoryIcon = (icon: string) => {
	const iconMap: Record<string, string> = {
		car: 'car',
		home: 'home',
		map: 'map',
		rmb: 'rmb',
		level: 'level',
		'question-circle': 'question-circle'
	}
	return iconMap[icon] || icon || 'question-circle'
}

// 处理搜索
const handleSearch = async () => {
	if (!searchKeyword.value.trim()) {
		uni.showToast({
			title: '请输入搜索关键词',
			icon: 'none'
		})
		return
	}

	try {
		searching.value = true
		const result = await searchHelpArticles(searchKeyword.value.trim())
		searchResults.value = Array.isArray(result) ? result : []
		if (!searchResults.value.length) {
			uni.showToast({
				title: '未找到相关帮助内容',
				icon: 'none'
			})
		}
	} catch (error) {
		logger.error('搜索帮助内容失败', error)
		uni.showToast({
			title: '搜索失败，请稍后再试',
			icon: 'none'
		})
	} finally {
		searching.value = false
	}
}

// 清除搜索
const clearSearch = () => {
	searchKeyword.value = ''
	searchResults.value = []
}

// 查看文章
const viewArticle = (id: string) => {
	uni.navigateTo({
		url: `/pages/business/help/article?id=${id}`
	})
}

// 查看分类
const viewCategory = (categoryId: string, categoryName: string) => {
	uni.navigateTo({
		url: `/pages/business/help/category?id=${categoryId}&name=${encodeURIComponent(categoryName)}`
	})
}

const handleServiceAction = () => {
	uni.pageScrollTo({
		selector: '#faq-hot',
		duration: 250,
		fail: () => {
			uni.showToast({
				title: '请下拉查看常见问题',
				icon: 'none'
			})
		}
	})
}

// 联系客服
const contactService = () => {
	void callService()
}

// 加载热门问题
const loadHotArticles = async () => {
	try {
		const articles = await getHotArticles()
		hotArticles.value = articles
	} catch (error) {
		logger.error('加载热门问题失败:', error)
	}
}

// 加载帮助分类
const loadCategories = async () => {
	try {
		const cats = await getHelpCategories()
		categories.value = cats
	} catch (error) {
		logger.error('加载帮助分类失败:', error)
	}
}

// 加载最近文章
const loadRecentArticles = async () => {
	try {
		const result = await getHelpArticles({ page: 1, pageSize: 5 })
		recentArticles.value = Array.isArray(result?.list) ? result.list : []
	} catch (error) {
		logger.error('加载最近文章失败:', error)
	}
}

onMounted(() => {
	void receptionEntry().then(value => { entry.value = value }).catch(() => { entry.value = undefined })
	loadHotArticles()
	loadCategories()
	loadRecentArticles()
})
</script>

<style lang="scss" scoped>
.help-page {
	min-height: 100vh;
	background: $uni-bg-color;
	padding-bottom: $uni-spacing-xl;
}

/* 微信端使用随包 SVG，颜色不由 u-icon 的 color 属性控制。 */
/* #ifdef MP-WEIXIN */
.brand-icon {
	filter: brightness(0) invert(45%) sepia(1) saturate(4.68) hue-rotate(-20.9deg) brightness(1.203);
}
/* #endif */

// 搜索区域
.search-section {
	padding: $uni-spacing-md $uni-spacing-lg;
	background: $uni-bg-color;

	.search-box {
		display: flex;
		align-items: center;
		padding: $uni-spacing-sm $uni-spacing-md;
		background: $uni-bg-color-card;
		border: 1rpx solid $uni-border-color;
		border-radius: $uni-radius-btn;

		.search-input {
			flex: 1;
			margin: 0 $uni-spacing-xl;
			font-size: $uni-font-size-base;
			color: $uni-text-color;
		}

		.clear-btn {
			width: 32rpx;
			height: 32rpx;
			display: flex;
			align-items: center;
			justify-content: center;
			transition: all 0.2s ease;

			&:active {
				opacity: 0.7;
			}
		}
	}
}

// 通用区块样式
.search-result-section,
.hot-section,
.category-section,
.article-section,
.service-section,
.contact-section {
	margin: $uni-spacing-md $uni-spacing-lg;
	background: $uni-bg-color-card;
	border-radius: $uni-radius-lg;
	padding: $uni-spacing-md;
	border: 1rpx solid $uni-border-color;
}

.section-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: $uni-spacing-xl;

	.section-title {
		font-size: $uni-font-size-lg;
		font-weight: bold;
		color: $uni-text-color;
	}
}

.service-header {
	align-items: center;

	.service-hours {
		font-size: $uni-font-size-sm;
		color: $uni-text-color-placeholder;
	}
}

.service-grid {
	display: flex;
	flex-direction: column;

	.service-item {
		display: flex;
		align-items: center;
		padding: $uni-spacing-xl 0;
		border-bottom: 1rpx solid $uni-bg-color-grey;
		transition: all 0.2s ease;

		&:last-child {
			border-bottom: none;
		}

		&:active {
			opacity: 0.7;
		}

		.service-icon {
			width: 72rpx;
			height: 72rpx;
			border-radius: $uni-radius-lg;
			background: rgba($uni-color-primary, 0.08);
			display: flex;
			align-items: center;
			justify-content: center;
			margin-right: $uni-spacing-xl;
		}

		.service-info {
			flex: 1;
			display: flex;
			flex-direction: column;
			gap: $uni-spacing-md;

			.service-title {
				font-size: 30rpx;
				color: $uni-text-color;
				font-weight: 500;
			}

			.service-desc {
				font-size: $uni-font-size-sm;
				color: $uni-text-color-placeholder;
			}
		}
	}
	.service-contact {
		width: 100%;
		margin: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
		text-align: left;
		line-height: normal;
		&::after { border: 0; }
	}
}

// 热门问题
.hot-list {
	.hot-item {
		display: flex;
		align-items: center;
		padding: $uni-spacing-xl 0;
		border-bottom: 1rpx solid $uni-border-color-light;
		transition: all 0.2s ease;

		&:last-child {
			border-bottom: none;
		}

		&:active {
			opacity: 0.7;
		}

		.hot-icon {
			width: 56rpx;
			height: 56rpx;
			background: rgba($uni-color-primary, 0.08);
			border-radius: $uni-radius-circle;
			display: flex;
			align-items: center;
			justify-content: center;
			margin-right: $uni-spacing-xl;
		}

		.hot-content {
			flex: 1;
			min-width: 0;

			.hot-title {
				display: block;
				font-size: $uni-font-size-base;
				font-weight: 500;
				color: $uni-text-color;
				margin-bottom: $uni-spacing-md;
			}

			.hot-summary {
				display: block;
				font-size: $uni-font-size-sm;
				color: $uni-text-color-placeholder;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}
		}

		.hot-arrow {
			margin-left: $uni-spacing-xl;
		}
	}
}

// 帮助分类
.category-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: $uni-spacing-sm;

	.category-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: $uni-spacing-md $uni-spacing-sm;
		background: $uni-bg-color-grey;
		border-radius: $uni-radius-lg;
		transition: all 0.3s;

		&:active {
			background: $uni-border-color-light;
			transform: scale(0.98);
		}

		.category-icon {
			width: 80rpx;
			height: 80rpx;
			background: rgba($uni-color-primary, 0.08);
			border-radius: $uni-radius-circle;
			display: flex;
			align-items: center;
			justify-content: center;
			margin-bottom: $uni-spacing-xl;
		}

		.category-name {
			font-size: $uni-font-size-sm;
			font-weight: 500;
			color: $uni-text-color;
			margin-bottom: $uni-spacing-md;
		}

		.category-count {
			font-size: $uni-font-size-xs;
			color: $uni-text-color-placeholder;
		}
	}
}

// 最近文章
.article-list {
	.article-item {
		padding: $uni-spacing-xl 0;
		border-bottom: 1rpx solid $uni-border-color-light;
		transition: all 0.2s ease;

		&:last-child {
			border-bottom: none;
		}

		&:active {
			opacity: 0.7;
		}

		.article-header {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: $uni-spacing-lg;

			.article-category {
				padding: 4rpx $uni-spacing-xl;
				background: $dd-teal-100;
				color: $uni-color-secondary;
				font-size: $uni-font-size-xs;
				border-radius: $uni-radius-sm;
			}

			.article-stats {
				display: flex;
				align-items: center;
				gap: $uni-spacing-md;

				.stat-text {
					font-size: $uni-font-size-xs;
					color: $uni-text-color-placeholder;
				}
			}
		}

		.article-title {
			display: block;
			font-size: $uni-font-size-base;
			font-weight: 500;
			color: $uni-text-color;
			margin-bottom: $uni-spacing-md;
		}

		.article-summary {
			display: block;
			font-size: $uni-font-size-sm;
			color: $uni-text-color-placeholder;
			line-height: 1.5;
			overflow: hidden;
			text-overflow: ellipsis;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}
	}
}

// 联系客服
.contact-card {
	display: flex;
	align-items: center;
	padding: $uni-spacing-md;
	background: $dd-teal-50;
	border-radius: $uni-radius-lg;

	.contact-icon {
		width: 80rpx;
		height: 80rpx;
		background: $uni-bg-color-card;
		border-radius: $uni-radius-circle;
		display: flex;
		align-items: center;
		justify-content: center;
		margin-right: $uni-spacing-sm;
		flex-shrink: 0;
	}

	.contact-content {
		flex: 1;
		min-width: 0;

		.contact-title {
			display: block;
			font-size: $uni-font-size-base;
			font-weight: 500;
			color: $uni-text-color;
			margin-bottom: $uni-spacing-md;
		}

		.contact-desc {
			display: block;
			font-size: $uni-font-size-sm;
			color: $uni-text-color-placeholder;
		}
	}

	.contact-btn {
		flex-shrink: 0;
		margin: 0 0 0 $uni-spacing-sm;
		padding: 0 $uni-spacing-sm;
		line-height: 88rpx;
		background: $uni-color-primary;
		color: var(--dd-action-primary-text);
		border-radius: $uni-radius-btn;
		font-size: $uni-font-size-md;
		border: none;
		&::after { border: 0; }
		transition: all 0.2s ease;

		&:active {
			transform: scale(0.98);
			opacity: 0.9;
		}
	}
	.contact-btn:not([disabled]):hover,
	.contact-btn:not([disabled]):active {
	  color: var(--dd-action-primary-interactive-text);
	  background: var(--dd-orange-700);
	}
}

.vi-icon { width: 44rpx; height: 44rpx; flex-shrink: 0; }
</style>
