-- CreateTable
CREATE TABLE "SystemConfig" (
    "category" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemConfig_pkey" PRIMARY KEY ("category")
);

-- CreateIndex
CREATE INDEX "SystemConfig_updatedAt_idx" ON "SystemConfig"("updatedAt");
