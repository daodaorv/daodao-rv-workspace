CREATE TABLE "GuideDirectory" (
  "id" TEXT NOT NULL,
  "guideNo" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "remark" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GuideDirectory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GuideDirectory_guideNo_key" ON "GuideDirectory"("guideNo");
CREATE INDEX "GuideDirectory_status_name_idx" ON "GuideDirectory"("status", "name");

CREATE TABLE "RouteDirectory" (
  "id" TEXT NOT NULL,
  "routeNo" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "departure" TEXT NOT NULL,
  "destination" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "effectiveFrom" TIMESTAMP(3),
  "effectiveTo" TIMESTAMP(3),
  "remark" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RouteDirectory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RouteDirectory_routeNo_key" ON "RouteDirectory"("routeNo");
CREATE INDEX "RouteDirectory_status_name_idx" ON "RouteDirectory"("status", "name");
CREATE INDEX "RouteDirectory_departure_destination_idx" ON "RouteDirectory"("departure", "destination");
