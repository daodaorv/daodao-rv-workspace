ALTER TABLE "Coupon" ADD COLUMN "couponKind" TEXT NOT NULL DEFAULT 'amount_discount';
ALTER TABLE "Coupon" ADD COLUMN "unit" TEXT NOT NULL DEFAULT 'amount';
ALTER TABLE "Coupon" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "UserCoupon" ADD COLUMN "remainingUnits" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "UserCoupon" ADD COLUMN "reservedUnits" INTEGER NOT NULL DEFAULT 0;
UPDATE "UserCoupon" uc SET "remainingUnits" = GREATEST(1, c."quantity") FROM "Coupon" c WHERE c.id = uc."couponId";
