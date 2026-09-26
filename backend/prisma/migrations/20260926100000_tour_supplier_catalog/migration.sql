CREATE TABLE "CooperationSupplierProduct" (
  "id" TEXT NOT NULL,
  "partnerId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "serviceType" TEXT NOT NULL,
  "businessType" TEXT NOT NULL,
  "pricingUnit" TEXT NOT NULL,
  "adultCostCents" INTEGER NOT NULL DEFAULT 0,
  "childCostCents" INTEGER NOT NULL DEFAULT 0,
  "fixedCostCents" INTEGER NOT NULL DEFAULT 0,
  "settlementMethod" TEXT NOT NULL DEFAULT 'offline_bank_transfer',
  "assetIds" JSONB NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'active',
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CooperationSupplierProduct_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CooperationSupplierProduct_partnerId_code_key" ON "CooperationSupplierProduct"("partnerId", "code");
CREATE INDEX "CooperationSupplierProduct_businessType_serviceType_status_idx" ON "CooperationSupplierProduct"("businessType", "serviceType", "status");
CREATE INDEX "CooperationSupplierProduct_partnerId_status_idx" ON "CooperationSupplierProduct"("partnerId", "status");
ALTER TABLE "CooperationSupplierProduct" ADD CONSTRAINT "CooperationSupplierProduct_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "TourSupplierLine" (
  "id" TEXT NOT NULL,
  "tourId" TEXT NOT NULL,
  "supplierProductId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "costRule" JSONB NOT NULL DEFAULT '{}',
  "basisPoints" INTEGER,
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TourSupplierLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TourSupplierLine_tourId_supplierProductId_role_key" ON "TourSupplierLine"("tourId", "supplierProductId", "role");
CREATE INDEX "TourSupplierLine_tourId_status_idx" ON "TourSupplierLine"("tourId", "status");
CREATE INDEX "TourSupplierLine_supplierProductId_status_idx" ON "TourSupplierLine"("supplierProductId", "status");
ALTER TABLE "TourSupplierLine" ADD CONSTRAINT "TourSupplierLine_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TourSupplierLine" ADD CONSTRAINT "TourSupplierLine_supplierProductId_fkey" FOREIGN KEY ("supplierProductId") REFERENCES "CooperationSupplierProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
