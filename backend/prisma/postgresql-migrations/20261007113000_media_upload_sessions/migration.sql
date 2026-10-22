CREATE TABLE "MediaUploadSession" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "visibility" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "ownerType" TEXT,
    "ownerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "boundAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MediaUploadSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MediaUploadSession_status_expiresAt_idx" ON "MediaUploadSession"("status", "expiresAt");
CREATE INDEX "MediaUploadSession_createdBy_status_createdAt_idx" ON "MediaUploadSession"("createdBy", "status", "createdAt");

ALTER TABLE "FileAsset" ADD COLUMN "uploadSessionId" TEXT;
CREATE INDEX "FileAsset_uploadSessionId_createdAt_idx" ON "FileAsset"("uploadSessionId", "createdAt");
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_uploadSessionId_fkey" FOREIGN KEY ("uploadSessionId") REFERENCES "MediaUploadSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
