const DEFAULT_API_BASE_URL = 'http://127.0.0.1:39217/api'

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

export const API_BASE_URL = getEnvApiBaseUrl()

export default API_BASE_URL
