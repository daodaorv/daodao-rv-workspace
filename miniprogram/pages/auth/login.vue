<template>
	<view class="login-page">
		<!-- 顶部Logo区域 -->
		<view class="logo-section">
			<image class="wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
			<text class="slogan">让房车旅行更简单</text>
		</view>

		<!-- 微信登录后的手机号授权：与身份登录分开，只有未绑定真实手机号时显示 -->
		<view v-if="showWechatPhonePrompt" class="wechat-phone-prompt">
			<view class="wechat-phone-card">
				<text class="wechat-phone-title">绑定微信手机号</text>
				<text class="wechat-phone-desc">绑定后可找回账号并使用完整会员服务</text>
				<button
					class="wechat-phone-btn"
					open-type="getPhoneNumber"
					@getphonenumber="handleWechatPhoneNumber"
				>
					绑定微信手机号
				</button>
				<button class="wechat-phone-skip" @click="finishWechatLogin()">暂不绑定</button>
			</view>
		</view>

		<!-- 一键登录（仅小程序平台） -->
		<view v-if="showOneClickLogin" class="oneclick-section">
			<!-- 微信小程序基础登录；手机号授权在登录后独立进行 -->
			<button
				v-if="platform === 'weixin'"
				class="oneclick-btn"
				@click="handleWechatOneClickLogin"
			>
				<u-icon name="weixin-circle-fill" size="20" color="#FFFFFF"></u-icon>
				<text class="btn-text">{{ oneClickLoginText }}</text>
			</button>
			<!-- 支付宝和抖音使用普通点击 -->
			<button
				v-else
				class="oneclick-btn"
				@click="handleOneClickLogin"
			>
				<u-icon v-if="platform === 'alipay'" name="zhifubao-circle-fill" size="20" color="#FFFFFF"></u-icon>
				<u-icon v-else name="play-circle-fill" size="20" color="#FFFFFF"></u-icon>
				<text class="btn-text">{{ oneClickLoginText }}</text>
			</button>
			<view class="divider">
				<view class="line" />
				<text class="text">其他登录方式</text>
				<view class="line" />
			</view>
		</view>

		<!-- 登录方式切换 -->
		<view class="login-tabs">
			<view
				class="tab-item"
				:class="{ active: loginType === 'phone' }"
				@click="switchLoginType('phone')"
			>
				手机号登录
			</view>
			<view
				class="tab-item"
				:class="{ active: loginType === 'username' }"
				@click="switchLoginType('username')"
			>
				账号登录
			</view>
		</view>

		<!-- 登录表单 -->
		<view class="login-form">
			<!-- 手机号登录 -->
			<template v-if="loginType === 'phone'">
				<!-- 手机号输入 -->
				<view class="form-item">
					<view class="input-wrapper">
						<u-icon name="phone" size="20" color="#999999" />
						<input
							v-model="phoneForm.phone"
							name="number"
							maxlength="11"
							placeholder="请输入手机号"
							class="input"
						/>
					</view>
				</view>

				<!-- 验证码/密码切换 -->
				<view class="sub-tabs">
					<view
						class="sub-tab"
						:class="{ active: phoneLoginMethod === 'code' }"
						@click="selectPhoneMethod('code')"
					>
						验证码
					</view>
					<view
						class="sub-tab"
						:class="{ active: phoneLoginMethod === 'password' }"
						@click="selectPhoneMethod('password')"
					>
						密码
					</view>
				</view>

				<!-- 验证码输入 -->
				<view v-if="phoneLoginMethod === 'code'" class="form-item">
					<view class="input-wrapper">
						<u-icon name="chat" size="20" color="#999999" />
						<input
							v-model="phoneForm.code"
							name="number"
							maxlength="6"
							placeholder="请输入验证码"
							class="input"
						/>
						<button
							class="code-btn"
							:disabled="codeSending || countdown > 0"
							@click="handleSendCode"
						>
							{{ codeButtonText }}
						</button>
					</view>
				</view>

				<!-- 密码输入 -->
				<view v-if="phoneLoginMethod === 'password'" class="form-item">
					<view class="input-wrapper">
						<u-icon name="lock" size="20" color="#999999" />
						<input
							v-model="phoneForm.password"
							:password="!showPassword"
							placeholder="请输入密码"
							class="input"
						/>
						<u-icon
							:name="showPassword ? 'eye-fill' : 'eye-off'"
							size="20"
							color="#999999"
							@click="showPassword = !showPassword"
						/>
					</view>
				</view>

				<!-- 忘记密码 -->
				<view v-if="phoneLoginMethod === 'password'" class="form-extra">
					<text class="link-text" @click="handleForgetPassword">忘记密码？</text>
				</view>
			</template>

			<!-- 用户名登录 -->
			<template v-if="loginType === 'username'">
				<!-- 用户名输入 -->
				<view class="form-item">
					<view class="input-wrapper">
						<u-icon name="account-fill" size="20" color="#999999" />
						<input
							v-model="usernameForm.username"
							placeholder="请输入用户名/邮箱"
							class="input"
						/>
					</view>
				</view>

				<!-- 密码输入 -->
				<view class="form-item">
					<view class="input-wrapper">
						<u-icon name="lock" size="20" color="#999999" />
						<input
							v-model="usernameForm.password"
							:password="!showPassword"
							placeholder="请输入密码"
							class="input"
						/>
						<u-icon
							:name="showPassword ? 'eye-fill' : 'eye-off'"
							size="20"
							color="#999999"
							@click="showPassword = !showPassword"
						/>
					</view>
				</view>

				<!-- 忘记密码 -->
				<view class="form-extra">
					<text class="link-text" @click="handleForgetPassword">忘记密码？</text>
				</view>
			</template>

			<!-- 登录按钮 -->
			<button class="login-btn" :disabled="!canSubmit" @click="handleLogin">
				{{ loading ? '登录中...' : '登录' }}
			</button>

			<!-- 注册提示 -->
			<view class="register-tip">
				<text class="tip-text">还没有账号？</text>
				<text class="link-text" @click="goToRegister">立即注册</text>
			</view>
		</view>

		<!-- 第三方登录（H5环境） -->
		<view v-if="platform === 'h5'" class="third-party-login">
			<view class="divider">
				<view class="line" />
				<text class="text">第三方登录</text>
				<view class="line" />
			</view>

			<view class="login-methods">
				<view class="method-item" @click="handleThirdPartyLogin('wechat')">
					<image class="method-icon" src="/static/icons/wechat.png" mode="aspectFit" />
					<text class="method-text">微信</text>
				</view>
				<view class="method-item" @click="handleThirdPartyLogin('alipay')">
					<image class="method-icon" src="/static/icons/alipay.png" mode="aspectFit" />
					<text class="method-text">支付宝</text>
				</view>
			</view>
		</view>

		<!-- 用户协议 -->
		<ConsentPanel ref="consentPanel" :account="consentAccount" :locked="loading" />
	</view>
