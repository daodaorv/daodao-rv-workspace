export const businessLabels = { rental: '租车', campsite: '营地', tour: '旅游', cooperation: '合作车辆', hosting: '托管' }
export const types = { basic_service: '门店服务', protection_service: '保障服务', value_added_service: '增值服务', other_service: '其他服务' }
export const units = { per_order: '元/单', per_day: '元/日', per_km: '元/公里', per_person: '元/人', fixed: '元/次' }
export const scopeLabels = { platform: '全平台', store: '指定门店', resource: '指定资源' }
export const quantityLabels = { '': '无', item: '件', set: '套' }

export function feeDraft(row, storeId = '') {
  const scope = row?.scope || {}
  return {
    name: row?.name || '', businessLine: row?.businessLine || 'rental', feeType: row?.feeType ?? 'value_added_service',
    pricingUnit: row?.pricingUnit || 'per_order', priceYuan: row ? (row.priceCents / 100).toFixed(2) : '',
    maxDays: row?.maxDays ?? '', quantityUnit: row?.quantityUnit || '', maxQuantity: row?.maxQuantity ?? '',
    excludeFromCommission: row?.excludeFromCommission ?? false, required: row?.required ?? false,
    defaultSelected: row?.defaultSelected ?? false, description: row?.description || '', sort: row?.sort ?? 0,
    scopeType: row?.scopeType || (storeId ? 'store' : 'platform'), storeIds: (scope.storeIds || (storeId ? [storeId] : [])).join('，'),
    resourceType: scope.resourceType || '', resourceIds: (scope.resourceIds || (scope.resourceId ? [scope.resourceId] : [])).join('，'),
  }
}

function identifiers(value) {
  return [...new Set(value.split(/[,，\n]/).map(id => id.trim()).filter(Boolean))]
}

function optionalCount(value, limit, label) {
  if (value === '' || value == null) return null
  const count = Number(value)
  if (!Number.isInteger(count) || count < 1 || count > limit) throw new Error(`${label}须为 1 至 ${limit} 的整数`)
  return count
}

export function feePayload(draft, row) {
  const name = draft.name.trim()
  if (!name || !draft.feeType) throw new Error('请填写费用名称并选择费用类型')
  const price = String(draft.priceYuan).trim()
  if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) > 21474836.47) throw new Error('请输入有效金额，最多保留两位小数')
  let scope = {}
  if (draft.scopeType === 'store') {
    scope = { storeIds: identifiers(draft.storeIds) }
    if (!scope.storeIds.length) throw new Error('请至少选择一个适用门店')
  } else if (draft.scopeType === 'resource') {
    scope = { resourceType: draft.resourceType.trim(), resourceIds: identifiers(draft.resourceIds) }
    if (!scope.resourceType || !scope.resourceIds.length) throw new Error('请填写资源类型和适用资源编号')
  }
  const rental = draft.businessLine === 'rental'
  const quantityUnit = rental && draft.quantityUnit ? draft.quantityUnit : null
  return {
    name, businessLine: draft.businessLine, feeType: draft.feeType, pricingUnit: draft.pricingUnit,
    priceCents: Math.round(Number(price) * 100), maxDays: draft.pricingUnit === 'per_day' ? optionalCount(draft.maxDays, 365, '收费封顶天数') : null,
    scopeType: draft.scopeType, scope, quantityUnit,
    maxQuantity: quantityUnit && draft.pricingUnit !== 'per_order' ? optionalCount(draft.maxQuantity, 1000, '单笔数量上限') : null,
    excludeFromCommission: rental ? draft.excludeFromCommission : null, required: draft.required, defaultSelected: draft.defaultSelected,
    ...(row?.descriptionContent ? {} : { description: draft.description.trim() }),
    sort: draft.sort, ...(row ? { version: row.version } : {}),
  }
}
