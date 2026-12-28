<script>
import { useUserStore } from '@/stores/user';
import { checkAndUpdateLoginStatus } from '@/utils/auth';
import { AUTH_EXPIRED_EVENT } from '@/utils/auth-session';
import { logger } from '@/utils/logger';

	export default {
		async onLaunch() {
			const userStore = useUserStore();
			userStore.init();
			uni.$on(AUTH_EXPIRED_EVENT, () => {
				userStore.logout();
			});

			// 异步检查登录状态，不阻塞启动流程
			checkAndUpdateLoginStatus().catch((error) => {
				logger.error('检查登录状态失败', error);
			});

			logger.info('App Launch');

			// #ifdef MP-WEIXIN
			// 仅在开发环境输出系统信息
			if (process.env.NODE_ENV === 'development') {
				const deviceInfo = uni.getDeviceInfo();
				const windowInfo = uni.getWindowInfo();
				const appBaseInfo = uni.getAppBaseInfo();

				logger.debug('系统信息检查', {
					device: {
						platform: deviceInfo.platform,
						system: deviceInfo.system
					},
					app: {
						version: appBaseInfo.version,
						SDKVersion: appBaseInfo.SDKVersion
					},
					window: {
						screenWidth: windowInfo.screenWidth,
						screenHeight: windowInfo.screenHeight
					}
				});
			}
			// #endif

			// #ifndef MP-WEIXIN
			// 非微信小程序环境使用旧 API
			if (process.env.NODE_ENV === 'development') {
				uni.getSystemInfo({
					success: (res) => {
						logger.debug('系统信息', {
							platform: res.platform,
							system: res.system
						});
					}
				});
			}
			// #endif
		},
		onShow: function() {
			logger.debug('App Show');
		},
		onHide: function() {
			logger.debug('App Hide');
		}
	}
</script>

<style lang="scss">
	/* 按照 uview-plus 官方文档要求，第一行导入 uview-plus 样式 */
	@import "@/uni_modules/uview-plus/index.scss";

	@import "../shared/ui/direction-b";

	page {
		background-color: var(--dd-bg);
		color: var(--dd-ink);
		font-family: var(--dd-font-sans);
		font-size: var(--dd-mini-body);
		line-height: var(--dd-leading-body);
	}

	button[type='primary']:not([plain]):not([disabled]),
	.u-button.u-button--primary:not(.u-button--plain):not(.u-button--disabled) {
		color: var(--dd-action-primary-text);
		background-color: var(--dd-action-primary);
		border-color: var(--dd-action-primary);
	}

	button[type='primary']:not([plain]):not([disabled]):hover,
	button[type='primary']:not([plain]):not([disabled]):active,
	button[type='primary'].button-hover:not([plain]):not([disabled]),
	.u-button.u-button--primary:not(.u-button--plain):not(.u-button--disabled):hover,
	.u-button.u-button--primary:not(.u-button--plain):not(.u-button--disabled):active,
	.u-button.u-button--primary.u-button--active:not(.u-button--plain):not(.u-button--disabled) {
		color: var(--dd-action-primary-interactive-text);
		background-color: var(--dd-orange-700);
		border-color: var(--dd-orange-700);
	}

	.u-button.u-button--primary.u-button--active:not(.u-button--plain)::before {
		opacity: 0;
	}

	.example-info {
		font-size: 14px;
		color: #333;
		padding: 10px;
	}
</style>
