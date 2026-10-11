-- The campsite summary remains in description; rich detail is stored only in richContent.
ALTER TABLE "Campsite" DROP COLUMN IF EXISTS "descriptionHtml";
