CREATE TABLE "Coupon" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "minAmount" INTEGER NOT NULL DEFAULT 0,
  "scope" TEXT NOT NULL,
  "description" TEXT,
  "stackRule" TEXT,
  "specialLimit" TEXT,
  "price" INTEGER NOT NULL DEFAULT 0,
  "stock" INTEGER NOT NULL DEFAULT 0,
  "limitPerUser" INTEGER NOT NULL DEFAULT 1,
  "claimedCount" INTEGER NOT NULL DEFAULT 0,
  "validFrom" TIMESTAMP(3),
  "validTo" TIMESTAMP(3),
  "badge" TEXT,
  "isNew" BOOLEAN NOT NULL DEFAULT false,
  "isVip" BOOLEAN NOT NULL DEFAULT false,
  "isHot" BOOLEAN NOT NULL DEFAULT false,
  "categoryCode" TEXT NOT NULL,
  "categoryName" TEXT NOT NULL,
  "applicableProducts" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserCoupon" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "couponId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'available',
  "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "usedAt" TIMESTAMP(3),
  "orderId" TEXT,
  "orderNo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "UserCoupon_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserCoupon_accountId_couponId_key"
  ON "UserCoupon"("accountId", "couponId");

CREATE INDEX "Coupon_categoryCode_status_createdAt_idx"
  ON "Coupon"("categoryCode", "status", "createdAt");

CREATE INDEX "Coupon_status_createdAt_idx"
  ON "Coupon"("status", "createdAt");

CREATE INDEX "UserCoupon_accountId_status_claimedAt_idx"
  ON "UserCoupon"("accountId", "status", "claimedAt");

CREATE INDEX "UserCoupon_couponId_status_claimedAt_idx"
  ON "UserCoupon"("couponId", "status", "claimedAt");

ALTER TABLE "UserCoupon"
  ADD CONSTRAINT "UserCoupon_accountId_fkey"
  FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserCoupon"
  ADD CONSTRAINT "UserCoupon_couponId_fkey"
  FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;
