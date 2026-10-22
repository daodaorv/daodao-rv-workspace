-- CreateTable
CREATE TABLE "Campsite" (
    "id" TEXT NOT NULL,
    "cityId" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "coverImage" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "tags" JSONB NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.8,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "distance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minPrice" INTEGER NOT NULL,
    "isHot" BOOLEAN NOT NULL DEFAULT false,
    "announcement" TEXT,
    "description" TEXT NOT NULL,
    "descriptionHtml" TEXT,
    "features" JSONB NOT NULL,
    "facilities" JSONB NOT NULL,
    "checkInNotices" JSONB NOT NULL,
    "cancellationPolicy" JSONB NOT NULL,
    "reviews" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campsite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampsiteSiteType" (
    "id" TEXT NOT NULL,
    "campsiteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "area" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "totalStock" INTEGER NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampsiteSiteType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampsiteBooking" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "campsiteId" TEXT NOT NULL,
    "siteTypeId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "checkInDate" TIMESTAMP(3) NOT NULL,
    "checkOutDate" TIMESTAMP(3) NOT NULL,
    "guests" INTEGER NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "remark" TEXT,
    "couponId" TEXT,
    "contactId" TEXT,
    "insurancePlanId" TEXT,
    "insurancePlanName" TEXT,
    "additionalServices" JSONB NOT NULL,
    "nights" INTEGER NOT NULL,
    "siteFee" INTEGER NOT NULL,
    "cleaningFee" INTEGER NOT NULL,
    "insuranceFee" INTEGER NOT NULL DEFAULT 0,
    "servicesFee" INTEGER NOT NULL DEFAULT 0,
    "couponDiscount" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER NOT NULL,
    "actualAmount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_payment',
    "paymentDeadline" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampsiteBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampsiteBookingPayment" (
    "id" TEXT NOT NULL,
    "paymentNo" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "paymentParams" JSONB,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampsiteBookingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campsite_cityId_status_idx" ON "Campsite"("cityId", "status");

-- CreateIndex
CREATE INDEX "CampsiteSiteType_campsiteId_sort_idx" ON "CampsiteSiteType"("campsiteId", "sort");

-- CreateIndex
CREATE UNIQUE INDEX "CampsiteBooking_orderNo_key" ON "CampsiteBooking"("orderNo");

-- CreateIndex
CREATE INDEX "CampsiteBooking_accountId_createdAt_idx" ON "CampsiteBooking"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "CampsiteBooking_campsiteId_checkInDate_checkOutDate_idx" ON "CampsiteBooking"("campsiteId", "checkInDate", "checkOutDate");

-- CreateIndex
CREATE INDEX "CampsiteBooking_status_createdAt_idx" ON "CampsiteBooking"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CampsiteBookingPayment_paymentNo_key" ON "CampsiteBookingPayment"("paymentNo");

-- CreateIndex
CREATE INDEX "CampsiteBookingPayment_bookingId_createdAt_idx" ON "CampsiteBookingPayment"("bookingId", "createdAt");

-- AddForeignKey
ALTER TABLE "Campsite" ADD CONSTRAINT "Campsite_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampsiteSiteType" ADD CONSTRAINT "CampsiteSiteType_campsiteId_fkey" FOREIGN KEY ("campsiteId") REFERENCES "Campsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampsiteBooking" ADD CONSTRAINT "CampsiteBooking_campsiteId_fkey" FOREIGN KEY ("campsiteId") REFERENCES "Campsite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampsiteBooking" ADD CONSTRAINT "CampsiteBooking_siteTypeId_fkey" FOREIGN KEY ("siteTypeId") REFERENCES "CampsiteSiteType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampsiteBooking" ADD CONSTRAINT "CampsiteBooking_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampsiteBookingPayment" ADD CONSTRAINT "CampsiteBookingPayment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "CampsiteBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
