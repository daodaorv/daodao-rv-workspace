ALTER TABLE "SalesLead" ADD COLUMN "assigneeId" TEXT;
ALTER TABLE "SalesLead" ADD CONSTRAINT "SalesLead_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT;
ALTER TABLE "SalesLead" ADD CONSTRAINT "SalesLead_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Account"("id") ON DELETE RESTRICT;
ALTER TABLE "SalesLead" ADD CONSTRAINT "SalesLead_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "SalesListing"("id") ON DELETE RESTRICT;
CREATE INDEX "SalesLead_assigneeId_status_idx" ON "SalesLead"("assigneeId", "status");
