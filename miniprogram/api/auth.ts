/**
 * 认证相关API接口
 */

import { get, post, put } from '@/utils/request'
import { logger } from '@/utils/logger'
import type { LoginResponse, UserInfo } from '@/types/user'

// 类型定义
export interface RegisterParams extends Record<string, unknown> {
	phone: string
	code: string
	password?: string
	nickname?: string
	avatarAssetId?: string
	inviteCode?: string
}

export interface LoginParams extends Record<string, unknown> {
	phone: string
	password: string
}

export interface WechatLoginParams extends Record<string, unknown> {
	code: string
}

export interface AlipayLoginParams extends Record<string, unknown> {
	code: string
	authCode?: string
}

export interface DouyinLoginParams extends Record<string, unknown> {
	code: string
	anonymousCode?: string
}

export interface UsernameLoginParams extends Record<string, unknown> {
	username: string
	password: string
}

export interface BindPhoneParams extends Record<string, unknown> {
	phone: string
	code: string
}

export interface ResetPasswordParams extends Record<string, unknown> {
	phone: string
	code: string
	password: string
}

// 平台类型
export type PlatformType = 'weixin' | 'alipay' | 'douyin' | 'h5'

// 登录方式类型
export type LoginMethodType = 'oneclick' | 'phone' | 'password' | 'username'

/**
 * 处理登录响应并保存凭证到本地存储
 * @param responseData API 响应数据
 * @returns 标准化的 LoginResponse
 */
function handleLoginResponse(responseData: LoginResponse): LoginResponse {
	// 后端返回的是 user 字段，需要映射为 userInfo
	const result: LoginResponse = {
		...responseData,
		userInfo: (responseData as unknown as { user?: UserInfo }).user || responseData.userInfo
	}

	// 保存token到本地存储
	if (result.token) {
		uni.setStorageSync('token', result.token)
		uni.setStorageSync('refreshToken', result.refreshToken)
		uni.setStorageSync('userInfo', JSON.stringify(result.userInfo))
	}

	return result
}

/**
 * 发送验证码
 */
export function sendCode(phone: string, type: 'login' | 'register' | 'bind' | 'reset_password' | 'payment-password-reset' = 'login') {
	logger.debug('发送验证码', { phone, type })
	return post('/v1/auth/send-code', { phone, type })
}

export function getPaymentPasswordStatus(): Promise<boolean> {
	return get<{ configured: boolean }>('/v1/auth/payment-password/status').then(({ data }) => {
		if (typeof data?.configured !== 'boolean') throw new Error('无法确认支付密码状态，请稍后重试')
		return data.configured
	})
}

export function resetPaymentPassword(data: { phone: string; code: string; newPassword: string }) {
	return post('/v1/auth/payment-password/reset', data)
}

/**
 * 用户注册
 */
export function register(data: RegisterParams): Promise<LoginResponse> {
	logger.debug('用户注册', data)
	return post<LoginResponse>('/v1/auth/register', data).then((response) => handleLoginResponse(response.data))
}

/**
 * 密码登录
 */
export function login(params: LoginParams): Promise<LoginResponse> {
	logger.debug('密码登录', params)
	const request = post<LoginResponse>('/v1/auth/login', params)
	return request.then((response) => handleLoginResponse(response.data))
}

/**
 * 验证码登录
 */
export function loginWithCode(phone: string, code: string): Promise<LoginResponse> {
	logger.debug('验证码登录', { phone, code })
	return post<LoginResponse>('/v1/auth/login-with-code', { phone, code }).then((response) => handleLoginResponse(response.data))
}

/**
 * 微信授权登录
 */
export function wechatLogin(params: WechatLoginParams): Promise<LoginResponse> {
	logger.debug('微信授权登录', { hasCode: Boolean(params.code) })
	return post<LoginResponse>('/v1/auth/wechat-login', params).then((response) => handleLoginResponse(response.data))
}

export function getWechatPhone(code: string): Promise<{ phone: string }> {
	logger.debug('微信手机号授权', { hasCode: Boolean(code) })
	return post<{ phone: string }>('/v1/auth/wechat-phone', { code }).then((response) => response.data)
}

export function bindWechatIdentity(code: string) {
	logger.debug('绑定微信支付身份')
	return post<{ bound: boolean; identityId: string; appId: string }>('/v1/auth/bind-wechat-identity', { code }).then((response) => response.data)
}

/**
 * 支付宝授权登录
 */
export function alipayLogin(params: AlipayLoginParams): Promise<LoginResponse> {
	logger.debug('支付宝授权登录', { hasCode: Boolean(params.code) })
	return post<LoginResponse>('/v1/auth/alipay-login', params).then((response) => handleLoginResponse(response.data))
}

/**
 * 抖音授权登录
 */
export function douyinLogin(params: DouyinLoginParams): Promise<LoginResponse> {
	logger.debug('抖音授权登录', params)
	return post<LoginResponse>('/v1/auth/douyin-login', params).then((response) => handleLoginResponse(response.data))
}

/**
 * 用户名密码登录
 */