</template>

<script setup lang="ts">
import ConsentPanel from '@/components/ConsentPanel.vue'
import { getCurrentUser } from '@/utils/auth'
import { logger } from '@/utils/logger';
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import {
	login,
	loginWithCode,
	loginWithUsername,
	wechatLogin,
	alipayLogin,
	douyinLogin,
	getWechatPhone,
	sendCode,
	getPlatform,
	supportOneClickLogin,
	type PlatformType
} from '@/api/auth'
import { saveLoginInfo, handleLoginSuccess, buildRedirectUrl, getRedirectUrl, NOTIFICATIONS_URL } from '@/utils/auth'
import { validatePhone } from '@/utils/validation'
import { VALIDATION_MESSAGES } from '@/constants/messages'
import { createLoginConsentIntent } from '../../../shared/ui/consent-panel'

// 平台信息
const platform = ref<PlatformType>('h5')
const showOneClickLogin = ref(false)
const showWechatPhonePrompt = ref(false)
const pendingWechatLogin = ref<{ isNewUser: boolean } | null>(null)

// 登录类型：phone-手机号登录, username-用户名登录
const loginType = ref<'phone' | 'username'>('phone')

// 手机号登录方式：code-验证码, password-密码
const phoneLoginMethod = ref<'code' | 'password'>('code')

// 手机号登录表单
const phoneForm = ref({
	phone: '',
	code: '',
	password: ''
})

// 用户名登录表单
const usernameForm = ref({
	username: '',
	password: ''
})

