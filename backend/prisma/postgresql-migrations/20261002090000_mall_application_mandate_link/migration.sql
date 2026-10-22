ALTER TABLE "ConsignmentMandate" ADD COLUMN "applicationId" TEXT;
CREATE UNIQUE INDEX "ConsignmentMandate_applicationId_key" ON "ConsignmentMandate"("applicationId");
ALTER TABLE "ConsignmentMandate" ADD CONSTRAINT "ConsignmentMandate_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "VehicleSaleApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
