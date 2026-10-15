ALTER TABLE "Store"
  ADD COLUMN "ownerPartnerId" TEXT,
  ADD COLUMN "supportsCrossStoreReturn" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Store"
  ADD CONSTRAINT "Store_ownerPartnerId_fkey"
  FOREIGN KEY ("ownerPartnerId") REFERENCES "CooperationPartner"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Store_ownerPartnerId_idx" ON "Store"("ownerPartnerId");
CREATE INDEX "Store_supportsCrossStoreReturn_status_idx" ON "Store"("supportsCrossStoreReturn", "status");
