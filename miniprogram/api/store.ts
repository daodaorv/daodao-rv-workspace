/**
 * 门店相关API接口
 */

import { get } from '@/utils/request';
import { normalizeStoreCityList, normalizeStoreDetail, normalizeStoreList } from '@/utils/store';

/**
 * 获取城市列表
 */
export function getCities() {
    return get<any[]>('/v1/stores/cities').then((response) => normalizeStoreCityList(response.data));
}

/**
 * 获取门店列表
 */
export function getStores(cityId: string, options?: { supportsCrossStoreReturn?: boolean }) {
    return get<any>('/v1/stores', {
        cityId,
        ...(options?.supportsCrossStoreReturn ? { supportsCrossStoreReturn: 'true' } : {})
    }).then((response) => normalizeStoreList(response.data));
}

/**
 * 获取门店详情
 */
export function getStoreDetail(storeId: string) {
    return get<any>(`/v1/stores/${storeId}`).then((response) => normalizeStoreDetail(response.data));
}
