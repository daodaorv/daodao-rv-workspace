ALTER TABLE "CooperationServiceOrder"
  ADD COLUMN "handoverAmountCents" INTEGER,
  ADD COLUMN "handoverChargedAt" TIMESTAMP(3);

ALTER TABLE "CooperationServiceOrder" ADD CONSTRAINT "CooperationServiceOrder_handover_charge_check"
CHECK (("handoverAmountCents" IS NULL AND "handoverChargedAt" IS NULL)
  OR ("handoverAmountCents" IS NOT NULL AND "handoverAmountCents" = 37500 AND "handoverChargedAt" IS NOT NULL
    AND "status" = 'completed' AND "services" @> '["pickup","return"]'::jsonb));
