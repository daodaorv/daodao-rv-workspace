/**
 * 帮助中心API
 * 提供帮助文章和客服相关的接口服务
 */

import { request } from '@/utils/request'

/**
 * 帮助分类
 */
export interface HelpCategory {
  id: string
  name: string
  icon: string
  articleCount: number
  order: number
}

/**
 * 帮助文章
 */
export interface HelpArticle {
  id: string
  categoryId: string
  categoryName: string
  title: string
  summary: string
  richContent: unknown
  views: number
  helpful: number
  isHot: boolean
  createdAt: string
  updatedAt?: string
}

/**
 * 帮助文章列表查询参数
 */
export interface HelpArticleListParams extends Record<string, unknown> {
  categoryId?: string
  keyword?: string
  page?: number
  pageSize?: number
}

/**
 * 帮助文章列表响应
 */
export interface HelpArticleListResponse {
  list: HelpArticle[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

/**
 * 获取帮助分类列表
 */
export const getHelpCategories = () => {
  return request<HelpCategory[]>({
    url: '/v1/help/categories',
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 获取帮助文章列表
 */
export const getHelpArticles = (params: HelpArticleListParams) => {
  return request<HelpArticleListResponse>({
    url: '/v1/help/articles',
    method: 'GET',
    data: params
  }).then((response) => response.data)
}

/**
 * 获取帮助文章详情
 */
export const getHelpArticleDetail = (id: string) => {
  return request<HelpArticle>({
    url: `/v1/help/articles/${id}`,
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 搜索帮助文章
 */
export const searchHelpArticles = (keyword: string) => {
  return request<HelpArticle[]>({
    url: '/v1/help/search',
    method: 'GET',
    data: { keyword }
  }).then((response) => response.data)
}

/**
 * 获取热门问题
 */
export const getHotArticles = () => {
  return request<HelpArticle[]>({
    url: '/v1/help/hot',
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 标记文章有帮助
 */
export const markArticleHelpful = (id: string) => {
  return request<{ id: string; helpful: number }>({
    url: `/v1/help/articles/${id}/helpful`,
    method: 'POST'
  }).then((response) => response.data)
}

// ==================== Mock 数据 ====================







