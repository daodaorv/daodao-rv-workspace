-- Fail instead of silently choosing or rewriting an existing effective listing.
DO $$
BEGIN
  IF EXISTS (
    SELECT "vehicleId" FROM "SalesListing"
    WHERE "vehicleId" IS NOT NULL
      AND "status" IN ('pending_review', 'approved', 'published', 'reserved')
    GROUP BY "vehicleId" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate effective vehicle listings require explicit review before migration';
  END IF;
END $$;

CREATE UNIQUE INDEX "SalesListing_effective_vehicle_key"
ON "SalesListing" ("vehicleId")
WHERE "vehicleId" IS NOT NULL
  AND "status" IN ('pending_review', 'approved', 'published', 'reserved');
