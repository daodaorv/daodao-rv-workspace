const labels = new Map(Object.entries({
  master: { draft: '草稿', pending: '待处理', quoted: '已报价', pending_payment: '待支付', paid: '已支付', partially_fulfilled: '部分履约', fulfilled: '已履约', settled: '已结算', cancelled: '已取消', refunded: '已退款' },
  credit: { not_required: '无需授信', pending: '待审批', ready: '资料已就绪', blocked: '授信受阻', approved: '已批准', rejected: '已拒绝' },
  contract: { pending: '待签署', signed: '已签署', not_required: '无需签署', blocked: '暂不可签署', ready: '可签署' },
  payment: { pending: '待支付', unpaid: '待支付', proof_pending: '对公凭证待审核', paid: '已支付', refunded: '已退款' },
  invoice: { pending: '待开票', issued: '已开票', not_required: '无需开票', blocked: '暂不可开票', ready: '可开票' },
  subOrder: { pending: '待处理', ready: '待履约', fulfilled: '已履约', suspended: '已暂停', cancelled: '已取消', refunded: '已退款' },
  inventory: { pending: '待确认库存', confirmed: '库存已确认', rejected: '库存未通过' },
  guarantee: { held: '已冻结', settled: '已结清', pending: '待支付', frozen: '已冻结', partially_deducted: '部分扣减', deducted: '已扣减', released: '已释放' }
}).map(([category, values]) => [category, new Map(Object.entries(values))]))

export const enterpriseMasterStatusOptions = [{ value: '', label: '全部状态' }, ...Array.from(labels.get('master'), ([value, label]) => ({ value, label }))]

export function enterpriseRentalStatusLabel(category, value) {
  return labels.get(category)?.get(typeof value === 'string' ? value.trim().toLowerCase() : '') ?? '状态待核查'
}

export function enterpriseGuaranteeTypeLabel(value) {
  if (value === 'vehicle') return '车辆保证金'
  if (value === 'traffic') return '违章保证金'
  return '保证金类型待核查'
}
