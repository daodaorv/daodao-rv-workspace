/**
 * 通用上传接口
 * 目前用于上传驾驶证照片等用户资料
 */

import { API_BASE_URL } from '@/config/api'

type DriverLicenseSide = 'front' | 'back';

const UPLOAD_ENDPOINT = `${API_BASE_URL}/v1/upload/driver-license`;
const IDENTITY_DOCUMENT_ENDPOINT = `${API_BASE_URL}/v1/upload/identity-document`;
const BUSINESS_LICENSE_ENDPOINT = `${API_BASE_URL}/v1/upload/business-license`;
const AVATAR_ENDPOINT = `${API_BASE_URL}/v1/upload/avatar`;

export function uploadAsset(filePath: string, url: string, formData: Record<string, string> = {}): Promise<string> {
	if (!filePath) {
		return Promise.reject(new Error('未选择图片'));
	}

	return new Promise((resolve, reject) => {
		const token = uni.getStorageSync('token');
		const header: Record<string, string> = {};
		if (token && typeof token === 'string') {
			header.Authorization = `Bearer ${token}`;
		}

		uni.uploadFile({
			url,
			filePath,
			name: 'file',
			formData,
			header,
			success: (res) => {
				try {
					const data = JSON.parse(res.data || '{}');
					if (data.code === 0 && data.data?.url) {
						resolve(data.data.url);
					} else {
						reject(new Error(data.message || '上传失败'));
					}
				} catch (error) {
					reject(error instanceof Error ? error : new Error(String(error)));
				}
			},
			fail: reject
		});
	});
}

export function uploadDriverLicenseImage(filePath: string, side: DriverLicenseSide): Promise<string> {
	return uploadAsset(filePath, UPLOAD_ENDPOINT, { side });
}

export function uploadIdentityDocument(filePath: string, side: string): Promise<string> {
	return uploadAsset(filePath, IDENTITY_DOCUMENT_ENDPOINT, { side });
}

export function uploadBusinessLicenseImage(filePath: string): Promise<string> {
	return uploadAsset(filePath, BUSINESS_LICENSE_ENDPOINT);
}

export function uploadAvatarImage(filePath: string): Promise<string> {
	return uploadAsset(filePath, AVATAR_ENDPOINT);
}
