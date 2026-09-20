-- CreateTable
CREATE TABLE "DistributionChannelCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "basisPoints" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DistributionChannelCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DistributionChannelCode_code_key" ON "DistributionChannelCode"("code");

-- CreateIndex
CREATE INDEX "DistributionChannelCode_partnerId_status_idx" ON "DistributionChannelCode"("partnerId", "status");

-- AddForeignKey
ALTER TABLE "DistributionChannelCode" ADD CONSTRAINT "DistributionChannelCode_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "CooperationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