// 状态
const loading = ref(false)
const codeSending = ref(false)
const countdown = ref(0)
const showPassword = ref(false)
const consentPanel = ref<InstanceType<typeof ConsentPanel> | null>(null)
const consentAccount = () => String(getCurrentUser()?.id || '')
const intent = createLoginConsentIntent(() => consentPanel.value)
let consentMethod = 'form'
function useConsentMethod(method: string) {
	if (consentMethod === method) return
	consentMethod = method
	intent.clear()
}
watch([loginType, phoneLoginMethod, () => phoneForm.value.phone, () => usernameForm.value.username], () => {
	consentMethod = 'form'
	intent.clear()
}, { flush: 'sync' })

async function confirmSelectedAgreements(attempt: ReturnType<typeof intent.capture>, accountId: string) {
	if (!attempt.current()) return
	const message = await consentPanel.value?.confirmAfterLogin(attempt.selected, accountId, attempt.current)
	if (message && attempt.current() && consentAccount() === accountId) await new Promise<void>(resolve => uni.showModal({ title: '协议确认提示', content: message, showCancel: false, complete: () => resolve() }))
}

// 定时器引用（用于页面卸载时清理）
let countdownTimer: ReturnType<typeof setInterval> | null = null

const oneClickLoginText = computed(() => {
	const texts: Record<PlatformType, string> = {
		weixin: '微信一键登录',
		alipay: '支付宝一键登录',
		douyin: '抖音一键登录',
		h5: ''
	}
	return texts[platform.value]
})

// 验证码按钮文本
const codeButtonText = computed(() => {
	if (codeSending.value) return '发送中...'
	if (countdown.value > 0) return `${countdown.value}s`
	return '获取验证码'
})

// 是否可以提交
const canSubmit = computed(() => {

	if (loginType.value === 'phone') {
		// 手机号登录 - 使用统一验证工具
		const phoneValidation = validatePhone(phoneForm.value.phone)
		if (!phoneValidation.valid) return false

		if (phoneLoginMethod.value === 'code') {
			return phoneForm.value.code.length === 6
		} else {
			return phoneForm.value.password.length >= 6
		}
	} else {
		// 用户名登录
		return usernameForm.value.username.length > 0 && usernameForm.value.password.length >= 6
	}
})

// 初始化
onMounted(() => {
	platform.value = getPlatform()
	showOneClickLogin.value = supportOneClickLogin()
	if (showOneClickLogin.value) consentMethod = platform.value
	logger.debug('[登录页面] 当前平台', { platform: platform.value, supportOneClick: showOneClickLogin.value })
})

// 切换登录方式
function selectPhoneMethod(method: 'code' | 'password') {
	useConsentMethod('form')
	phoneLoginMethod.value = method
}

const switchLoginType = (type: 'phone' | 'username') => {
	useConsentMethod('form')
	loginType.value = type
	// 清空表单
	phoneForm.value = { phone: '', code: '', password: '' }
	usernameForm.value = { username: '', password: '' }
	showPassword.value = false
}

// 发送验证码
const handleSendCode = async () => {
	// 使用统一验证工具验证手机号
	const phoneValidation = validatePhone(phoneForm.value.phone)
	if (!phoneValidation.valid) {
		uni.showToast({
			title: phoneValidation.message || VALIDATION_MESSAGES.INVALID_PHONE,
			icon: 'none'
		})
		return
	}

	try {
		codeSending.value = true
		await sendCode(phoneForm.value.phone, 'login')
		uni.showToast({
			title: '验证码已发送',
			icon: 'success'
		})

		// 开始倒计时
		countdown.value = 60
		countdownTimer = setInterval(() => {
			countdown.value--
			if (countdown.value <= 0) {
				if (countdownTimer) {
					clearInterval(countdownTimer)
					countdownTimer = null
				}
			}
		}, 1000)
	} catch (error: any) {
		uni.showToast({
			title: error.message || '发送失败',
			icon: 'none'
		})
	} finally {
		codeSending.value = false
	}
}

