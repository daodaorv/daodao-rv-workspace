/**
 * 车辆相关API接口
 */

import { get, post, put } from '@/utils/request';

/**
 * 查询可用房车
 */
export function getVehicles(params: {
    type?: string;
    pickupCity: string;
    pickupStoreId: string;
    pickupDate: string;
    returnDate: string;
    returnCity?: string;
    returnStoreId?: string;
    page?: number;
    limit?: number;
}) {
    // 转换参数名以匹配后端API
    const apiParams: any = {
        type: params.type,
        cityId: params.pickupCity,
        storeId: params.pickupStoreId,
        startDate: params.pickupDate,
        endDate: params.returnDate,
        page: params.page,
        pageSize: params.limit
    };

    // 如果有返还城市和门店,也传递
    if (params.returnCity) {
        apiParams.returnCityId = params.returnCity;
    }
    if (params.returnStoreId) {
        apiParams.returnStoreId = params.returnStoreId;
    }

    return get<any>('/v1/vehicles', apiParams).then((response) => response.data);
}

/**
 * 获取房车详情
 */
export function getVehicleDetail(id: string, startDate?: string) {
    return get<any>(`/v1/vehicles/${id}`, startDate ? { startDate } : undefined).then((response) => response.data);
}

export function getVehiclePricingCalendar(id: string, startDate: string, endDate: string) {
    return get<{ days: Array<{ date: string; price: number | null; priceUnavailable: boolean }> }>(
        `/v1/vehicles/${id}/pricing-calendar`, { startDate, endDate }
    ).then((response) => response.data);
}

/**
 * 收藏房车
 */
export interface FavoriteState {
    vehicleId: string;
    favorited: boolean;
}

export interface FavoriteRecord {
    vehicleId: string;
    favoritedAt: string;
    vehicle: {
        name: string;
        image: string;
        type: string;
        transmission: string;
        seats: number;
        price: number | null;
        tags: string[];
    } | null;
}

export function getVehicleFavorite(id: string) {
    return get<FavoriteState>(`/v1/vehicles/${encodeURIComponent(id)}/favorite`).then(response => response.data);
}

export function setVehicleFavorite(id: string, favorited: boolean) {
    return put<FavoriteState>(`/v1/vehicles/${encodeURIComponent(id)}/favorite`, { favorited }).then(response => response.data);
}

export function getFavoriteVehicles(params: { page: number; pageSize: number }) {
    return get<{ list: FavoriteRecord[]; total: number; page: number; pageSize: number }>('/v1/vehicles/favorites', params)
        .then(response => response.data);
}

/**
 * 锁定车辆库存
 */
export function lockVehicle(data: {
    vehicleId: string;
    orderNo: string;
    startDate: string;
    endDate: string;
}) {
    return post<any>('/v1/vehicles/lock', data).then((response) => response.data);
}

/**
 * 释放车辆库存
 */
export function unlockVehicle(lockId: string) {
    return post<any>('/v1/vehicles/unlock', { lockId }).then((response) => response.data);
}

// 默认导出对象，方便使用 vehicleApi.xxx() 的方式调用
export const vehicleApi = {
    getVehicles,
    getVehicleDetail,
    getVehiclePricingCalendar,
    getVehicleFavorite,
    setVehicleFavorite,
    getFavoriteVehicles,
    lockVehicle,
    unlockVehicle
};

export default vehicleApi;
