CREATE TABLE "HostingVehicleBinding" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "sourceType" TEXT NOT NULL,
  "plateNumber" TEXT NOT NULL,
  "location" TEXT,
  "insuranceStatus" TEXT,
  "nextMaintenanceAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "HostingVehicleBinding_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HostingSelfUseRequest" (
  "id" TEXT NOT NULL,
  "applicationNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "bindingId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "pickupStoreId" TEXT NOT NULL,
  "returnStoreId" TEXT NOT NULL,
  "pickupTime" TIMESTAMP(3) NOT NULL,
  "returnTime" TIMESTAMP(3) NOT NULL,
  "insurancePlan" TEXT,
  "differentLocation" BOOLEAN NOT NULL DEFAULT false,
  "serviceFee" INTEGER NOT NULL DEFAULT 0,
  "insuranceFee" INTEGER NOT NULL DEFAULT 0,
  "crossCityFee" INTEGER NOT NULL DEFAULT 0,
  "totalFee" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "reviewRemark" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "orderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "HostingSelfUseRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HostingVehicleBinding_accountId_vehicleId_key"
  ON "HostingVehicleBinding"("accountId", "vehicleId");

CREATE INDEX "HostingVehicleBinding_accountId_status_createdAt_idx"
  ON "HostingVehicleBinding"("accountId", "status", "createdAt");

CREATE INDEX "HostingVehicleBinding_vehicleId_createdAt_idx"
  ON "HostingVehicleBinding"("vehicleId", "createdAt");

CREATE UNIQUE INDEX "HostingSelfUseRequest_applicationNo_key"
  ON "HostingSelfUseRequest"("applicationNo");

CREATE UNIQUE INDEX "HostingSelfUseRequest_orderId_key"
  ON "HostingSelfUseRequest"("orderId");

CREATE INDEX "HostingSelfUseRequest_accountId_createdAt_idx"
  ON "HostingSelfUseRequest"("accountId", "createdAt");

CREATE INDEX "HostingSelfUseRequest_bindingId_createdAt_idx"
  ON "HostingSelfUseRequest"("bindingId", "createdAt");

CREATE INDEX "HostingSelfUseRequest_vehicleId_createdAt_idx"
  ON "HostingSelfUseRequest"("vehicleId", "createdAt");

CREATE INDEX "HostingSelfUseRequest_status_createdAt_idx"
  ON "HostingSelfUseRequest"("status", "createdAt");

CREATE INDEX "HostingSelfUseRequest_pickupStoreId_createdAt_idx"
  ON "HostingSelfUseRequest"("pickupStoreId", "createdAt");

CREATE INDEX "HostingSelfUseRequest_returnStoreId_createdAt_idx"
  ON "HostingSelfUseRequest"("returnStoreId", "createdAt");

ALTER TABLE "HostingVehicleBinding"
  ADD CONSTRAINT "HostingVehicleBinding_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HostingVehicleBinding"
  ADD CONSTRAINT "HostingVehicleBinding_vehicleId_fkey"
  FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_bindingId_fkey"
  FOREIGN KEY ("bindingId") REFERENCES "HostingVehicleBinding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_vehicleId_fkey"
  FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_pickupStoreId_fkey"
  FOREIGN KEY ("pickupStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_returnStoreId_fkey"
  FOREIGN KEY ("returnStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "HostingSelfUseRequest"
  ADD CONSTRAINT "HostingSelfUseRequest_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