// 登录
const handleLogin = async () => {
	if (loading.value) return
	useConsentMethod('form')
	const attempt = intent.capture()

	try {
		loading.value = true

		let result
		if (loginType.value === 'phone') {
			// 手机号登录
			if (phoneLoginMethod.value === 'code') {
				// 验证码登录
				result = await loginWithCode(phoneForm.value.phone, phoneForm.value.code)
			} else {
				// 密码登录
				result = await login({
					phone: phoneForm.value.phone,
					password: phoneForm.value.password
				})
			}
		} else {
			// 用户名登录
			result = await loginWithUsername({
				username: usernameForm.value.username,
				password: usernameForm.value.password
			})
		}

		// 保存登录信息
		saveLoginInfo(result.token, result.refreshToken, result.userInfo)
		await confirmSelectedAgreements(attempt, String(result.userInfo.id))

		uni.showToast({
			title: '登录成功',
			icon: 'success'
		})

		// 延迟跳转
		setTimeout(() => {
			handleLoginSuccess()
		}, 1500)
	} catch (error: any) {
		uni.showToast({
			title: error.message || '登录失败',
			icon: 'none'
		})
	} finally {
		loading.value = false
	}
}

// 微信小程序官方一键登录：仅使用 wx.login code 换取服务端登录态
const handleWechatOneClickLogin = async () => {
	if (loading.value) return
	useConsentMethod('weixin')
	const attempt = intent.capture()

	loading.value = true
	try {
			const result = await new Promise<any>((resolve, reject) => uni.login({
				provider: 'weixin',
				success: resolve,
				fail: reject
			}))
			if (!result.code) throw new Error('获取微信登录凭证失败')
			const loginResult = await wechatLogin({ code: result.code })
			saveLoginInfo(loginResult.token, loginResult.refreshToken, loginResult.userInfo)
			await confirmSelectedAgreements(attempt, String(loginResult.userInfo.id))
			uni.showToast({ title: '登录成功', icon: 'success' })
			if (loginResult.userInfo.phone?.startsWith('wechat_')) {
				pendingWechatLogin.value = { isNewUser: Boolean(loginResult.isNewUser) }
				showWechatPhonePrompt.value = true
			} else {
				finishWechatLogin(Boolean(loginResult.isNewUser))
			}
		} catch (error: any) {
			logger.error('[微信一键登录] 登录失败:', error)
			uni.showToast({ title: error.message || '微信登录失败，请重试', icon: 'none' })
		} finally {
			loading.value = false
	}
}

const openCompleteInfoAfterLogin = () => {
	uni.redirectTo({
		url: buildRedirectUrl('/pages/profile-sub/complete-info', {
			from: 'login',
			redirect: getRedirectUrl() === NOTIFICATIONS_URL ? NOTIFICATIONS_URL : undefined
		})
	})
}

const finishWechatLogin = (isNewUser = pendingWechatLogin.value?.isNewUser ?? false) => {
	showWechatPhonePrompt.value = false
	pendingWechatLogin.value = null
	if (isNewUser) {
		openCompleteInfoAfterLogin()
	} else {
		handleLoginSuccess()
	}
}

const handleWechatPhoneNumber = async (event: { detail: { errMsg?: string; code?: string } }) => {
	if (event.detail.errMsg !== 'getPhoneNumber:ok' || !event.detail.code) {
		uni.showToast({ title: '未完成手机号授权，可稍后在个人中心绑定', icon: 'none' })
		return
	}
	loading.value = true
	try {
		const phoneResult = await getWechatPhone(event.detail.code)
		const cached = uni.getStorageSync('userInfo')
		if (cached) {
			const user = typeof cached === 'string' ? JSON.parse(cached) : cached
			user.phone = phoneResult.phone
			uni.setStorageSync('userInfo', user)
		}
		uni.showToast({ title: '手机号绑定成功', icon: 'success' })
		setTimeout(() => finishWechatLogin(), 500)
	} catch (error: any) {
		uni.showToast({ title: error.message || '手机号绑定失败，请稍后重试', icon: 'none' })
	} finally {
		loading.value = false
	}
}

