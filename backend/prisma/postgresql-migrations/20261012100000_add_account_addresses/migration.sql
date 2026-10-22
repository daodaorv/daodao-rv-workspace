-- CreateTable
CREATE TABLE "AccountAddress" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "tag" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountAddress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountAddress_accountId_updatedAt_idx" ON "AccountAddress"("accountId", "updatedAt");

-- CreateIndex
CREATE INDEX "AccountAddress_accountId_createdAt_idx" ON "AccountAddress"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountAddress_one_default_per_account_idx"
    ON "AccountAddress"("accountId")
    WHERE "isDefault" = true;

-- AddForeignKey
ALTER TABLE "AccountAddress" ADD CONSTRAINT "AccountAddress_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
