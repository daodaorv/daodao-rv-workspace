CREATE TABLE "SpecialOfferProduct" (
    "id" TEXT NOT NULL,
    "routeKey" TEXT NOT NULL,
    "routeFrom" TEXT NOT NULL,
    "routeTo" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "pickupStoreId" TEXT NOT NULL,
    "returnStoreId" TEXT NOT NULL,
    "packagePriceCents" INTEGER NOT NULL,
    "originalPriceCents" INTEGER NOT NULL,
    "rentalDays" INTEGER NOT NULL,
    "totalQuota" INTEGER NOT NULL,
    "availableStartDate" TEXT NOT NULL,
    "availableEndDate" TEXT NOT NULL,
    "announcement" TEXT NOT NULL,
    "packageIncludes" JSONB NOT NULL,
    "bookingNotices" JSONB NOT NULL,
    "cancellationPolicy" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpecialOfferProduct_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SpecialOfferProduct_routeKey_active_sort_idx" ON "SpecialOfferProduct"("routeKey", "active", "sort");
CREATE INDEX "SpecialOfferProduct_active_sort_idx" ON "SpecialOfferProduct"("active", "sort");
CREATE INDEX "SpecialOfferProduct_vehicleId_idx" ON "SpecialOfferProduct"("vehicleId");
CREATE INDEX "SpecialOfferProduct_pickupStoreId_idx" ON "SpecialOfferProduct"("pickupStoreId");
CREATE INDEX "SpecialOfferProduct_returnStoreId_idx" ON "SpecialOfferProduct"("returnStoreId");

ALTER TABLE "SpecialOfferProduct" ADD CONSTRAINT "SpecialOfferProduct_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SpecialOfferProduct" ADD CONSTRAINT "SpecialOfferProduct_pickupStoreId_fkey" FOREIGN KEY ("pickupStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SpecialOfferProduct" ADD CONSTRAINT "SpecialOfferProduct_returnStoreId_fkey" FOREIGN KEY ("returnStoreId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