// 一键登录（支付宝和抖音）
const handleOneClickLogin = () => {
	if (loading.value) return
	useConsentMethod(platform.value)
	const attempt = intent.capture()

	loading.value = true

	// 根据平台调用不同的登录方法
	if (platform.value === 'alipay') {
		// 支付宝小程序登录
		uni.login({
			provider: 'alipay' as UniApp.LoginOptions['provider'],
			success: async (loginRes) => {
				try {
					logger.debug('[支付宝登录] 获取code成功:', loginRes.code)

					if (!loginRes.code) {
						throw new Error('获取支付宝授权code失败')
					}

					// 调用后端API进行登录
					const result = await alipayLogin({ code: loginRes.code })

					// 检查是否需要绑定手机号
					if (!result.userInfo.phone) {
						// 保存临时token
						uni.setStorageSync('tempToken', result.token)
						uni.setStorageSync('tempUserInfo', result.userInfo)
						loading.value = false
						// 跳转到手机绑定页面
						uni.navigateTo({
							url: '/pages/auth/bind-phone'
						})
						return
					}

					// 保存登录信息
					saveLoginInfo(result.token, result.refreshToken, result.userInfo)
					await confirmSelectedAgreements(attempt, String(result.userInfo.id))

					// 检查是否为新用户，新用户需要完善信息
					if (result.isNewUser) {
						logger.debug('[支付宝登录] 新用户，需要完善用户信息')
						uni.showToast({
							title: '登录成功',
							icon: 'success',
							duration: 1500
						})

						setTimeout(openCompleteInfoAfterLogin, 1500)
					} else {
						logger.debug('[支付宝登录] 老用户，直接跳转首页')
						uni.showToast({
							title: '登录成功',
							icon: 'success'
						})

						setTimeout(() => {
							handleLoginSuccess()
						}, 1500)
					}
				} catch (error: any) {
					logger.error('[支付宝登录] 登录失败:', error)
					uni.showToast({
						title: error.message || '登录失败',
						icon: 'none'
					})
				} finally {
					loading.value = false
				}
			},
			fail: (err) => {
				logger.error('[支付宝登录] 获取授权失败:', err)
				uni.showToast({
					title: err.errMsg || '获取支付宝授权失败',
					icon: 'none'
				})
				loading.value = false
			}
		})
	} else if (platform.value === 'douyin') {
		// 抖音小程序登录
		uni.login({
			provider: 'toutiao' as UniApp.LoginOptions['provider'],
			success: async (loginRes) => {
				try {
					logger.debug('[抖音登录] 获取code成功:', loginRes.code)

					if (!loginRes.code) {
						throw new Error('获取抖音授权code失败')
					}

					// 调用后端API进行登录
					const result = await douyinLogin({ code: loginRes.code })

					// 检查是否需要绑定手机号
					if (!result.userInfo.phone) {
						// 保存临时token
						uni.setStorageSync('tempToken', result.token)
						uni.setStorageSync('tempUserInfo', result.userInfo)
						loading.value = false
						// 跳转到手机绑定页面
						uni.navigateTo({
							url: '/pages/auth/bind-phone'
						})
						return
					}

					// 保存登录信息
					saveLoginInfo(result.token, result.refreshToken, result.userInfo)
					await confirmSelectedAgreements(attempt, String(result.userInfo.id))

					// 检查是否为新用户，新用户需要完善信息
					if (result.isNewUser) {
						logger.debug('[抖音登录] 新用户，需要完善用户信息')
						uni.showToast({
							title: '登录成功',
							icon: 'success',
							duration: 1500
						})

						setTimeout(openCompleteInfoAfterLogin, 1500)
					} else {
						logger.debug('[抖音登录] 老用户，直接跳转首页')
						uni.showToast({
							title: '登录成功',
							icon: 'success'
						})

						setTimeout(() => {
							handleLoginSuccess()
						}, 1500)
					}
				} catch (error: any) {
					logger.error('[抖音登录] 登录失败:', error)
					uni.showToast({
						title: error.message || '登录失败',
						icon: 'none'
					})
				} finally {
					loading.value = false
				}
			},
			fail: (err) => {
				logger.error('[抖音登录] 获取授权失败:', err)
				uni.showToast({
					title: err.errMsg || '获取抖音授权失败',
					icon: 'none'
				})
				loading.value = false
			}
		})
	} else {
		uni.showToast({
			title: '当前平台不支持一键登录',
			icon: 'none'
		})
		loading.value = false
	}
}

