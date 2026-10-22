import { nextApiGet } from '@/utils/next-api-routing'
import { request } from '@/utils/request'
import { NEXT_API_BASE_URL } from '@/config/api'
import { normalizeValueFeeOptions, type CustomerValueFeeOption } from '@/utils/value-fee-contract'

export interface NextValueFee {
  id: string | number
  feeId?: string | number
  code: string
  feeType: string
  name: string
  pricingUnit: string
  price?: number
  version?: number
  required?: boolean
  defaultSelected?: boolean
  description?: string | null
  unitLabel?: string | null
}

export const getNextValueFees = (feeType: string) =>
  nextApiGet<NextValueFee[]>('/v1/value-fees', { feeType })

export { normalizeValueFeeOptions }
export type { CustomerValueFeeOption }

/** 获取客户订单可选费用。NEXT 与旧端点保持同一路径语义，响应统一成目录选项。 */
export function getCustomerValueFees(businessLine: string, scene = 'rental', context: Record<string, string | undefined> = {}) {
  const query = { businessLine, scene, ...context }
  const call = NEXT_API_BASE_URL
    ? nextApiGet<{ items?: Array<Record<string, unknown>> }>('/v1/value-fees/options', query)
    : request<{ items?: Array<Record<string, unknown>> }>({ url: '/v1/value-fees/options', method: 'GET', data: query })
  return call.then((response) => ({ ...response, data: normalizeValueFeeOptions(Array.isArray(response.data) ? response.data : response.data?.items ?? []) }))
}
