import { request } from '@/utils/request'

import { normalizeValueFeeOptions, type CustomerValueFeeOption } from '@/utils/value-fee-contract'

export { normalizeValueFeeOptions }
export type { CustomerValueFeeOption }

/** 获取客户订单可选费用，并统一成目录选项。 */
export function getCustomerValueFees(businessLine: string, scene = 'rental', context: Record<string, string | undefined> = {}) {
  const query = { businessLine, scene, ...context }
  const call = request<{ items?: Array<Record<string, unknown>> }>({ url: '/v1/value-fees/options', method: 'GET', data: query })
  return call.then((response) => ({ ...response, data: normalizeValueFeeOptions(Array.isArray(response.data) ? response.data : response.data?.items ?? []) }))
}