// H5第三方登录
const handleThirdPartyLogin = (type: 'wechat' | 'alipay') => {
	intent.clear()

	loginType.value = 'phone'
	phoneLoginMethod.value = 'code'
	uni.showModal({
		title: `${type === 'wechat' ? '微信' : '支付宝'}登录暂不可用`,
		content: '当前 H5 环境请先使用手机号验证码或密码登录，登录后继续使用平台功能。',
		showCancel: false
	})
}

// 忘记密码
const handleForgetPassword = () => {
	intent.clear()
	uni.navigateTo({
		url: '/pages/auth/reset-password'
	})
}

// 去注册
const goToRegister = () => {
	intent.clear()
	uni.navigateTo({
		url: buildRedirectUrl('/pages/auth/register', {
			redirect: getRedirectUrl() === NOTIFICATIONS_URL ? NOTIFICATIONS_URL : undefined
		})
	})
}



// 页面卸载时清理定时器
onUnmounted(() => {
	intent.clear()
	if (countdownTimer) {
		clearInterval(countdownTimer)
		countdownTimer = null
	}
})
</script>

<style lang="scss" scoped>
.login-page {
	display: flex;
	flex-direction: column;
	min-height: 100vh;
	background: $uni-bg-color;
	padding: 0 $uni-spacing-lg;
}

.wechat-phone-prompt {
	position: fixed;
	z-index: 20;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 48rpx;
	background: rgba(0, 0, 0, 0.45);
}

.wechat-phone-card {
	width: 100%;
	padding: 48rpx 36rpx 32rpx;
	border-radius: 24rpx;
	background: #fff;
	text-align: center;
}

.wechat-phone-title,
.wechat-phone-desc {
	display: block;
}

.wechat-phone-title {
	font-size: 36rpx;
	font-weight: 600;
	color: $uni-text-color;
}

.wechat-phone-desc {
	margin: 20rpx 0 32rpx;
	font-size: 26rpx;
	color: $uni-text-color-placeholder;
}

.wechat-phone-btn {
	background: #07c160;
	color: #fff;
	border-radius: 44rpx;
}

.wechat-phone-skip {
	margin-top: 16rpx;
	background: transparent;
	color: $uni-text-color-placeholder;
	font-size: 26rpx;

	&::after {
		border: 0;
	}
}

// Logo区域
.logo-section {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 80rpx 0 60rpx;

	.wordmark {
		width: 264rpx;
		height: 68rpx;
		margin-bottom: $uni-spacing-sm;
	}

	.slogan {
		font-size: $uni-font-size-sm;
		color: $uni-text-color-placeholder;
	}
}

// 一键登录
.oneclick-section {
	margin-bottom: $uni-spacing-lg;

	.oneclick-btn {
		width: 100%;
		height: 96rpx;
		background: $uni-color-primary;
		color: var(--dd-action-primary-text);
		font-size: $uni-font-size-md;
		font-weight: 600;
		border-radius: $uni-radius-btn;
		border: none;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: $uni-spacing-sm;
		margin-bottom: $uni-spacing-lg;
		box-shadow: $uni-shadow-glow;
		transition: transform 0.2s ease, opacity 0.2s ease;

		&:active {
			transform: scale(0.98);
			opacity: 0.9;
		}

		.platform-icon {
			width: 40rpx;
			height: 40rpx;
		}
	}
	.oneclick-btn:not([disabled]):hover,
	.oneclick-btn:not([disabled]):active {
	  color: var(--dd-action-primary-interactive-text);
	  background: var(--dd-orange-700);
	}

	.divider {
		display: flex;
		align-items: center;
		gap: $uni-spacing-sm;

		.line {
			flex: 1;
			height: 1rpx;
			background: $uni-border-color;
		}

		.text {
			font-size: $uni-font-size-sm;
			color: $uni-text-color-placeholder;
		}
	}
}

// 登录方式切换
.login-tabs {
	display: flex;
	gap: $uni-spacing-xl;
	margin-bottom: $uni-spacing-lg;

	.tab-item {
		font-size: $uni-font-size-md;
		color: $uni-text-color-placeholder;
		padding-bottom: $uni-spacing-sm;
		position: relative;
		transition: color 0.3s ease;

		&.active {
			color: $uni-text-color;
			font-weight: 600;

			&::after {
				content: '';
				position: absolute;
				bottom: 0;
				left: 0;
				right: 0;
				height: 6rpx;
				background: $uni-color-primary;
				border-radius: 3rpx;
			}
		}
	}
}

