const labels = {
  renewal: new Map([['pending', '待审核'], ['submitted', '待审核'], ['pending_review', '待审核'], ['pending_payment', '待支付'], ['paid', '已支付'], ['approved', '已通过'], ['rejected', '已驳回'], ['cancelled', '已取消'], ['expired', '已过期']]),
  incident: new Map([['reported', '已申报'], ['processing', '处理中'], ['resolved', '已处理'], ['closed', '已关闭'], ['rejected', '已驳回'], ['cancelled', '已取消']]),
  expense: new Map([['pending', '待审核'], ['approved', '已通过'], ['rejected', '已驳回']]),
  resolution: new Map([['draft', '草稿'], ['confirmed', '已确认'], ['settled', '已结清'], ['cancelled', '已取消']]),
  vendor_settlement: new Map([['pending', '待确认'], ['confirmed', '已确认'], ['paid', '已付款'], ['cancelled', '已取消']]),
  reportType: new Map([['accident', '事故'], ['breakdown', '故障'], ['rescue', '救援'], ['violation', '违章'], ['dispute', '争议'], ['unknown', '未分类']]),
  expenseType: new Map([['repair_invoice', '维修发票'], ['repair_quote', '维修报价'], ['cleaning_invoice', '清洁发票'], ['inspection_report', '巡检报告'], ['other', '其他']]),
  taxValidation: new Map([['unchecked', '未校验'], ['valid', '校验通过'], ['invalid', '校验未通过'], ['not_applicable', '不适用']]),
  paymentMethod: new Map([['bank_transfer', '银行转账'], ['wechat_pay', '微信支付'], ['alipay', '支付宝'], ['cash', '现金'], ['other', '其他']])
}

export function getAftersaleLabel(kind: keyof typeof labels, value?: string | null) {
  const code = value?.trim().toLowerCase()
  return code ? labels[kind].get(code) ?? '待核查' : '—'
}
