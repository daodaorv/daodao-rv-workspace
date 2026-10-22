-- CreateTable
CREATE TABLE "Tour" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "coverImage" TEXT NOT NULL,
    "images" JSONB NOT NULL,
    "tags" JSONB NOT NULL,
    "days" INTEGER NOT NULL,
    "minPeople" INTEGER NOT NULL,
    "maxPeople" INTEGER NOT NULL,
    "destination" TEXT NOT NULL,
    "pricePerPerson" INTEGER NOT NULL,
    "childPrice" INTEGER NOT NULL,
    "isHot" BOOLEAN NOT NULL DEFAULT false,
    "announcement" TEXT,
    "itinerary" JSONB NOT NULL,
    "priceIncludes" JSONB NOT NULL,
    "priceExcludes" JSONB NOT NULL,
    "bookingNotices" JSONB NOT NULL,
    "cancellationPolicy" JSONB NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tour_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourBatch" (
    "id" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "departureDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'recruiting',
    "currentPeople" INTEGER NOT NULL DEFAULT 0,
    "maxPeople" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TourBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourBooking" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "tourId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "adults" INTEGER NOT NULL,
    "children" INTEGER NOT NULL,
    "guests" INTEGER NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "idCard" TEXT NOT NULL,
    "emergencyContact" TEXT NOT NULL,
    "emergencyPhone" TEXT NOT NULL,
    "remark" TEXT,
    "couponId" TEXT,
    "contactId" TEXT,
    "insurancePlanId" TEXT,
    "insurancePlanName" TEXT,
    "additionalServices" JSONB NOT NULL,
    "adultFee" INTEGER NOT NULL,
    "childFee" INTEGER NOT NULL,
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

    CONSTRAINT "TourBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourBookingPayment" (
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

    CONSTRAINT "TourBookingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Tour_status_isHot_sort_idx" ON "Tour"("status", "isHot", "sort");

-- CreateIndex
CREATE INDEX "TourBatch_tourId_departureDate_idx" ON "TourBatch"("tourId", "departureDate");

-- CreateIndex
CREATE INDEX "TourBatch_status_departureDate_idx" ON "TourBatch"("status", "departureDate");

-- CreateIndex
CREATE UNIQUE INDEX "TourBooking_orderNo_key" ON "TourBooking"("orderNo");

-- CreateIndex
CREATE INDEX "TourBooking_accountId_createdAt_idx" ON "TourBooking"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "TourBooking_tourId_batchId_createdAt_idx" ON "TourBooking"("tourId", "batchId", "createdAt");

-- CreateIndex
CREATE INDEX "TourBooking_status_createdAt_idx" ON "TourBooking"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TourBookingPayment_paymentNo_key" ON "TourBookingPayment"("paymentNo");

-- CreateIndex
CREATE INDEX "TourBookingPayment_bookingId_createdAt_idx" ON "TourBookingPayment"("bookingId", "createdAt");

-- AddForeignKey
ALTER TABLE "TourBatch" ADD CONSTRAINT "TourBatch_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourBooking" ADD CONSTRAINT "TourBooking_tourId_fkey" FOREIGN KEY ("tourId") REFERENCES "Tour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourBooking" ADD CONSTRAINT "TourBooking_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "TourBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourBooking" ADD CONSTRAINT "TourBooking_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourBookingPayment" ADD CONSTRAINT "TourBookingPayment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "TourBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
