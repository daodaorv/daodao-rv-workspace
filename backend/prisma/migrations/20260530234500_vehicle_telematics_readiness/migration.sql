ALTER TABLE "Vehicle"
  ADD COLUMN "telematicsProvider" TEXT,
  ADD COLUMN "telematicsDeviceId" TEXT,
  ADD COLUMN "telematicsBindingStatus" TEXT NOT NULL DEFAULT 'unbound',
  ADD COLUMN "telematicsActivatedAt" TIMESTAMP(3),
  ADD COLUMN "telematicsLastEventAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Vehicle_telematicsDeviceId_key" ON "Vehicle"("telematicsDeviceId");
CREATE INDEX "Vehicle_telematicsProvider_telematicsBindingStatus_idx" ON "Vehicle"("telematicsProvider", "telematicsBindingStatus");
CREATE INDEX "Vehicle_telematicsLastEventAt_idx" ON "Vehicle"("telematicsLastEventAt");
