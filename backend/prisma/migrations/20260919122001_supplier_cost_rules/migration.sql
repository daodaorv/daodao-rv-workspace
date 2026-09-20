-- CreateTable
CREATE TABLE "SupplierCostRule" (
    "id" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "feeType" TEXT NOT NULL,
    "quotedCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierCostRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierCostRule_resourceType_resourceId_status_idx" ON "SupplierCostRule"("resourceType", "resourceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierCostRule_resourceType_resourceId_supplierId_feeType_key" ON "SupplierCostRule"("resourceType", "resourceId", "supplierId", "feeType");
