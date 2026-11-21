export interface TransferRecipient {
  enabled: boolean
  bankAccountName: string
  bankAccountNo: string
  bankName: string
}

export function normalizeTransferRecipient(value: unknown): TransferRecipient {
  const disabled = { enabled: false, bankAccountName: '', bankAccountNo: '', bankName: '' }
  if (!value || typeof value !== 'object') return disabled
  const candidate = value as Partial<TransferRecipient>
  if (candidate.enabled !== true) return disabled
  const text = (field: unknown) => typeof field === 'string' ? field.trim() : ''
  const bankAccountName = text(candidate.bankAccountName)
  const bankAccountNo = text(candidate.bankAccountNo)
  const bankName = text(candidate.bankName)
  if (!bankAccountName || !bankAccountNo || !bankName) return disabled
  return { enabled: true, bankAccountName, bankAccountNo, bankName }
}
