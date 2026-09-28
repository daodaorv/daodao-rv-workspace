CREATE TABLE "TourFeeCatalogItem" (
  "id" TEXT NOT NULL,
  "tourId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "feeType" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "pricingUnit" TEXT NOT NULL,
  "priceCents" INTEGER NOT NULL,
  "supplierProductId" TEXT,
  "excludeFromCommission" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'active',
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TourFeeCatalogItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TourFeeCatalogItem_tourId_code_key" ON "TourFeeCatalogItem"("tourId", "code");
CREATE INDEX "TourFeeCatalogItem_tourId_feeType_status_idx" ON "TourFeeCatalogItem"("tourId", "feeType", "status");
CREATE INDEX "TourFeeCatalogItem_supplierProductId_status_idx" ON "TourFeeCatalogItem"("supplierProductId", "status");
ALTER TABLE "TourFeeCatalogItem" ADD CONSTRAINT "TourFeeCatalogItem_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TourFeeCatalogItem" ADD CONSTRAINT "TourFeeCatalogItem_supplierProductId_fkey" FOREIGN KEY ("supplierProductId") REFERENCES "CooperationSupplierProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
