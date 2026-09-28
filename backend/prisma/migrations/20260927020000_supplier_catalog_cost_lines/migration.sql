CREATE TABLE "CampsiteSupplierLine" (
    "id" TEXT NOT NULL,
    "campsiteId" TEXT NOT NULL,
    "supplierProductId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "costRule" JSONB NOT NULL DEFAULT '{}',
    "basisPoints" INTEGER,
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CampsiteSupplierLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CampsiteSupplierLine_campsiteId_supplierProductId_role_key" ON "CampsiteSupplierLine"("campsiteId", "supplierProductId", "role");
CREATE INDEX "CampsiteSupplierLine_campsiteId_status_idx" ON "CampsiteSupplierLine"("campsiteId", "status");
CREATE INDEX "CampsiteSupplierLine_supplierProductId_status_idx" ON "CampsiteSupplierLine"("supplierProductId", "status");
ALTER TABLE "CampsiteSupplierLine" ADD CONSTRAINT "CampsiteSupplierLine_campsiteId_fkey" FOREIGN KEY ("campsiteId") REFERENCES "Campsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampsiteSupplierLine" ADD CONSTRAINT "CampsiteSupplierLine_supplierProductId_fkey" FOREIGN KEY ("supplierProductId") REFERENCES "CooperationSupplierProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
