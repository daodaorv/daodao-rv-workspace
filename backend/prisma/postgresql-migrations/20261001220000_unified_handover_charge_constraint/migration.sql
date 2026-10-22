ALTER TABLE "CooperationServiceOrder"
  DROP CONSTRAINT "CooperationServiceOrder_handover_charge_check";

ALTER TABLE "CooperationServiceOrder"
  ADD CONSTRAINT "CooperationServiceOrder_handover_charge_check"
  CHECK (("handoverAmountCents" IS NULL AND "handoverChargedAt" IS NULL)
    OR ("handoverAmountCents" IS NOT NULL AND "handoverAmountCents" >= 0
      AND "handoverChargedAt" IS NOT NULL AND "status" = 'completed'
      AND ("services" = '["handover"]'::jsonb
        OR (jsonb_array_length("services") = 2 AND "services" @> '["pickup","return"]'::jsonb))));
