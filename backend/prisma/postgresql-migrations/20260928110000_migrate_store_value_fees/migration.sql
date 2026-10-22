CREATE TABLE "ValueFeeMigrationIssue" (
  "id" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ValueFeeMigrationIssue_pkey" PRIMARY KEY ("id")
);

WITH source AS (
  SELECT rule, ordinal::text AS position
  FROM "SystemConfig" config
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(config."value"->'serviceFeeRules', '[]'::jsonb))
    WITH ORDINALITY AS entries(rule, ordinal)
  WHERE config."category" = 'store_fee'
), valid AS (
  SELECT *,
    NULLIF(BTRIM(rule->>'code'), '') AS code,
    NULLIF(BTRIM(rule->>'name'), '') AS name,
    rule->>'unit' AS unit,
    rule->>'amount' AS amount
  FROM source
)
INSERT INTO "ValueFeeMigrationIssue" ("id", "sourceType", "sourceId", "reason", "payload")
SELECT 'store_fee_rule_' || position, 'system_settings', 'store_fee.serviceFeeRules.' || position,
  CASE
    WHEN code IS NULL OR name IS NULL THEN '缺少编码或名称'
    WHEN unit NOT IN ('per_order', 'per_day', 'per_km', 'per_person', 'fixed') OR unit IS NULL THEN '计费单位无法映射'
    WHEN amount IS NULL OR amount !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN '金额无法映射'
    ELSE '收费编码重复'
  END,
  rule
FROM valid
WHERE code IS NULL OR name IS NULL
  OR unit NOT IN ('per_order', 'per_day', 'per_km', 'per_person', 'fixed') OR unit IS NULL
  OR amount IS NULL OR amount !~ '^[0-9]+(\.[0-9]{1,2})?$'
  OR EXISTS (SELECT 1 FROM "ValueFee" WHERE "code" = valid.code);

WITH source AS (
  SELECT rule, ordinal::text AS position
  FROM "SystemConfig" config
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(config."value"->'serviceFeeRules', '[]'::jsonb))
    WITH ORDINALITY AS entries(rule, ordinal)
  WHERE config."category" = 'store_fee'
), valid AS (
  SELECT *, NULLIF(BTRIM(rule->>'code'), '') AS code, NULLIF(BTRIM(rule->>'name'), '') AS name,
    rule->>'unit' AS unit, rule->>'amount' AS amount
  FROM source
)
INSERT INTO "ValueFee" (
  "id", "code", "name", "description", "businessLine", "feeType", "pricingUnit", "priceCents",
  "scopeType", "scope", "required", "defaultSelected", "sourceType", "sourceId", "status", "createdAt", "updatedAt"
)
SELECT 'fee_store_' || MD5(code), code, name, NULLIF(rule->>'description', ''), 'rental',
  'store_service', unit, ROUND(amount::numeric * 100)::integer, 'platform', '{}'::jsonb,
  false, false, 'system_settings', 'store_fee.serviceFeeRules.' || position,
  CASE WHEN rule->>'enabled' = 'false' THEN 'inactive' ELSE 'active' END, NOW(), NOW()
FROM valid
WHERE code IS NOT NULL AND name IS NOT NULL
  AND unit IN ('per_order', 'per_day', 'per_km', 'per_person', 'fixed')
  AND amount ~ '^[0-9]+(\.[0-9]{1,2})?$'
  AND NOT EXISTS (SELECT 1 FROM "ValueFee" WHERE "code" = valid.code)
ON CONFLICT ("code") DO NOTHING;
