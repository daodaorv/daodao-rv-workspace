-- VIN is no longer a business identifier. Remove the value from JSON snapshots
-- before dropping the structured columns, while preserving the historical
-- migration chain as-is.
CREATE OR REPLACE FUNCTION __daodao_remove_vin_keys(input_value jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  result jsonb;
  item record;
BEGIN
  IF input_value IS NULL OR jsonb_typeof(input_value) IN ('string', 'number', 'boolean', 'null') THEN
    RETURN input_value;
  ELSIF jsonb_typeof(input_value) = 'array' THEN
    SELECT COALESCE(jsonb_agg(__daodao_remove_vin_keys(array_entry.element)), '[]'::jsonb)
      INTO result
      FROM jsonb_array_elements(input_value) AS array_entry(element);
    RETURN result;
  END IF;

  result := '{}'::jsonb;
  FOR item IN SELECT object_entry.key, object_entry.value FROM jsonb_each(input_value) AS object_entry LOOP
    IF lower(item.key) NOT IN ('vin', 'vehiclevin', 'vehicle_vin') THEN
      result := result || jsonb_build_object(item.key, __daodao_remove_vin_keys(item.value));
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

UPDATE "HostingOwnerCarApplication"
SET "assetSnapshot" = __daodao_remove_vin_keys("assetSnapshot")
WHERE "assetSnapshot" IS NOT NULL;

UPDATE "FulfillmentTaskCompletionResult"
SET "assetIntake" = __daodao_remove_vin_keys("assetIntake"),
    "metrics" = __daodao_remove_vin_keys("metrics"),
    "checklist" = __daodao_remove_vin_keys("checklist"),
    "issueReports" = __daodao_remove_vin_keys("issueReports");

UPDATE "SalesTransactionOrder"
SET "resourceSnapshot" = __daodao_remove_vin_keys("resourceSnapshot"),
    "feeSnapshot" = __daodao_remove_vin_keys("feeSnapshot"),
    "attributionSnapshot" = __daodao_remove_vin_keys("attributionSnapshot"),
    "supplierSettlementSnapshot" = __daodao_remove_vin_keys("supplierSettlementSnapshot")
WHERE "resourceSnapshot" IS NOT NULL
   OR "feeSnapshot" IS NOT NULL
   OR "attributionSnapshot" IS NOT NULL
   OR "supplierSettlementSnapshot" IS NOT NULL;

UPDATE "AdminAuditLog"
SET "before" = __daodao_remove_vin_keys("before"),
    "after" = __daodao_remove_vin_keys("after"),
    "metadata" = __daodao_remove_vin_keys("metadata")
WHERE "before" IS NOT NULL OR "after" IS NOT NULL OR "metadata" IS NOT NULL;

DROP INDEX IF EXISTS "HostingOwnerCarApplication_vin_idx";
DROP INDEX IF EXISTS "Vehicle_vin_key";
DROP INDEX IF EXISTS "StaticParkingVehicle_parked_vin";

ALTER TABLE "Vehicle" DROP COLUMN "vin";
ALTER TABLE "HostingOwnerCarApplication" DROP COLUMN "vin";
ALTER TABLE "StaticParkingVehicle" DROP COLUMN "vin";

DROP FUNCTION __daodao_remove_vin_keys(jsonb);
