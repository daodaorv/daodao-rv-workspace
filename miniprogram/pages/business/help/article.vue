<template>
	<view v-if="agreementType" class="article-page">
		<view class="agreement-card">
			<text class="article-title">{{ agreementType === 'user_agreement' ? '服务协议' : '隐私政策' }}</text>
			<text class="agreement-message">{{ pdfMessage }}</text>
			<button class="primary-action" @click="openAgreementPdf">打开PDF协议</button>
			<text class="agreement-message">{{ privacyHelp }}</text>
		</view>
	</view>
	<view v-else class="article-page">
		<!-- 文章头部 -->
		<view class="article-header">
			<view class="category-tag">
				<text>{{ article.categoryName }}</text>
			</view>
			<text class="article-title">{{ article.title }}</text>
			<view class="article-meta">
				<view class="meta-item">
					<u-icon name="eye" size="14" color="#999999" />
					<text class="meta-text">{{ article.views }}次浏览</text>
				</view>
				<view class="meta-item">
					<u-icon name="thumb-up" size="14" color="#999999" />
					<text class="meta-text">{{ article.helpful }}人觉得有用</text>
				</view>
			</view>
		</view>

		<!-- 文章内容 -->
		<view class="article-content">
			<rich-text :nodes="formattedContent"></rich-text>
		</view>

		<!-- 反馈区域 -->
		<view class="feedback-section">
			<view class="feedback-title">
				<text>这篇文章对您有帮助吗？</text>
			</view>
			<view class="feedback-buttons">
				<button
					class="feedback-btn"
					:class="isHelpful === true ? 'active' : ''"
					@click="markHelpful(true)"
				>
					<u-icon name="thumb-up" size="20" :color="isHelpful === true ? '#055E6B' : '#5C5C5C'" />
					<text>有帮助</text>
				</button>
				<button
					class="feedback-btn"
					:class="isHelpful === false ? 'active' : ''"
					@click="markHelpful(false)"
				>
					<u-icon name="thumb-down" size="20" :color="isHelpful === false ? '#055E6B' : '#5C5C5C'" />
					<text>没帮助</text>
				</button>
			</view>
		</view>

		<!-- 相关文章 -->
		<view v-if="relatedArticles.length > 0" class="related-section">
			<view class="section-title">
				<text>相关文章</text>
			</view>
			<view class="related-list">
				<view
					v-for="item in relatedArticles"
					:key="item.id"
					class="related-item"
					@click="viewArticle(item.id)"
				>
					<text class="related-title">{{ item.title }}</text>
					<u-icon name="arrow-right" size="16" color="#CCCCCC" />
				</view>
			</view>
		</view>

		<!-- 联系客服 -->
		<view class="contact-section">
			<view class="contact-card">
				<view class="contact-content">
					<text class="contact-title">还有疑问？</text>
					<text class="contact-desc">联系客服获取更多帮助</text>
				</view>
				<button class="primary-action" @click="contactService">
					联系客服
				</button>
			</view>
		</view>
	</view>
</template>

<script setup lang="ts">
import { callService } from '@/api/reception'
import { API_BASE_URL } from '@/config/api'
import { privacyHelp } from '../../../../shared/ui/consent-panel'
import { logger } from '@/utils/logger';
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getHelpArticleDetail, getHelpArticles, markArticleHelpful, type HelpArticle } from '@/api/help'
import { renderRichContent } from '@/utils/rich-content'

// 文章ID
const articleId = ref('')
const agreementType=computed(()=>articleId.value==='help_user_agreement'?'user_agreement':articleId.value==='help_privacy_policy'?'privacy_policy':'')
const pdfMessage=ref('协议以平台已发布的PDF文件为准。')
async function openAgreementPdf(){
 if(!agreementType.value)return
 uni.downloadFile({url:API_BASE_URL+'/v1/agreements/'+agreementType.value+'/pdf',success(result){
 if(result.statusCode!==200){pdfMessage.value='协议PDF尚未发布或暂时无法读取，请联系平台。';return}
 uni.openDocument({filePath:result.tempFilePath,fileType:'pdf',showMenu:true,fail(){pdfMessage.value='PDF打开失败，请重试。'}})
 },fail(){pdfMessage.value='协议下载失败，请检查网络后重试。'}})
}


