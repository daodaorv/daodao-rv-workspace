ALTER TABLE "CooperationBill"
 ADD COLUMN "refundedCents" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "reversedReceiptCents" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "reversedWaiverCents" INTEGER NOT NULL DEFAULT 0,
 DROP CONSTRAINT "CooperationBill_balances_check";
ALTER TABLE "CooperationBill" ADD CONSTRAINT "CooperationBill_balances_check" CHECK (
 "grossCents">=0 AND "paidCents">=0 AND "waivedCents">=0 AND "version">0
 AND "refundedCents">=0 AND "reversedReceiptCents">=0 AND "reversedWaiverCents">=0
 AND "paidCents"::bigint-"refundedCents"-"reversedReceiptCents">=0
 AND "waivedCents">="reversedWaiverCents"
 AND "paidCents"::bigint-"refundedCents"-"reversedReceiptCents"+"waivedCents"-"reversedWaiverCents"<="grossCents"
);
ALTER TABLE "CooperationBillRequest" ADD COLUMN "sourceRequestId" TEXT,
 ADD CONSTRAINT "CooperationBillRequest_sourceRequestId_fkey" FOREIGN KEY ("sourceRequestId") REFERENCES "CooperationBillRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 DROP CONSTRAINT "CooperationBillRequest_fields_check";
CREATE INDEX "CooperationBillRequest_sourceRequestId_idx" ON "CooperationBillRequest"("sourceRequestId");
ALTER TABLE "CooperationBillRequest" ADD CONSTRAINT "CooperationBillRequest_fields_check" CHECK (
 "kind" IN ('receipt','waiver','refund','receipt_reversal','waiver_reversal') AND "amountCents">0 AND "status" IN ('pending','approved','rejected')
 AND (("kind" IN ('receipt','refund') AND "receiptReference" IS NOT NULL AND "receivedAt" IS NOT NULL) OR ("kind" IN ('waiver','receipt_reversal','waiver_reversal') AND "receiptReference" IS NULL AND "receivedAt" IS NULL))
 AND (("kind" IN ('receipt','waiver') AND "sourceRequestId" IS NULL) OR ("kind" IN ('refund','receipt_reversal','waiver_reversal') AND "sourceRequestId" IS NOT NULL AND "sourceRequestId"<>"id"))
 AND (("status"='pending' AND "reviewedById" IS NULL AND "reviewedAt" IS NULL) OR ("status"<>'pending' AND "reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "reviewedById"<>"submittedById"))
);
-- Receipt and refund references each have their own direction namespace.
CREATE UNIQUE INDEX "CooperationBillRequest_active_refund_ref_key" ON "CooperationBillRequest"("receiptReference") WHERE "kind"='refund' AND "status" IN ('pending','approved');
