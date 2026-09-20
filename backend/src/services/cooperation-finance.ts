export function cooperationBillTotals(bill:{grossCents:number;paidCents:number;waivedCents:number;disputed:boolean;refundedCents:number;reversedReceiptCents:number;reversedWaiverCents:number}) {
  const netPaidCents=bill.paidCents-bill.refundedCents-bill.reversedReceiptCents
  const netWaivedCents=bill.waivedCents-bill.reversedWaiverCents
  const outstandingCents=bill.grossCents-netWaivedCents-netPaidCents
  const status=bill.disputed?'disputed':outstandingCents>0?(netPaidCents>0?'partial':'unpaid'):netPaidCents>0?'paid':'no_payment_due'
  return {netPaidCents,netWaivedCents,outstandingCents,status}
}
