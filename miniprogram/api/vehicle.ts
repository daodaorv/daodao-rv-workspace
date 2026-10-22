/**
 * 车辆相关API接口
 */

import { NEXT_API_BASE_URL } from '@/config/api';
import { get, getAtBase, post, postAtBase } from '@/utils/request';

const vehicleGet = <T>(url: string, data?: Record<string, unknown>) =>
    NEXT_API_BASE_URL ? getAtBase<T>(NEXT_API_BASE_URL, url, data) : get<T>(url, data);

const vehiclePost = <T>(url: string, data?: Record<string, unknown>) =>
    NEXT_API_BASE_URL ? postAtBase<T>(NEXT_API_BASE_URL, url, data) : post<T>(url, data);

const vehiclePath = (path: string) => NEXT_API_BASE_URL ? `/api${path}` : path;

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

    return vehicleGet<any>(vehiclePath('/v1/vehicles'), apiParams).then((response) => response.data);
}

/**
 * 获取房车详情
 */
export function getVehicleDetail(id: string) {
    return vehicleGet<any>(vehiclePath(`/v1/vehicles/${id}`)).then((response) => response.data);
}

/**
 * 收藏房车
 */
export function favoriteVehicle(id: string) {
    return vehiclePost<any>(vehiclePath(`/v1/vehicles/${id}/favorite`), {}).then((response) => response.data);
}

/**
 * 获取收藏列表
 */
export function getFavoriteVehicles(params?: { page?: number; limit?: number }) {
    return vehicleGet<any>(vehiclePath('/v1/vehicles/favorites'), params).then((response) => response.data);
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
    return vehiclePost<any>(vehiclePath('/v1/vehicles/lock'), data).then((response) => response.data);
}

/**
 * 释放车辆库存
 */
export function unlockVehicle(lockId: string) {
    return vehiclePost<any>(vehiclePath('/v1/vehicles/unlock'), { lockId }).then((response) => response.data);
}

// 默认导出对象，方便使用 vehicleApi.xxx() 的方式调用
export const vehicleApi = {
    getVehicles,
    getVehicleDetail,
    favoriteVehicle,
    getFavoriteVehicles,
    lockVehicle,
    unlockVehicle
};

export default vehicleApi;
