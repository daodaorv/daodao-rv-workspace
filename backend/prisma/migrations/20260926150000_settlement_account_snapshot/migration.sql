ALTER TABLE "CommissionSettlementBatch" ADD COLUMN "settlementAccountId" TEXT;
ALTER TABLE "SettlementBatch" ADD COLUMN "settlementAccountId" TEXT;

CREATE INDEX "CommissionSettlementBatch_settlementAccountId_idx" ON "CommissionSettlementBatch"("settlementAccountId");
CREATE INDEX "SettlementBatch_settlementAccountId_idx" ON "SettlementBatch"("settlementAccountId");

ALTER TABLE "CommissionSettlementBatch" ADD CONSTRAINT "CommissionSettlementBatch_settlementAccountId_fkey" FOREIGN KEY ("settlementAccountId") REFERENCES "CooperationSettlementAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_settlementAccountId_fkey" FOREIGN KEY ("settlementAccountId") REFERENCES "CooperationSettlementAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
