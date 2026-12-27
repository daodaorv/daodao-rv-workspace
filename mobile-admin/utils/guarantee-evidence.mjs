export function evidenceRestriction(sub) {
  if (sub.status !== 'fulfilled') return '未履约子单不可补录，缺完整取消证据不免验。'
  if (sub.canRecordGuaranteeEvidence !== true || !Array.isArray(sub.evidenceTypes) || !sub.evidenceTypes.some(type => ['vehicle', 'traffic'].includes(type))) {
    return '仅本店有权限的还车门店员工可补录已缴未结清的保证金凭证，跨店不可操作。'
  }
  return ''
}

export function toInstant(value) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(value)) return null
  const timestamp = Date.parse(value.replace(' ', 'T') + ':00+08:00')
  if (!Number.isFinite(timestamp) || new Date(timestamp + 28800000).toISOString().slice(0, 16).replace('T', ' ') !== value) return null
  return new Date(timestamp).toISOString()
}

export function buildEvidence(sub, form) {
  const { guaranteeType, disputesClosed } = form
  if (evidenceRestriction(sub) || !sub.evidenceTypes.includes(guaranteeType) || !['vehicle', 'traffic'].includes(guaranteeType)) throw new Error('请刷新并核对本店凭证权限。')
  const recordNo = form.recordNo.trim()
  const checkedAt = toInstant(form.checkedAt)
  const returnedAt = sub.actualReturnedAt || toInstant(form.returnedAt)
  if (!recordNo || !checkedAt || !returnedAt || typeof disputesClosed !== 'boolean') throw new Error('请填写凭证编号、有效的还车和检查时间，并确认争议状态。')
  if (Date.parse(checkedAt) < Date.parse(returnedAt)) throw new Error('检查时间不得早于还车时间。')
  return { guaranteeType, recordNo, checkedAt, disputesClosed, ...(guaranteeType === 'vehicle' || !sub.actualReturnedAt ? { returnedAt } : {}) }
}
