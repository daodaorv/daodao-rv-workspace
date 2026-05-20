CREATE TABLE "ContentPage" (
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'miniprogram',
  "description" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "publishedVersionNo" INTEGER,
  "publishedAt" TIMESTAMP(3),
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentPage_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "ContentPage_channel_status_idx" ON "ContentPage"("channel", "status");
CREATE INDEX "ContentPage_status_updatedAt_idx" ON "ContentPage"("status", "updatedAt");

CREATE TABLE "ContentPageBlock" (
  "pageKey" TEXT NOT NULL,
  "blockId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "sort" INTEGER NOT NULL DEFAULT 0,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "config" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ContentPageBlock_pkey" PRIMARY KEY ("pageKey", "blockId")
);

CREATE INDEX "ContentPageBlock_pageKey_sort_idx" ON "ContentPageBlock"("pageKey", "sort");
CREATE INDEX "ContentPageBlock_type_enabled_idx" ON "ContentPageBlock"("type", "enabled");

CREATE TABLE "ContentPageVersion" (
  "id" TEXT NOT NULL,
  "pageKey" TEXT NOT NULL,
  "versionNo" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'published',
  "sourceVersionNo" INTEGER,
  "snapshot" JSONB NOT NULL,
  "remark" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContentPageVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContentPageVersion_pageKey_versionNo_key" ON "ContentPageVersion"("pageKey", "versionNo");
CREATE INDEX "ContentPageVersion_pageKey_createdAt_idx" ON "ContentPageVersion"("pageKey", "createdAt");

CREATE TABLE "ContentPagePublication" (
  "id" TEXT NOT NULL,
  "pageKey" TEXT NOT NULL,
  "versionId" TEXT,
  "versionNo" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'published',
  "publishedById" TEXT,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB,
  CONSTRAINT "ContentPagePublication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContentPagePublication_pageKey_key" ON "ContentPagePublication"("pageKey");
CREATE INDEX "ContentPagePublication_status_publishedAt_idx" ON "ContentPagePublication"("status", "publishedAt");

ALTER TABLE "ContentPageBlock" ADD CONSTRAINT "ContentPageBlock_pageKey_fkey" FOREIGN KEY ("pageKey") REFERENCES "ContentPage"("key") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentPageVersion" ADD CONSTRAINT "ContentPageVersion_pageKey_fkey" FOREIGN KEY ("pageKey") REFERENCES "ContentPage"("key") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentPagePublication" ADD CONSTRAINT "ContentPagePublication_pageKey_fkey" FOREIGN KEY ("pageKey") REFERENCES "ContentPage"("key") ON DELETE CASCADE ON UPDATE CASCADE;