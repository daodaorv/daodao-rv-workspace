CREATE TABLE "CooperationBill" (
  "id" TEXT PRIMARY KEY, "billNo" TEXT NOT NULL UNIQUE, "serviceId" TEXT NOT NULL UNIQUE,
  "storeId" TEXT NOT NULL, "grossCents" INTEGER NOT NULL, "waivedCents" INTEGER NOT NULL DEFAULT 0,
  "paidCents" INTEGER NOT NULL DEFAULT 0, "version" INTEGER NOT NULL DEFAULT 1,
  "disputed" BOOLEAN NOT NULL DEFAULT false, "disputeReason" TEXT, "snapshot" JSONB NOT NULL,
  "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationBill_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "CooperationServiceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CooperationBill_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CooperationBill_balances_check" CHECK ("grossCents">=0 AND "waivedCents">=0 AND "paidCents">=0 AND "waivedCents"<= "grossCents" AND "paidCents" <= "grossCents"-"waivedCents" AND "version">0)
);
CREATE INDEX "CooperationBill_storeId_createdAt_idx" ON "CooperationBill"("storeId","createdAt");
CREATE TABLE "CooperationBillRequest" (
  "id" TEXT PRIMARY KEY, "billId" TEXT NOT NULL, "kind" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending',
  "amountCents" INTEGER NOT NULL, "reason" TEXT NOT NULL, "receiptReference" TEXT, "receivedAt" TIMESTAMP(3),
  "assetIds" JSONB NOT NULL, "submittedById" TEXT NOT NULL, "reviewedById" TEXT, "reviewNote" TEXT, "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CooperationBillRequest_billId_fkey" FOREIGN KEY ("billId") REFERENCES "CooperationBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CooperationBillRequest_fields_check" CHECK ("kind" IN ('receipt','waiver') AND "amountCents">0 AND "status" IN ('pending','approved','rejected')
    AND (("kind"='receipt' AND "receiptReference" IS NOT NULL AND "receivedAt" IS NOT NULL) OR ("kind"='waiver' AND "receiptReference" IS NULL AND "receivedAt" IS NULL))
    AND (("status"='pending' AND "reviewedById" IS NULL AND "reviewedAt" IS NULL) OR ("status"<>'pending' AND "reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "reviewedById"<>"submittedById")))
);
CREATE INDEX "CooperationBillRequest_billId_createdAt_idx" ON "CooperationBillRequest"("billId","createdAt");
CREATE UNIQUE INDEX "CooperationBillRequest_active_receipt_ref_key" ON "CooperationBillRequest"("receiptReference") WHERE "kind"='receipt' AND "status" IN ('pending','approved');
