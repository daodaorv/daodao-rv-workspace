/**
 * 营地预订相关API
 */

import {
  normalizeCampsiteDetail,
  normalizeCampsiteListResponse
} from '@/utils/campsite';
import { request, type ResponseData } from '@/utils/request';
import { nextApiRequest } from '@/utils/next-api-routing';
import { NEXT_API_BASE_URL } from '@/config/api';
import {
  buildNextCampsiteBookingPayload,
  canUseNextCampsiteBooking,
  normalizeNextCampsiteBooking
} from '@/utils/campsite-next-adapter';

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
  amountSnapshot?: number;
  idempotencyKey?: string;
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
 * 获取营地列表
 * @param params 查询参数
 */
export const getCampsiteList = (params: CampsiteListParams): Promise<ResponseData<CampsiteListResponse>> => {
  return nextApiRequest({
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
  return nextApiRequest({
    url: `/v1/campsites/${id}`,
    method: 'GET'
  }).then((response) => ({
    ...response,
    data: normalizeCampsiteDetail(response.data) as CampsiteDetail
  }));
};

export const calculateCampsitePrice = (params: CampsiteBookingParams): Promise<ResponseData<Record<string, unknown>>> => {
  const eligible = Boolean(NEXT_API_BASE_URL && params.checkInDate && params.checkOutDate &&
    (!params.insurancePlanId || /^\d+$/.test(params.insurancePlanId)) &&
    (params.additionalServices || []).every((item) => /^\d+$/.test(item.id) && item.quantity > 0));
  const call = eligible ? nextApiRequest : request;
  return call<Record<string, unknown>>({
    url: '/v1/campsites/calculate-price', method: 'POST', data: eligible ? {
      campsiteId: params.campsiteId, checkInDate: params.checkInDate, checkOutDate: params.checkOutDate,
      guests: params.guests, insurancePlanId: params.insurancePlanId, additionalServices: params.additionalServices
    } : params
  });
};

/**
 * 创建营地预订订单
 * @param params 预订参数
 */
export const createCampsiteBooking = (params: CampsiteBookingParams): Promise<ResponseData<CampsiteBookingResponse>> => {
  const useNext = Boolean(NEXT_API_BASE_URL && canUseNextCampsiteBooking(params));
  const call = useNext ? nextApiRequest : request;
  return call<CampsiteBookingResponse>({
    url: '/v1/campsites/bookings',
    method: 'POST',
    data: useNext ? buildNextCampsiteBookingPayload(params) : params
  }).then((response) => ({
    ...response,
    data: useNext
      ? normalizeNextCampsiteBooking(response.data as unknown as Record<string, unknown>) as unknown as CampsiteBookingResponse
      : response.data
  }));
};

export const getCampsiteBookingDetail = (orderNo: string): Promise<CampsiteBookingDetail> => {
  const call = NEXT_API_BASE_URL ? nextApiRequest : request;
  return call<CampsiteBookingDetail>({
    url: `/v1/campsites/bookings/${orderNo}`,
    method: 'GET'
  }).then((response) => NEXT_API_BASE_URL
    ? normalizeNextCampsiteBooking(response.data as unknown as Record<string, unknown>) as unknown as CampsiteBookingDetail
    : response.data);
};

export const createCampsitePayment = (
  orderNo: string,
  params: CampsitePaymentParams
): Promise<CampsitePaymentResult> => {
  const call = NEXT_API_BASE_URL ? nextApiRequest : request;
  return call<CampsitePaymentResult>({
    url: `/v1/campsites/bookings/${orderNo}/payments`,
    method: 'POST',
    data: params
  }).then((response) => response.data);
};

export const getCampsitePaymentStatus = (paymentNo: string): Promise<CampsitePaymentResult> => {
  const call = NEXT_API_BASE_URL ? nextApiRequest : request;
  return call<CampsitePaymentResult>({
    url: `/v1/campsites/payments/${paymentNo}/status`,
    method: 'GET'
  }).then((response) => response.data);
};

export const cancelCampsiteBooking = (orderNo: string, reason?: string): Promise<CampsiteCancelResult> => {
  const call = NEXT_API_BASE_URL ? nextApiRequest : request;
  return call<CampsiteCancelResult>({
    url: `/v1/campsites/bookings/${orderNo}/cancel`,
    method: 'POST',
    data: {
      reason
    }
  }).then((response) => response.data);
};
