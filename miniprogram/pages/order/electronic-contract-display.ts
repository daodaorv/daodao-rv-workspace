const statusText = new Map([
  ['draft', '准备中'], ['sending', '发起中'], ['uncertain', '签署发起结果待核实'],
  ['pending', '待签署'], ['signed', '已签署'], ['preserved', '已保全'],
  ['refused', '已拒签'], ['voided', '已作废']
])

export function describeElectronicContract(contract: { status: string; archiveStatus?: string }) {
  return {
    status: statusText.get(contract.status) ?? '待核实',
    warning: contract.archiveStatus === 'failed' ? '签署归档失败，请联系工作人员核实' : '',
    canSign: contract.status === 'pending'
  }
}
