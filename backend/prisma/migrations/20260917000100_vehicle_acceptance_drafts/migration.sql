CREATE TABLE "VehicleAcceptance" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "content" JSONB NOT NULL,
    "contentHash" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VehicleAcceptance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VehicleAcceptance_version_positive" CHECK ("version" > 0),
    CONSTRAINT "VehicleAcceptance_status_valid" CHECK ("status" IN ('draft', 'awaiting_signatures', 'completed', 'voided'))
);
CREATE TABLE "VehicleAcceptanceRevision" (
    "id" TEXT NOT NULL,
    "acceptanceId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "contentHash" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VehicleAcceptanceRevision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VehicleAcceptanceRevision_version_positive" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "VehicleAcceptance_taskId_key" ON "VehicleAcceptance"("taskId");
CREATE INDEX "VehicleAcceptance_status_updatedAt_idx" ON "VehicleAcceptance"("status", "updatedAt");
CREATE UNIQUE INDEX "VehicleAcceptanceRevision_acceptanceId_version_key" ON "VehicleAcceptanceRevision"("acceptanceId", "version");
ALTER TABLE "VehicleAcceptance" ADD CONSTRAINT "VehicleAcceptance_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "FulfillmentTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VehicleAcceptanceRevision" ADD CONSTRAINT "VehicleAcceptanceRevision_acceptanceId_fkey" FOREIGN KEY ("acceptanceId") REFERENCES "VehicleAcceptance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
