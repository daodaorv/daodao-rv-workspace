-- DDR-37 admin campsite/tour operations: calendars and refund review tables
CREATE TABLE "CampsiteSiteCalendar" (
  "id" TEXT NOT NULL,
  "siteTypeId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "price" INTEGER NOT NULL,
  "stock" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'available',
  "remark" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CampsiteSiteCalendar_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CampsiteSiteCalendar_siteTypeId_date_key" ON "CampsiteSiteCalendar"("siteTypeId", "date");
CREATE INDEX "CampsiteSiteCalendar_siteTypeId_date_idx" ON "CampsiteSiteCalendar"("siteTypeId", "date");
ALTER TABLE "CampsiteSiteCalendar" ADD CONSTRAINT "CampsiteSiteCalendar_siteTypeId_fkey" FOREIGN KEY ("siteTypeId") REFERENCES "CampsiteSiteType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CampsiteBookingRefund" (
  "id" TEXT NOT NULL,
  "refundNo" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "paymentNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "reviewRemark" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CampsiteBookingRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CampsiteBookingRefund_refundNo_key" ON "CampsiteBookingRefund"("refundNo");
CREATE INDEX "CampsiteBookingRefund_bookingId_createdAt_idx" ON "CampsiteBookingRefund"("bookingId", "createdAt");
CREATE INDEX "CampsiteBookingRefund_orderNo_createdAt_idx" ON "CampsiteBookingRefund"("orderNo", "createdAt");
CREATE INDEX "CampsiteBookingRefund_accountId_status_createdAt_idx" ON "CampsiteBookingRefund"("accountId", "status", "createdAt");
CREATE INDEX "CampsiteBookingRefund_status_createdAt_idx" ON "CampsiteBookingRefund"("status", "createdAt");
ALTER TABLE "CampsiteBookingRefund" ADD CONSTRAINT "CampsiteBookingRefund_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "CampsiteBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampsiteBookingRefund" ADD CONSTRAINT "CampsiteBookingRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "CampsiteBookingPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampsiteBookingRefund" ADD CONSTRAINT "CampsiteBookingRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampsiteBookingRefund" ADD CONSTRAINT "CampsiteBookingRefund_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "TourBatchCalendar" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "adultPrice" INTEGER NOT NULL,
  "childPrice" INTEGER NOT NULL,
  "stock" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'available',
  "remark" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TourBatchCalendar_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TourBatchCalendar_batchId_date_key" ON "TourBatchCalendar"("batchId", "date");
CREATE INDEX "TourBatchCalendar_batchId_date_idx" ON "TourBatchCalendar"("batchId", "date");
ALTER TABLE "TourBatchCalendar" ADD CONSTRAINT "TourBatchCalendar_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "TourBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TourBookingRefund" (
  "id" TEXT NOT NULL,
  "refundNo" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "orderNo" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "paymentNo" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "reviewRemark" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TourBookingRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TourBookingRefund_refundNo_key" ON "TourBookingRefund"("refundNo");
CREATE INDEX "TourBookingRefund_bookingId_createdAt_idx" ON "TourBookingRefund"("bookingId", "createdAt");
CREATE INDEX "TourBookingRefund_orderNo_createdAt_idx" ON "TourBookingRefund"("orderNo", "createdAt");
CREATE INDEX "TourBookingRefund_accountId_status_createdAt_idx" ON "TourBookingRefund"("accountId", "status", "createdAt");
CREATE INDEX "TourBookingRefund_status_createdAt_idx" ON "TourBookingRefund"("status", "createdAt");
ALTER TABLE "TourBookingRefund" ADD CONSTRAINT "TourBookingRefund_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "TourBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TourBookingRefund" ADD CONSTRAINT "TourBookingRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "TourBookingPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TourBookingRefund" ADD CONSTRAINT "TourBookingRefund_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TourBookingRefund" ADD CONSTRAINT "TourBookingRefund_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;