BEGIN;

SET LOCAL lock_timeout = '5s';

-- Add nullable lifecycle fields without rewriting existing order rows.
ALTER TABLE "Order"
  ADD COLUMN "customerHiddenAt" TIMESTAMP(3),
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archivedById" TEXT,
  ADD COLUMN "archiveReason" TEXT;

-- Replace each relation atomically so a failed migration cannot leave an FK absent.
-- NOT VALID enforces each FK for new writes immediately and defers the existing-row
-- scan to the dedicated validation migration, keeping this lock-heavy transaction short.
ALTER TABLE "Order"
  DROP CONSTRAINT "Order_accountId_fkey",
  ADD CONSTRAINT "Order_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "HostingSelfUseRequest"
  DROP CONSTRAINT "HostingSelfUseRequest_orderId_fkey",
  ADD CONSTRAINT "HostingSelfUseRequest_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderStatusLog"
  DROP CONSTRAINT "OrderStatusLog_orderId_fkey",
  ADD CONSTRAINT "OrderStatusLog_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderExtensionRequest"
  DROP CONSTRAINT "OrderExtensionRequest_orderId_fkey",
  ADD CONSTRAINT "OrderExtensionRequest_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderIncidentReport"
  DROP CONSTRAINT "OrderIncidentReport_orderId_fkey",
  ADD CONSTRAINT "OrderIncidentReport_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderIncidentResolutionLedger"
  DROP CONSTRAINT "OrderIncidentResolutionLedger_orderId_fkey",
  ADD CONSTRAINT "OrderIncidentResolutionLedger_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "Payment"
  DROP CONSTRAINT "Payment_orderId_fkey",
  ADD CONSTRAINT "Payment_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderIncidentExpenseReview"
  DROP CONSTRAINT "OrderIncidentExpenseReview_orderId_fkey",
  ADD CONSTRAINT "OrderIncidentExpenseReview_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderIncidentVendorSettlementLedger"
  DROP CONSTRAINT "OrderIncidentVendorSettlementLedger_orderId_fkey",
  ADD CONSTRAINT "OrderIncidentVendorSettlementLedger_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "PaymentRefund"
  DROP CONSTRAINT "PaymentRefund_orderId_fkey",
  ADD CONSTRAINT "PaymentRefund_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "OrderGuaranteeLedger"
  DROP CONSTRAINT "OrderGuaranteeLedger_orderId_fkey",
  ADD CONSTRAINT "OrderGuaranteeLedger_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

ALTER TABLE "FulfillmentTask"
  DROP CONSTRAINT "FulfillmentTask_orderId_fkey",
  ADD CONSTRAINT "FulfillmentTask_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

COMMIT;
