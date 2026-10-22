/**
 * 门店相关API接口
 */

import { NEXT_API_BASE_URL } from '@/config/api';
import { get, getAtBase } from '@/utils/request';
import { normalizeStoreCityList, normalizeStoreDetail, normalizeStoreList } from '@/utils/store';

const storeGet = <T>(url: string, data?: Record<string, unknown>) =>
    NEXT_API_BASE_URL ? getAtBase<T>(NEXT_API_BASE_URL, `/api${url}`, data) : get<T>(url, data);

/**
 * 获取城市列表
 */
export function getCities() {
    return storeGet<any[]>('/v1/stores/cities').then((response) => normalizeStoreCityList(response.data));
}

/**
 * 获取门店列表
 */
export function getStores(cityId: string, options?: { supportsCrossStoreReturn?: boolean }) {
    return storeGet<any>('/v1/stores', {
        cityId,
        ...(options?.supportsCrossStoreReturn ? { supportsCrossStoreReturn: 'true' } : {})
    }).then((response) => normalizeStoreList(response.data));
}

/**
 * 获取门店详情
 */
export function getStoreDetail(storeId: string) {
    return storeGet<any>(`/v1/stores/${storeId}`).then((response) => normalizeStoreDetail(response.data));
}
