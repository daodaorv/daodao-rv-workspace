/**
 * 车辆状态管理
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getVehicles, getVehicleDetail } from '@/api/vehicle';
import { logger } from '@/utils/logger';
import type { VehicleListItem, VehicleDetail, VehicleFilterParams } from '@/types/vehicle';

export const useVehicleStore = defineStore('vehicle', () => {
    // 状态
    const vehicleList = ref<VehicleListItem[]>([]);
    const currentVehicle = ref<VehicleDetail | null>(null);
    const searchParams = ref<VehicleFilterParams>({});

    // 获取车辆列表
    const fetchVehicles = async (params: VehicleFilterParams) => {
        try {
            searchParams.value = params;
            const { pickupCity, pickupStoreId, pickupDate, returnDate } = params;
            if (typeof pickupCity !== 'string' || !pickupCity || typeof pickupStoreId !== 'string' || !pickupStoreId ||
                typeof pickupDate !== 'string' || !pickupDate || typeof returnDate !== 'string' || !returnDate) return null;
            const res = await getVehicles({ ...params, pickupCity, pickupStoreId, pickupDate, returnDate });
            const list = Array.isArray(res) ? res : (res as { list?: VehicleListItem[] })?.list || [];
            vehicleList.value = list;
            return res;
        } catch (error) {
            logger.error('获取车辆列表失败', error);
            return null;
        }
    };

    // 获取车辆详情
    const fetchVehicleDetail = async (id: string) => {
        try {
            const res = await getVehicleDetail(id);
            currentVehicle.value = res as VehicleDetail;
            return res;
        } catch (error) {
            logger.error('获取车辆详情失败', error);
            return null;
        }
    };

    // 清空列表
    const clearList = () => {
        vehicleList.value = [];
    };

    return {
        // 状态
        vehicleList,
        currentVehicle,
        searchParams,
        // 方法
        fetchVehicles,
        fetchVehicleDetail,
        clearList
    };
});
