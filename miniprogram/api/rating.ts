/**
 * 评价反馈API
 * 提供服务评价相关的接口服务
 */

import { API_BASE_URL } from '@/config/api'
import { uploadAssetResult, type UploadAssetResult } from '@/api/upload'
import { request } from '@/utils/request'

/**
 * 评价类型
 */
export type RatingType = 'VEHICLE' | 'CAMPSITE' | 'TOUR'

/**
 * 评价状态
 */
export type RatingStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'HIDDEN'

/**
 * 评价信息
 */
export interface Rating {
  id: string
  userId: string
  userName: string
  userAvatar: string
  orderId: string
  type: RatingType
  targetId: string
  targetName: string
  rating: number // 1-5星
  content: string
  images: string[]
  imageAssetIds?: string[]
  tags: string[]
  status: RatingStatus
  rewardPoints: number
  createdAt: string
  updatedAt?: string
  reply?: RatingReply
}

/**
 * 评价回复
 */
export interface RatingReply {
  id: string
  content: string
  createdAt: string
}

/**
 * 创建评价请求参数
 */
export interface CreateRatingParams extends Record<string, unknown> {
  orderId: string
  type: RatingType
  targetId: string
  targetName?: string
  rating: number
  content: string
  images?: string[]
  imageAssetIds?: string[]
  tags?: string[]
}

/**
 * 更新评价请求参数
 */
export interface UpdateRatingParams extends Record<string, unknown> {
  expectedUpdatedAt: string
  rating?: number
  content?: string
  images?: string[]
  imageAssetIds?: string[]
  tags?: string[]
}

/**
 * 评价列表查询参数
 */
export interface RatingListParams extends Record<string, unknown> {
  type?: RatingType
  status?: RatingStatus
  page?: number
  pageSize?: number
}

/**
 * 评价列表响应
 */
export interface RatingListResponse {
  list: Rating[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface VehicleRatingsResponse extends Omit<RatingListResponse, 'list'> {
  list: Array<Pick<Rating, 'id' | 'userName' | 'userAvatar' | 'rating' | 'content' | 'images'> & { date: string }>
  averageRating: number
}

export const getVehicleRatings = (vehicleId: string, data: Pick<RatingListParams, 'page' | 'pageSize'> = {}) => {
  return request<VehicleRatingsResponse>({
    url: `/v1/vehicles/${encodeURIComponent(vehicleId)}/ratings`,
    method: 'GET',
    data
  }).then((response) => response.data)
}

/**
 * 创建评价
 */
export const createRating = (data: CreateRatingParams) => {
  return request<Rating>({
    url: '/v1/ratings',
    method: 'POST',
    data
  }).then((response) => response.data)
}

/**
 * 获取我的评价列表
 */
export const getMyRatings = (params: RatingListParams) => {
  return request<RatingListResponse>({
    url: '/v1/ratings',
    method: 'GET',
    data: params
  }).then((response) => response.data)
}

export const getMyRating = (id: string) => {
  return request<Rating>({
    url: `/v1/ratings/${encodeURIComponent(id)}`,
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 更新评价
 */
export const updateRating = (id: string, data: UpdateRatingParams) => {
  return request<Rating>({
    url: `/v1/ratings/${encodeURIComponent(id)}`,
    method: 'PUT',
    data
  }).then((response) => response.data)
}

/**
 * 删除评价
 */
export const deleteRating = (id: string) => {
  return request<{ success: boolean; id: string }>({
    url: `/v1/ratings/${encodeURIComponent(id)}`,
    method: 'DELETE'
  }).then((response) => response.data)
}

/**
 * 上传评价图片
 */
export const uploadRatingImage = (filePath: string) => {
  return uploadAssetResult(filePath, `${API_BASE_URL}/v1/ratings/upload-image`)
}

export type RatingImageUploadResult = UploadAssetResult