// 文章详情
const article = ref<HelpArticle>({
	id: '',
	categoryId: '',
	categoryName: '',
	title: '',
	summary: '',
	richContent: null,
	views: 0,
	helpful: 0,
	isHot: false,
	createdAt: ''
})

// 是否有帮助
const isHelpful = ref<boolean | null>(null)

// 相关文章
const relatedArticles = ref<HelpArticle[]>([])

// 结构化富文本直接渲染
const formattedContent = computed(() => renderRichContent(article.value.richContent))

// 标记有帮助
const markHelpful = async (helpful: boolean) => {
	isHelpful.value = helpful

	try {
		if (helpful && articleId.value) {
			const result: any = await markArticleHelpful(articleId.value)
			const payload = result?.data || result
			if (payload && typeof payload.helpful === 'number') {
				article.value.helpful = payload.helpful
			}
		}
		uni.showToast({
			title: helpful ? '感谢您的反馈' : '我们会继续改进',
			icon: 'success'
		})
	} catch (error) {
		logger.error('提交文章反馈失败:', error)
		uni.showToast({
			title: '提交反馈失败',
			icon: 'none'
		})
	}
}

// 查看文章
const viewArticle = (id: string) => {
	// 重新加载文章
	articleId.value = id
	loadArticle()

	// 滚动到顶部
	uni.pageScrollTo({
		scrollTop: 0,
		duration: 300
	})
}

// 联系客服
const contactService = callService

// 加载文章详情
const loadArticle = async () => {
 if(agreementType.value){await openAgreementPdf();return}
	try {
		uni.showLoading({ title: '加载中...' })

		// 使用Mock数据
		const detail = await getHelpArticleDetail(articleId.value)
		article.value = detail

		// 加载相关文章
		loadRelatedArticles(detail.categoryId)

		uni.hideLoading()
	} catch (error) {
		logger.error('加载文章失败:', error)
		uni.hideLoading()
		uni.showToast({
			title: '加载失败',
			icon: 'none'
		})
	}
}

// 加载相关文章
const loadRelatedArticles = async (categoryId: string) => {
	try {
		const result = await getHelpArticles({ categoryId, page: 1, pageSize: 3 })
		// 排除当前文章
		const relatedList = Array.isArray(result?.list) ? result.list : []
		relatedArticles.value = relatedList.filter(a => a.id !== articleId.value)
	} catch (error) {
		logger.error('加载相关文章失败:', error)
	}
}

onLoad((options = {}) => {
	// 获取页面参数
	articleId.value = options.id || ''
	if (articleId.value) {
		loadArticle()
	} else {
		uni.showToast({
			title: '文章ID不能为空',
			icon: 'none'
		})
	}
})
</script>

<style lang="scss" scoped>
.article-page {
	min-height: 100vh;
	box-sizing: border-box;
	background: $uni-bg-color;
	padding: $uni-spacing-md $uni-spacing-lg $uni-spacing-lg;
}

// 文章头部
.article-header {
	background: $uni-bg-color-card;
	padding: $uni-spacing-md;
	margin-bottom: $uni-spacing-md;

	.category-tag {
		display: inline-block;
		padding: 4rpx $uni-spacing-xl;
		background: $dd-teal-100;
		color: $uni-color-secondary;
		font-size: $uni-font-size-xs;
		border-radius: $uni-radius-sm;
		margin-bottom: $uni-spacing-md;
	}

	.article-title {
		display: block;
		font-size: 36rpx;
		font-weight: bold;
		color: $uni-text-color;
		line-height: 1.5;
		margin-bottom: $uni-spacing-md;
	}

	.article-meta {
		display: flex;
		gap: $uni-spacing-xl;

		.meta-item {
			display: flex;
			align-items: center;
			gap: $uni-spacing-md;

			.meta-text {
				font-size: $uni-font-size-sm;
				color: $uni-text-color-placeholder;
			}
		}
	}
}

