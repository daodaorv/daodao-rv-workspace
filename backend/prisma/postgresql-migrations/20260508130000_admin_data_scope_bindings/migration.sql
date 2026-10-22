ALTER TABLE "Account"
  ADD COLUMN "adminStoreId" TEXT,
  ADD COLUMN "adminOrganizationId" TEXT;

CREATE INDEX "Account_adminStoreId_idx"
  ON "Account"("adminStoreId");

CREATE INDEX "Account_adminOrganizationId_idx"
  ON "Account"("adminOrganizationId");

ALTER TABLE "Account"
  ADD CONSTRAINT "Account_adminStoreId_fkey"
  FOREIGN KEY ("adminStoreId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;