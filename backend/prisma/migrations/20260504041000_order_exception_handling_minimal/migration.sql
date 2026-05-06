CREATE TABLE "OrderExtensionRequest" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "extensionNo" TEXT NOT NULL,
  "requestedDays" INTEGER NOT NULL,
  "originalReturnTime" TIMESTAMP(3) NOT NULL,
  "newReturnTime" TIMESTAMP(3) NOT NULL,
  "dailyPrice" INTEGER NOT NULL,
  "totalAmount" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending_payment',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OrderExtensionRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderExtensionRequest_extensionNo_key"
  ON "OrderExtensionRequest"("extensionNo");
CREATE INDEX "OrderExtensionRequest_orderId_createdAt_idx"
  ON "OrderExtensionRequest"("orderId", "createdAt");
CREATE INDEX "OrderExtensionRequest_status_createdAt_idx"
  ON "OrderExtensionRequest"("status", "createdAt");

ALTER TABLE "OrderExtensionRequest"
  ADD CONSTRAINT "OrderExtensionRequest_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OrderIncidentReport" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "reportNo" TEXT NOT NULL,
  "reportType" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "imageUrls" JSONB NOT NULL,
  "contactPhone" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "status" TEXT NOT NULL DEFAULT 'reported',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OrderIncidentReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderIncidentReport_reportNo_key"
  ON "OrderIncidentReport"("reportNo");
CREATE INDEX "OrderIncidentReport_orderId_createdAt_idx"
  ON "OrderIncidentReport"("orderId", "createdAt");
CREATE INDEX "OrderIncidentReport_reportType_status_createdAt_idx"
  ON "OrderIncidentReport"("reportType", "status", "createdAt");

ALTER TABLE "OrderIncidentReport"
  ADD CONSTRAINT "OrderIncidentReport_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;