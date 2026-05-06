/**
 * 门店相关API接口
 */

import { get } from '@/utils/request';

/**
 * 获取城市列表
 */
export function getCities() {
    return get<any[]>('/v1/stores/cities').then((response) => response.data);
}

/**
 * 获取门店列表
 */
export function getStores(cityId: string) {
    return get<any>('/v1/stores', { cityId }).then((response) => response.data);
}

/**
 * 获取门店详情
 */
export function getStoreDetail(storeId: string) {
    return get<any>(`/v1/stores/${storeId}`).then((response) => response.data);
}
