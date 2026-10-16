-- 将旧 store_fee.crossStoreReturnRules 转入全国统一费用目录。
-- 无法明确映射的规则进入台账，禁止静默丢失。
WITH source AS (
  SELECT
    config."value"->'crossStoreReturnRules' AS rule
  FROM "SystemConfig" config
  WHERE config."category" = 'store_fee'
    AND jsonb_typeof(config."value"->'crossStoreReturnRules') = 'object'
  LIMIT 1
), normalized AS (
  SELECT
    rule,
    COALESCE(rule->>'enabled', 'false') AS enabled,
    rule->>'pricingMode' AS pricing_mode,
    NULLIF(rule->>'baseFee', '') AS base_fee,
    NULLIF(rule->>'perKmFee', '') AS per_km_fee,
    NULLIF(rule->>'freeDistanceKm', '') AS free_distance_km
  FROM source
), invalid AS (
  SELECT rule,
    CASE
      WHEN enabled <> 'true' THEN '旧异地还车规则未启用，未生成统一费用项'
      WHEN base_fee IS NULL OR base_fee !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN '基础费用无法映射'
      WHEN per_km_fee IS NULL OR per_km_fee !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN '每公里费用无法映射'
      WHEN free_distance_km IS NULL OR free_distance_km !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN '免费距离无法映射'
      WHEN pricing_mode NOT IN ('fixed', 'distance') OR pricing_mode IS NULL THEN '计费方式无法映射'
      ELSE NULL
    END AS reason
  FROM normalized
)
INSERT INTO "ValueFeeMigrationIssue" ("id", "sourceType", "sourceId", "reason", "payload")
SELECT 'store_fee_cross_store_return', 'system_settings', 'store_fee.crossStoreReturnRules', reason, rule
FROM invalid
WHERE reason IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

WITH source AS (
  SELECT config."value"->'crossStoreReturnRules' AS rule
  FROM "SystemConfig" config
  WHERE config."category" = 'store_fee'
    AND jsonb_typeof(config."value"->'crossStoreReturnRules') = 'object'
  LIMIT 1
), normalized AS (
  SELECT
    rule,
    rule->>'pricingMode' AS pricing_mode,
    NULLIF(rule->>'baseFee', '')::numeric AS base_fee,
    NULLIF(rule->>'perKmFee', '')::numeric AS per_km_fee,
    NULLIF(rule->>'freeDistanceKm', '')::numeric AS free_distance_km
  FROM source
  WHERE rule->>'enabled' = 'true'
    AND rule->>'pricingMode' IN ('fixed', 'distance')
    AND (rule->>'baseFee') ~ '^[0-9]+(\.[0-9]{1,2})?$'
    AND (rule->>'perKmFee') ~ '^[0-9]+(\.[0-9]{1,2})?$'
    AND (rule->>'freeDistanceKm') ~ '^[0-9]+(\.[0-9]{1,2})?$'
)
INSERT INTO "ValueFee" (
  "id", "code", "name", "description", "businessLine", "feeType", "pricingUnit", "priceCents",
  "scopeType", "scope", "required", "defaultSelected", "sourceType", "sourceId", "status", "createdAt", "updatedAt"
)
SELECT
  'fee_rental_cross_store_return', 'rental-cross-store-return', '异地还车费',
  NULLIF(rule->>'description', ''), 'rental', 'cross_store_return',
  CASE WHEN pricing_mode = 'distance' THEN 'per_km' ELSE 'per_order' END,
  ROUND(base_fee * 100)::integer,
  'platform', jsonb_build_object(
    'baseFeeCents', ROUND(base_fee * 100)::integer,
    'freeDistanceKm', free_distance_km,
    'perKmFeeCents', CASE WHEN pricing_mode = 'distance' THEN ROUND(per_km_fee * 100)::integer ELSE 0 END,
    'roundingKm', 1
  ), false, false, 'system_settings', 'store_fee.crossStoreReturnRules', 'active', NOW(), NOW()
FROM normalized
WHERE NOT EXISTS (SELECT 1 FROM "ValueFee" WHERE "code" = 'rental-cross-store-return')
ON CONFLICT ("code") DO NOTHING;
