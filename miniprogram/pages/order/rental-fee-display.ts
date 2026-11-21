export const rentalFeeGroupsForDisplay = ['门店服务', '保障服务', '增值服务', '其他服务'] as const

const labels = new Map<string, (typeof rentalFeeGroupsForDisplay)[number]>([
  ['basic_service', '门店服务'], ['protection_service', '保障服务'],
  ['value_added_service', '增值服务'], ['other_service', '其他服务'],
  ...rentalFeeGroupsForDisplay.map(label => [label, label] as const)
] as const)

export function getRentalFeeGroup(value: unknown) {
  const code = typeof value === 'string' ? value.trim() : ''
  return labels.get(code) ?? '其他服务'
}
