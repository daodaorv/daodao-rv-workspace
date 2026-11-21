/**
 * 车辆状态管理
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getVehicles, getVehicleDetail, favoriteVehicle, getFavoriteVehicles } from '@/api/vehicle';
import { logger } from '@/utils/logger';
import type { VehicleListItem, VehicleDetail, VehicleFilterParams } from '@/types/vehicle';

export const useVehicleStore = defineStore('vehicle', () => {
    // 状态
    const vehicleList = ref<VehicleListItem[]>([]);
    const currentVehicle = ref<VehicleDetail | null>(null);
    const searchParams = ref<VehicleFilterParams>({});
    const favoriteIds = ref<string[]>([]);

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

    // 获取收藏列表
    const fetchFavoriteVehicles = async (params?: { page?: number; limit?: number }) => {
        try {
            const res = await getFavoriteVehicles(params);
            return res;
        } catch (error) {
            logger.error('获取收藏列表失败', error);
            return null;
        }
    };

    // 切换收藏
    const toggleFavorite = async (vehicleId: string) => {
        try {
            const res = await favoriteVehicle(vehicleId);
            const favorited = (res as { favorited?: boolean })?.favorited;
            if (typeof favorited === 'boolean') {
                const index = favoriteIds.value.indexOf(vehicleId);
                if (index > -1 && !favorited) {
                    favoriteIds.value.splice(index, 1);
                } else if (index === -1 && favorited) {
                    favoriteIds.value.push(vehicleId);
                }
                uni.setStorageSync('favoriteIds', JSON.stringify(favoriteIds.value));
                return favorited;
            }
            return false;
        } catch (error) {
            logger.error('收藏操作失败', error);
            return false;
        }
    };

    // 检查是否已收藏
    const isFavorite = (vehicleId: string) => {
        return favoriteIds.value.includes(vehicleId);
    };

    // 初始化收藏列表
    const initFavorites = () => {
        const saved = uni.getStorageSync('favoriteIds');
        if (saved) {
            favoriteIds.value = JSON.parse(saved);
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
        favoriteIds,
        // 方法
        fetchVehicles,
        fetchVehicleDetail,
        fetchFavoriteVehicles,
        toggleFavorite,
        isFavorite,
        initFavorites,
        clearList
    };
});
