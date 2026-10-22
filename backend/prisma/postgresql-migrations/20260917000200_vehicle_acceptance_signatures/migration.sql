CREATE TABLE "VehicleAcceptanceSignature" (
  "id" TEXT NOT NULL,
  "acceptanceId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "contentHash" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "strokes" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VehicleAcceptanceSignature_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VehicleAcceptanceSignature_role_valid" CHECK ("role" IN ('customer', 'staff')),
  CONSTRAINT "VehicleAcceptanceSignature_version_positive" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "VehicleAcceptanceSignature_acceptanceId_version_role_key" ON "VehicleAcceptanceSignature"("acceptanceId", "version", "role");
ALTER TABLE "VehicleAcceptanceSignature" ADD CONSTRAINT "VehicleAcceptanceSignature_acceptanceId_fkey" FOREIGN KEY ("acceptanceId") REFERENCES "VehicleAcceptance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
