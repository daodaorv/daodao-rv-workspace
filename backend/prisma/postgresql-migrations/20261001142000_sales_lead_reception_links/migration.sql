ALTER TABLE "SalesLead" ADD COLUMN "customerIdentityId" TEXT, ADD COLUMN "inquiryId" TEXT;
CREATE UNIQUE INDEX "SalesLead_inquiryId_key" ON "SalesLead"("inquiryId");
ALTER TABLE "SalesLead" ADD CONSTRAINT "SalesLead_customerIdentityId_fkey" FOREIGN KEY ("customerIdentityId") REFERENCES "CustomerIdentity"("id") ON DELETE RESTRICT;
ALTER TABLE "SalesLead" ADD CONSTRAINT "SalesLead_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE RESTRICT;
