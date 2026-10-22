-- CreateTable
CREATE TABLE "HostingOwnerCarApplication" (
    "id" TEXT NOT NULL,
    "applicationNo" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "licenseImage" TEXT NOT NULL,
    "photos" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostingOwnerCarApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HostingOwnerCarApplication_applicationNo_key" ON "HostingOwnerCarApplication"("applicationNo");

-- CreateIndex
CREATE INDEX "HostingOwnerCarApplication_accountId_createdAt_idx" ON "HostingOwnerCarApplication"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "HostingOwnerCarApplication_cityId_createdAt_idx" ON "HostingOwnerCarApplication"("cityId", "createdAt");

-- CreateIndex
CREATE INDEX "HostingOwnerCarApplication_storeId_createdAt_idx" ON "HostingOwnerCarApplication"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "HostingOwnerCarApplication_status_createdAt_idx" ON "HostingOwnerCarApplication"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "HostingOwnerCarApplication" ADD CONSTRAINT "HostingOwnerCarApplication_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostingOwnerCarApplication" ADD CONSTRAINT "HostingOwnerCarApplication_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostingOwnerCarApplication" ADD CONSTRAINT "HostingOwnerCarApplication_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostingOwnerCarApplication" ADD CONSTRAINT "HostingOwnerCarApplication_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
