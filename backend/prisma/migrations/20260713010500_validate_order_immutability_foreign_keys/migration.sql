BEGIN;

-- VALIDATE CONSTRAINT uses locks compatible with normal row reads and writes.
-- A short lock timeout avoids waiting indefinitely behind concurrent DDL. Keeping
-- all validations in one transaction makes failure atomic and the migration retryable.
SET LOCAL lock_timeout = '5s';

ALTER TABLE "Order"
  VALIDATE CONSTRAINT "Order_accountId_fkey";

ALTER TABLE "HostingSelfUseRequest"
  VALIDATE CONSTRAINT "HostingSelfUseRequest_orderId_fkey";

ALTER TABLE "OrderStatusLog"
  VALIDATE CONSTRAINT "OrderStatusLog_orderId_fkey";

ALTER TABLE "OrderExtensionRequest"
  VALIDATE CONSTRAINT "OrderExtensionRequest_orderId_fkey";

ALTER TABLE "OrderIncidentReport"
  VALIDATE CONSTRAINT "OrderIncidentReport_orderId_fkey";

ALTER TABLE "OrderIncidentResolutionLedger"
  VALIDATE CONSTRAINT "OrderIncidentResolutionLedger_orderId_fkey";

ALTER TABLE "Payment"
  VALIDATE CONSTRAINT "Payment_orderId_fkey";

ALTER TABLE "OrderIncidentExpenseReview"
  VALIDATE CONSTRAINT "OrderIncidentExpenseReview_orderId_fkey";

ALTER TABLE "OrderIncidentVendorSettlementLedger"
  VALIDATE CONSTRAINT "OrderIncidentVendorSettlementLedger_orderId_fkey";

ALTER TABLE "PaymentRefund"
  VALIDATE CONSTRAINT "PaymentRefund_orderId_fkey";

ALTER TABLE "OrderGuaranteeLedger"
  VALIDATE CONSTRAINT "OrderGuaranteeLedger_orderId_fkey";

ALTER TABLE "FulfillmentTask"
  VALIDATE CONSTRAINT "FulfillmentTask_orderId_fkey";

COMMIT;