// 文章内容
.article-content {
	background: $uni-bg-color-card;
	padding: $uni-spacing-md;
	margin-bottom: $uni-spacing-md;
	line-height: 1.8;

	:deep(.article-rich-heading-1) {
		font-size: 36rpx;
		font-weight: bold;
		color: $uni-text-color;
		margin: $uni-spacing-xl 0 $uni-spacing-xl;
	}

	:deep(.article-rich-heading-2) {
		font-size: $uni-font-size-lg;
		font-weight: bold;
		color: $uni-text-color;
		margin: $uni-spacing-xl 0 $uni-spacing-xl;
	}

	:deep(.article-rich-heading-3) {
		font-size: $uni-font-size-base;
		font-weight: bold;
		color: $uni-text-color;
		margin: $uni-spacing-xl 0 $uni-spacing-lg;
	}

	:deep(.article-rich-paragraph) {
		font-size: $uni-font-size-base;
		color: $uni-text-color-secondary;
		line-height: 1.8;
		margin: $uni-spacing-xl 0;
	}

	:deep(.article-rich-list-item) {
		font-size: $uni-font-size-base;
		color: $uni-text-color-secondary;
		line-height: 1.8;
		margin: $uni-spacing-md 0;
	}

	:deep(.article-rich-strong) {
		font-weight: bold;
		color: $uni-text-color;
	}
}

// 反馈区域
.feedback-section {
	background: $uni-bg-color-card;
	padding: $uni-spacing-md;
	margin-bottom: $uni-spacing-md;

	.feedback-title {
		text-align: center;
		margin-bottom: $uni-spacing-md;

		text {
			font-size: $uni-font-size-base;
			color: $uni-text-color;
		}
	}

	.feedback-buttons {
		display: flex;
		justify-content: center;
		gap: $uni-spacing-xl;

		.feedback-btn {
			display: flex;
			align-items: center;
			gap: $uni-spacing-lg;
			margin: 0;
			padding: $uni-spacing-xs $uni-spacing-sm;
			background: $uni-bg-color-grey;
			border: 2rpx solid $uni-border-color;
			&::after { border: 0; }
			border-radius: $uni-radius-btn;
			font-size: $uni-font-size-sm;
			color: $uni-text-color-secondary;
			transition: all 0.3s;

			&:active {
				opacity: 0.8;
			}

			&.active {
				background: $dd-teal-50;
				border-color: $uni-color-secondary;
				color: $uni-color-secondary;
			}
		}
	}
}

// 相关文章
.related-section {
	background: $uni-bg-color-card;
	padding: $uni-spacing-md;
	margin-bottom: $uni-spacing-md;

	.section-title {
		margin-bottom: $uni-spacing-md;

		text {
			font-size: $uni-font-size-lg;
			font-weight: bold;
			color: $uni-text-color;
		}
	}

	.related-list {
		.related-item {
			display: flex;
			justify-content: space-between;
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

			.related-title {
				flex: 1;
				font-size: $uni-font-size-base;
				color: $uni-text-color;
			}
		}
	}
}

// 联系客服
.contact-section {
	.contact-card {
		display: flex;
		flex-direction: column;
		gap: $uni-spacing-md;
		padding: $uni-spacing-md;
		background: $dd-teal-50;
		border-radius: $uni-radius-lg;

		.contact-content {
			flex: 1;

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
	}
}

.article-header,
.article-content,
.feedback-section,
.related-section,
.agreement-card {
	border: 1rpx solid $uni-border-color;
	border-radius: $uni-radius-lg;
}

.agreement-card {
	display: grid;
	gap: $uni-spacing-md;
	padding: $uni-spacing-lg;
	background: $uni-bg-color-card;

	.article-title {
		font-size: $uni-font-size-lg;
		font-weight: 600;
		color: $uni-text-color;
	}

	.agreement-message {
		font-size: $uni-font-size-base;
		color: $uni-text-color-secondary;
	}
}

.primary-action {
	margin: 0;
	padding: 0 $uni-spacing-md;
	line-height: 88rpx;
	background: $uni-color-primary;
	color: var(--dd-action-primary-text);
	border-radius: $uni-radius-btn;
	font-size: $uni-font-size-md;

	&::after { border: 0; }

	&:active { background: $dd-orange-700; }
}
.primary-action:not([disabled]):hover,
.primary-action:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
