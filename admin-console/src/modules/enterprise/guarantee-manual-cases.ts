import type { GuaranteeManualCase, GuaranteeLedger } from '@/api/enterprise-guarantee'
import { money } from '../../../../mobile-admin/utils/enterprise-guarantee'
import { enterpriseGuaranteeTypeLabel } from '../../../../mobile-admin/utils/enterprise-rental-labels.mjs'

export function manualCases(records: GuaranteeManualCase[] | undefined, subOrders: Array<{ id: string; subOrderNo: string }>) {
  if (!Array.isArray(records)) return []
  return records.filter(row => row?.id && ['deduct', 'evidence'].includes(row.action)).map(row => {
    const fields = row.payload && typeof row.payload === 'object' ? row.payload as Record<string, unknown> : {}
    const reason = typeof fields.reason === 'string' ? fields.reason.trim() : ''
    const recordNo = typeof fields.recordNo === 'string' ? fields.recordNo.trim() : ''
    const timestamp = Date.parse(row.createdAt)
    const deduction = row.action === 'deduct'
    return {
      id: row.id,
      label: deduction ? '扣罚追踪' : '凭证追踪',
      subOrder: subOrders.find(sub => sub.id === row.subOrderId)?.subOrderNo || row.subOrderId || '待核查',
      time: Number.isFinite(timestamp) ? new Date(timestamp + 28800000).toISOString().slice(0, 16).replace('T', ' ') : '时间待核查',
      summary: deduction
        ? `申请扣罚 ${typeof fields.amount === 'number' ? money(fields.amount) : '金额待核查'} · ${reason || '请核查超池记录'}`
        : `${enterpriseGuaranteeTypeLabel(fields.guaranteeType)} · ${recordNo ? '凭证编号 ' + recordNo : '请核查迟报或缺证记录'}`
    }
  })
}

export function registrationNotice(pool: GuaranteeLedger, amount: number | null) {
  if (pool.status === 'settled') return '结清后迟报将转人工追踪，不会直接扣款。'
  const balance = pool.remainingAmount
  if (balance == null || !Number.isSafeInteger(balance) || balance < 0) return '余额待核查，申请将转人工追踪，不会直接扣款。'
  return amount !== null && amount > balance ? '超池申请将转人工追踪，不会直接扣款。' : ''
}
