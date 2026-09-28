INSERT INTO "ValueFee" (
  "id", "code", "name", "description", "businessLine", "feeType", "pricingUnit", "priceCents",
  "scopeType", "scope", "required", "defaultSelected", "sourceType", "sourceId", "status", "createdAt", "updatedAt"
)
VALUES
  ('fee_rental_insurance_basic', 'rental-insurance-basic', '基础险', '原租车基础保险档位', 'rental', 'insurance', 'per_day', 5000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'rental.insurance.basic', 'active', NOW(), NOW()),
  ('fee_rental_insurance_standard', 'rental-insurance-standard', '标准险', '原租车标准保险档位', 'rental', 'insurance', 'per_day', 8000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'rental.insurance.standard', 'active', NOW(), NOW()),
  ('fee_rental_insurance_full', 'rental-insurance-full', '全险', '原租车全险档位', 'rental', 'insurance', 'per_day', 12000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'rental.insurance.full', 'active', NOW(), NOW()),
  ('fee_rental_insurance_comprehensive', 'rental-insurance-comprehensive', '全险', '原托管综合保险档位', 'rental', 'insurance', 'per_day', 12000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'rental.insurance.comprehensive', 'active', NOW(), NOW()),
  ('fee_rental_insurance_premium', 'rental-insurance-premium', '高级险', '原租车高级险档位', 'rental', 'insurance', 'per_day', 12000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'rental.insurance.premium', 'active', NOW(), NOW()),
  ('fee_hosting_service', 'hosting-service-fee', '托管服务费', '托管自用服务费目录项', 'hosting', 'service', 'per_order', 30000, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'hosting.service', 'active', NOW(), NOW()),
  ('fee_hosting_cross_city', 'hosting-cross-city-fee', '托管异地还车费', '托管自用异地还车目录项', 'hosting', 'cross_city_return', 'fixed', 0, 'platform', '{}'::jsonb, false, false, 'legacy_constant', 'hosting.cross_city', 'active', NOW(), NOW())
ON CONFLICT ("code") DO NOTHING;
