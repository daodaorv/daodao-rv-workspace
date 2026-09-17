ALTER TABLE "Store" ADD COLUMN "staticParkingOutdoor" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "staticParkingIndoor" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "StaticParkingApplication" ADD COLUMN "storeId" TEXT, ADD COLUMN "ownerName" TEXT, ADD COLUMN "contactPhone" TEXT, ADD COLUMN "licensePlate" TEXT, ADD COLUMN "vehicleName" TEXT, ADD COLUMN "parkingType" TEXT, ADD COLUMN "assigneeId" TEXT;
ALTER TABLE "StaticParkingApplication" ADD CONSTRAINT "StaticParkingApplication_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "StaticParkingVehicle" (
 "id" TEXT PRIMARY KEY, "applicationId" TEXT NOT NULL UNIQUE REFERENCES "StaticParkingApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "vin" TEXT NOT NULL, "licensePlate" TEXT NOT NULL, "vehicleName" TEXT NOT NULL, "mileage" INTEGER NOT NULL CHECK ("mileage" >= 0),
 "status" TEXT NOT NULL DEFAULT 'parked', "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "checkedOutAt" TIMESTAMP(3), "inspectorId" TEXT NOT NULL
);
CREATE UNIQUE INDEX "StaticParkingVehicle_parked_vin" ON "StaticParkingVehicle"("vin") WHERE "status" = 'parked';
CREATE UNIQUE INDEX "StaticParkingVehicle_parked_plate" ON "StaticParkingVehicle"("licensePlate") WHERE "status" = 'parked';
CREATE INDEX "StaticParkingVehicle_status_checkedInAt_idx" ON "StaticParkingVehicle"("status", "checkedInAt");
CREATE TABLE "StaticParkingRecord" (
 "id" TEXT PRIMARY KEY, "vehicleId" TEXT NOT NULL REFERENCES "StaticParkingVehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "kind" TEXT NOT NULL, "category" TEXT NOT NULL, "description" TEXT NOT NULL, "occurredAt" TIMESTAMP(3) NOT NULL, "media" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'completed', "authorId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StaticParkingRecord_vehicleId_occurredAt_idx" ON "StaticParkingRecord"("vehicleId", "occurredAt");
CREATE TABLE "StaticParkingRecordUpdate" (
 "id" TEXT PRIMARY KEY, "recordId" TEXT NOT NULL REFERENCES "StaticParkingRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "status" TEXT NOT NULL, "description" TEXT NOT NULL, "media" JSONB NOT NULL, "authorId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StaticParkingRecordUpdate_recordId_createdAt_idx" ON "StaticParkingRecordUpdate"("recordId", "createdAt");