// 子标签切换
.sub-tabs {
	display: flex;
	gap: $uni-spacing-lg;
	margin-bottom: $uni-spacing-md;

	.sub-tab {
		font-size: $uni-font-size-base;
		color: $uni-text-color-placeholder;
		padding: $uni-spacing-xs $uni-spacing-md;
		border-radius: $uni-radius-sm;
		transition: all 0.2s ease;

		&.active {
			color: $uni-color-primary;
			background: $dd-orange-100;
			font-weight: 500;
		}
	}
}

// 登录表单
.login-form {
	.form-item {
		margin-bottom: $uni-spacing-md;

		.input-wrapper {
			display: flex;
			align-items: center;
			gap: $uni-spacing-sm;
			padding: $uni-spacing-md $uni-spacing-lg;
			background: $uni-bg-color-card;
			border-radius: $uni-radius-lg;
			box-shadow: $uni-shadow-card;
			transition: box-shadow 0.2s ease;

			&:focus-within {
				box-shadow: $uni-shadow-float;
			}

			.input {
				flex: 1;
				font-size: $uni-font-size-base;
				color: $uni-text-color;
			}

			.code-btn {
				padding: $uni-spacing-xs $uni-spacing-md;
				background: $uni-bg-color-card;
				color: $uni-color-secondary;
				font-size: $uni-font-size-sm;
				border-radius: $uni-radius-sm;
				border: 2rpx solid $uni-color-secondary;
				line-height: 1.5;
				font-weight: 500;
				transition: opacity 0.2s ease;

				&::after {
					border: 0;
				}

				&:active {
					opacity: 0.8;
				}

				&[disabled] {
					background: $uni-bg-color-grey;
					border-color: $uni-border-color;
					color: $uni-text-color-placeholder;
				}
			}
		}
	}

	.form-extra {
		display: flex;
		justify-content: flex-end;
		margin-bottom: $uni-spacing-lg;
	}

	.login-btn {
		width: 100%;
		height: 96rpx;
		background: $uni-color-primary;
		color: var(--dd-action-primary-text);
		font-size: $uni-font-size-md;
		font-weight: 600;
		border-radius: $uni-radius-btn;
		border: none;
		margin-bottom: $uni-spacing-lg;
		box-shadow: $uni-shadow-glow;
		transition: transform 0.2s ease, opacity 0.2s ease;

		&:active {
			transform: scale(0.98);
			opacity: 0.9;
		}

		&[disabled] {
			background: $uni-border-color;
			box-shadow: none;
		}
	}
	.login-btn:not([disabled]):hover,
	.login-btn:not([disabled]):active {
	  color: var(--dd-action-primary-interactive-text);
	  background: var(--dd-orange-700);
	}

	.register-tip {
		text-align: center;
		font-size: $uni-font-size-sm;

		.tip-text {
			color: $uni-text-color-placeholder;
		}
	}
}

// 第三方登录
.third-party-login {
	margin-top: 60rpx;

	.divider {
		display: flex;
		align-items: center;
		gap: $uni-spacing-sm;
		margin-bottom: $uni-spacing-xl;

		.line {
			flex: 1;
			height: 1rpx;
			background: $uni-border-color;
		}

		.text {
			font-size: $uni-font-size-sm;
			color: $uni-text-color-placeholder;
		}
	}

	.login-methods {
		display: flex;
		justify-content: center;
		gap: 80rpx;

		.method-item {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: $uni-spacing-sm;
			transition: transform 0.2s ease;

			&:active {
				transform: scale(0.95);
			}

			.method-icon {
				width: 88rpx;
				height: 88rpx;
				border-radius: $uni-radius-circle;
				box-shadow: $uni-shadow-sm;
			}

			.method-text {
				font-size: $uni-font-size-sm;
				color: $uni-text-color-secondary;
			}
		}
	}
}

// 用户协议


// 链接文本
.link-text {
	color: $uni-color-secondary;
	font-weight: 500;
}
</style>
