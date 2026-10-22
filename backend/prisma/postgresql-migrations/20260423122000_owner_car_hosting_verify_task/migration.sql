-- Allow fulfillment tasks to represent either order fulfillment or owner-car hosting verification.
ALTER TABLE "FulfillmentTask"
  ADD COLUMN "hostingOwnerCarApplicationId" TEXT;

ALTER TABLE "FulfillmentTask"
  ALTER COLUMN "orderId" DROP NOT NULL;

CREATE INDEX "FulfillmentTask_hostingOwnerCarApplicationId_taskType_idx"
  ON "FulfillmentTask"("hostingOwnerCarApplicationId", "taskType");

ALTER TABLE "FulfillmentTask"
  ADD CONSTRAINT "FulfillmentTask_hostingOwnerCarApplicationId_fkey"
  FOREIGN KEY ("hostingOwnerCarApplicationId")
  REFERENCES "HostingOwnerCarApplication"("id")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
