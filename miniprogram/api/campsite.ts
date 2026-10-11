/**
 * 营地预订相关API
 */

import {
  normalizeCampsiteDetail,
  normalizeCampsiteListItem,
  normalizeCampsiteListResponse,
  normalizeCampsiteReviewsResponse
} from '@/utils/campsite';
import { request, type ResponseData } from '@/utils/request';

/**
 * 营地列表查询参数
 */
export interface CampsiteListParams extends Record<string, unknown> {
  page?: number;
  pageSize?: number;
  distance?: string; // 距离筛选: '0-5', '5-10', '10-20', '20-'
  price?: string; // 价格筛选: '0-200', '200-300', '300-400', '400-'
  type?: string; // 类型筛选: 'lake', 'mountain', 'sea', 'forest'
  keyword?: string; // 搜索关键词
  latitude?: number; // 用户纬度
  longitude?: number; // 用户经度
}

/**
 * 营地列表响应
 */
export interface CampsiteListResponse {
  list: Campsite[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/**
 * 营地基本信息
 */
export interface Campsite {
  id: string;
  name: string;
  image: string;
  images?: string[];
  tags: string[];
  rating: number;
  reviewCount: number;
  distance: number;
  price: number;
  availableSites: number;
  isHot: boolean;
  address: string;
}

/**
 * 营地详情
 */
export interface CampsiteDetail {
  id: string;
  name: string;
  images: string[];
  rating: number;
  reviewCount: number;
  address: string;
  distance: number;
  minPrice: number;
  isHot: boolean;
  announcement: string; // 营地公告（从后端获取）
  features: string[];
  facilities: Facility[];
  siteTypes: SiteType[];
  description: string;
  richContent?: unknown;
  richContent?: unknown;
  checkInNotices: string[]; // 入住须知列表（从后端获取）
  cancellationPolicy: CancellationPolicy[]; // 取消政策列表（从后端获取）
  reviews: Review[];
}

/**
 * 设施信息
 */
export interface Facility {
  name: string;
  icon: string;
}

/**
 * 营位类型
 */
export interface SiteType {
  id: string;
  name: string;
  description: string;
  richContent?: unknown;
  area: number;
  capacity: number;
  price: number;
  available: number;
}

/**
 * 取消政策
 */
export interface CancellationPolicy {
  condition: string;
  result: string;
}

/**
 * 评价信息
 */
export interface Review {
  id: string;
  userName: string;
  userAvatar: string;
  rating: number;
  content: string
  richContent?: unknown;
  images?: string[];
  createdAt: string;
}

/**
 * 营地预订参数
 */
export interface CampsiteBookingParams extends Record<string, unknown> {
  campsiteId: string;
  siteTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number;
  contactName: string;
  contactPhone: string;
  remark?: string;
  couponId?: string;
  channelCode?: string;
  contactId?: string;
  insurancePlanId?: string;
  insurancePlanName?: string;
  additionalServices?: Array<{
    id: string;
    name: string;
    quantity: number;
    perPerson?: boolean;
    price?: number;
  }>;
}

/**
 * 营地预订响应
 */
export interface CampsiteBookingResponse {
  orderId: string;
  orderNo: string;
  status: string;
  totalPrice: number;
  paymentDeadline: string;
}

export interface CampsiteBookingDetail {
  id: string;
  orderId: string;
  orderNo: string;
  orderType: 'campsite';
  status: string;
  statusText?: string;
  vehicleId?: string;
  vehicleName?: string;
  vehicle?: {
    id: string;
    name: string;
    model?: string;
    images?: string[];
  };
  campsite?: {
    id: string;
    name: string;
    image?: string;
    address?: string;
  };
  siteType?: {
    id: string;
    name: string;
    area?: number;
    capacity?: number;
    price?: number;
  };
  pickupStoreName?: string;
  returnStoreName?: string;
  storeName?: string;
  checkInDate?: string;
  checkOutDate?: string;
  startDate?: string;
  endDate?: string;
  nights?: number;
  guests?: number;
  contactName?: string;
  contactPhone?: string;
  remark?: string;
  createdAt: string;
  updatedAt?: string;
  paymentDeadline?: string;
  totalPrice?: number;
  actualPrice?: number;
  totalAmount?: number;
  actualAmount?: number;
  paymentSummary?: {
    paymentNo: string;
    paymentMethod: string;
    paymentStatus: string;
    amount?: number;
    paidAt?: string | null;
  } | null;
  campsiteFeeDetails?: {
    siteFee: number;
    cleaningFee: number;
    insuranceFee: number;
    servicesFee: number;
    couponDiscount: number;
    nights: number;
  };
}

export interface CampsitePaymentParams extends Record<string, unknown> {
  authCode?: string
  paymentMethod: string;
  amount: number;
}

export interface CampsitePaymentResult {
  paymentNo: string;
  orderNo: string;
  status: 'pending' | 'success' | 'failed' | 'cancelled';
  paymentMethod: string;
  amount: number;
  paidAt?: string | null;
  paymentParams?: Record<string, unknown> | null;
}

export interface CampsiteCancelResult {
  success: boolean;
  orderNo: string;
  status: string;
}

/**
 * 价格计算参数
 */
export interface PriceCalculateParams extends Record<string, unknown> {
  campsiteId: string;
  siteTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number;
}

/**
 * 价格计算响应
 */
export interface PriceCalculateResponse {
  siteFee: number;
  cleaningFee: number;
  serviceFee: number;
  totalPrice: number;
  nights: number;
}

/**
 * 营位可用性检查参数
 */
export interface AvailabilityCheckParams extends Record<string, unknown> {
  campsiteId: string;
  siteTypeId: string;
  checkInDate: string;
  checkOutDate: string;
}

/**
 * 营位可用性响应
 */
export interface AvailabilityCheckResponse {
  available: boolean;
  remainingCount: number;
  message?: string;
}

/**
 * 获取营地列表
 * @param params 查询参数
 */
export const getCampsiteList = (params: CampsiteListParams): Promise<ResponseData<CampsiteListResponse>> => {
  return request({
    url: '/v1/campsites',
    method: 'GET',
    data: params
  }).then((response) => ({
    ...response,
    data: normalizeCampsiteListResponse(response.data) as CampsiteListResponse
  }));
};

/**
 * 获取营地详情
 * @param id 营地ID
 */
export const getCampsiteDetail = (id: string): Promise<ResponseData<CampsiteDetail>> => {
  return request({
    url: `/v1/campsites/${id}`,
    method: 'GET'
  }).then((response) => ({
    ...response,
    data: normalizeCampsiteDetail(response.data) as CampsiteDetail
  }));
};

/**
 * 创建营地预订订单
 * @param params 预订参数
 */
export const createCampsiteBooking = (params: CampsiteBookingParams): Promise<ResponseData<CampsiteBookingResponse>> => {
  return request({
    url: '/v1/campsites/bookings',
    method: 'POST',
    data: params
  });
};

export const getCampsiteBookingDetail = (orderNo: string): Promise<CampsiteBookingDetail> => {
  return request<CampsiteBookingDetail>({
    url: `/v1/campsites/bookings/${orderNo}`,
    method: 'GET'
  }).then((response) => response.data);
};

export const createCampsitePayment = (
  orderNo: string,
  params: CampsitePaymentParams
): Promise<CampsitePaymentResult> => {
  return request<CampsitePaymentResult>({
    url: `/v1/campsites/bookings/${orderNo}/payments`,
    method: 'POST',
    data: params
  }).then((response) => response.data);
};

export const getCampsitePaymentStatus = (paymentNo: string): Promise<CampsitePaymentResult> => {
  return request<CampsitePaymentResult>({
    url: `/v1/campsites/payments/${paymentNo}/status`,
    method: 'GET'
  }).then((response) => response.data);
};

export const cancelCampsiteBooking = (orderNo: string, reason?: string): Promise<CampsiteCancelResult> => {
  return request<CampsiteCancelResult>({
    url: `/v1/campsites/bookings/${orderNo}/cancel`,
    method: 'POST',
    data: {
      reason
    }
  }).then((response) => response.data);
};

/**
 * 计算营地预订价格
 * @param params 价格计算参数
 */
export const calculateCampsitePrice = (params: PriceCalculateParams): Promise<ResponseData<PriceCalculateResponse>> => {
  return request({
    url: '/v1/campsites/calculate-price',
    method: 'POST',
    data: params
  });
};

/**
 * 检查营位可用性
 * @param params 可用性检查参数
 */
export const checkCampsiteAvailability = (params: AvailabilityCheckParams): Promise<ResponseData<AvailabilityCheckResponse>> => {
  return request({
    url: '/v1/campsites/check-availability',
    method: 'POST',
    data: params
  });
};

/**
 * 获取营地评价列表
 * @param campsiteId 营地ID
 * @param page 页码
 * @param pageSize 每页数量
 */
export const getCampsiteReviews = (
  campsiteId: string,
  page: number = 1,
  pageSize: number = 10
): Promise<ResponseData<{ list: Review[]; total: number; hasMore: boolean }>> => {
  return request({
    url: `/v1/campsites/${campsiteId}/reviews`,
    method: 'GET',
    data: { page, pageSize }
  }).then((response) => ({
    ...response,
    data: normalizeCampsiteReviewsResponse(response.data) as { list: Review[]; total: number; hasMore: boolean }
  }));
};

/**
 * 获取附近营地
 * @param latitude 纬度
 * @param longitude 经度
 * @param radius 半径（公里）
 * @param limit 返回数量
 */
export const getNearbyCampsites = (
  latitude: number,
  longitude: number,
  radius: number = 50,
  limit: number = 10
): Promise<ResponseData<Campsite[]>> => {
  return request({
    url: '/v1/campsites/nearby',
    method: 'GET',
    data: { latitude, longitude, radius, limit }
  }).then((response) => ({
    ...response,
    data: Array.isArray(response.data) ? response.data.map((item) => normalizeCampsiteListItem(item)) as Campsite[] : []
  }));
};

/**
 * 获取热门营地
 * @param limit 返回数量
 */
export const getHotCampsites = (limit: number = 10): Promise<ResponseData<Campsite[]>> => {
  return request({
    url: '/v1/campsites/hot',
    method: 'GET',
    data: { limit }
  }).then((response) => ({
    ...response,
    data: Array.isArray(response.data) ? response.data.map((item) => normalizeCampsiteListItem(item)) as Campsite[] : []
  }));
};


