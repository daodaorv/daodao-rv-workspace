const DEFAULT_API_BASE_URL = 'http://127.0.0.1:3001/api'

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')

const getEnvApiBaseUrl = (): string => {
	try {
		const envBaseUrl = import.meta.env?.VITE_API_BASE_URL
		if (typeof envBaseUrl === 'string' && envBaseUrl.trim()) {
			return trimTrailingSlash(envBaseUrl.trim())
		}
	} catch (error) {
		// 忽略环境变量读取失败，使用默认值
	}

	return DEFAULT_API_BASE_URL
}

const getEnvNextApiBaseUrl = (): string => {
	try {
		const envBaseUrl = import.meta.env?.VITE_NEXT_API_BASE_URL
		if (typeof envBaseUrl === 'string' && envBaseUrl.trim()) {
			return trimTrailingSlash(envBaseUrl.trim())
		}
	} catch (error) {
		// 未配置时保持旧接口链路，不影响其他尚未迁移的入口
	}

	return ''
}

export const API_BASE_URL = getEnvApiBaseUrl()
/** 可选的新后端基地址，仅供已完成契约适配的业务入口使用。 */
export const NEXT_API_BASE_URL = getEnvNextApiBaseUrl()

export default API_BASE_URL
