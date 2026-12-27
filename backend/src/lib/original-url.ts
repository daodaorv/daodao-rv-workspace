import { z } from 'zod'

// 与原有 URL 构造器校验一致，保留输入文本，避免标准化影响资源比对。
export const originalUrlSchema = z.string().refine(value => URL.canParse(value), '网址格式不正确')