export function loginWithUsername(params: UsernameLoginParams): Promise<LoginResponse> {
	logger.debug('用户名密码登录', params)
	return post<LoginResponse>('/v1/auth/username-login', params).then((response) => handleLoginResponse(response.data))
}

/**
 * 获取当前平台类型
 */
export function getPlatform(): PlatformType {
	// #ifdef MP-WEIXIN
	return 'weixin'
	// #endif
	// #ifdef MP-ALIPAY
	return 'alipay'
	// #endif
	// #ifdef MP-TOUTIAO
	return 'douyin'
	// #endif
	// #ifdef H5
	return 'h5'
	// #endif
	return 'h5' // 默认返回H5
}

/**
 * 检查平台是否支持一键登录
 */
export function supportOneClickLogin(): boolean {
	const platform = getPlatform()
	// 微信、支付宝、抖音小程序都支持一键登录
	return ['weixin', 'alipay', 'douyin'].includes(platform)
}

/**
 * 绑定手机号
 */
export function bindPhone(params: BindPhoneParams): Promise<{ success: boolean; phone: string }> {
	logger.debug('绑定手机号', params)
	return post<{ success: boolean; phone: string }>('/v1/auth/bind-phone', params).then((response) => response.data)
}

/**
 * 重置登录密码
 */
export function resetPassword(params: ResetPasswordParams): Promise<{ success: boolean }> {
	logger.debug('重置登录密码', { phone: params.phone })
	return post<{ success: boolean }>('/v1/auth/reset-password', params).then((response) => response.data)
}

export function setPaymentPassword(params: { oldPassword?: string; newPassword: string }): Promise<{ success: boolean }> {
	return post<{ success: boolean }>('/v1/auth/payment-password', params).then((response) => response.data)
}

/**
 * 刷新Token
 */
export function refreshToken(refreshToken: string): Promise<{ token: string; refreshToken: string }> {
	logger.debug('刷新Token', { refreshToken })
	return post<{ token: string; refreshToken: string }>('/v1/auth/refresh-token', { refreshToken }).then((response) => {
		// 保存新的token到本地存储
		if (response.data?.token) {
			uni.setStorageSync('token', response.data.token)
			uni.setStorageSync('refreshToken', response.data.refreshToken)
		}
		return response.data
	})
}

/**
 * 获取用户信息
 */
export function getUserProfile(): Promise<UserInfo> {
	logger.debug('获取用户信息')
	return get<UserInfo>('/v1/users/profile').then((response) => response.data)
}

/**
 * 更新用户资料
 */
export type UserProfileUpdate = Pick<Partial<UserInfo>, 'nickname' | 'gender'> & { avatarAssetId?: string | null }

export function updateUserProfile(data: UserProfileUpdate): Promise<UserInfo> {
	logger.debug('更新用户资料', data)
	return put<UserInfo>('/v1/users/profile', data).then((response) => {
		// 更新本地存储的用户信息
		try {
			const userInfo = uni.getStorageSync('userInfo')
			if (userInfo) {
				// 安全解析 userInfo，防止 JSON.parse 失败或返回 null
				const parsedUserInfo = typeof userInfo === 'string'
					? JSON.parse(userInfo)
					: userInfo

				// 确保 parsedUserInfo 和 response.data 都是有效对象
				if (parsedUserInfo && typeof parsedUserInfo === 'object' && response.data) {
					const updatedUser = { ...parsedUserInfo, ...response.data }
					uni.setStorageSync('userInfo', JSON.stringify(updatedUser))
				}
			}
		} catch (error) {
			logger.error('更新本地用户信息失败', error)
		}
		return response.data
	})
}

/**
 * 退出登录
 */
export function logout(): Promise<{ success: boolean }> {
	logger.debug('退出登录')
	return post<{ success: boolean }>('/v1/auth/logout').then((response) => {
		// 清除本地存储的token
		uni.removeStorageSync('token')
		uni.removeStorageSync('refreshToken')
		uni.removeStorageSync('userInfo')
		return response.data
	})
}

/**
 * 检查登录状态
 */
export function checkLoginStatus(): Promise<{ isLoggedIn: boolean; user?: UserInfo }> {
	const token = uni.getStorageSync('token')
	if (!token) {
		logger.debug('检查登录状态', { hasToken: false })
		return Promise.resolve({
			isLoggedIn: false
		})
	}

	return getUserProfile()
		.then((user) => {
			uni.setStorageSync('userInfo', JSON.stringify(user))
			uni.setStorageSync('userRoles', JSON.stringify(user.roles || []))
			logger.debug('检查登录状态', { hasToken: true, hasUserInfo: true })
			return {
				isLoggedIn: true,
				user
			}
		})
		.catch((error) => {
			logger.warn('登录态校验失败，清理本地凭证', error)
			uni.removeStorageSync('token')
			uni.removeStorageSync('refreshToken')
			uni.removeStorageSync('userInfo')
			uni.removeStorageSync('userRoles')
			return {
				isLoggedIn: false
			}
		})
}
