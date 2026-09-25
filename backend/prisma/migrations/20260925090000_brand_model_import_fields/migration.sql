ALTER TABLE "Vehicle" ADD COLUMN "parameters" JSONB;
ALTER TABLE "Vehicle" ADD COLUMN "configurations" JSONB;
ALTER TABLE "BrandModelProfile" ADD COLUMN "parameters" JSONB;
ALTER TABLE "BrandModelProfile" ADD COLUMN "configurations" JSONB;
ALTER TABLE "BrandModelProfile" ADD COLUMN "source" JSONB;
