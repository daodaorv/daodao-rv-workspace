ALTER TABLE "VehicleViewingAppointment" ADD COLUMN "leadId" TEXT;
CREATE INDEX "VehicleViewingAppointment_leadId_idx" ON "VehicleViewingAppointment"("leadId");
ALTER TABLE "VehicleViewingAppointment" ADD CONSTRAINT "VehicleViewingAppointment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "SalesLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
