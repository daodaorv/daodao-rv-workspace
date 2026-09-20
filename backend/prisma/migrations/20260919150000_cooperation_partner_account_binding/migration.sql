ALTER TABLE "CooperationPartner" ADD COLUMN "accountId" TEXT;

CREATE UNIQUE INDEX "CooperationPartner_accountId_key" ON "CooperationPartner"("accountId");

ALTER TABLE "CooperationPartner"
ADD CONSTRAINT "CooperationPartner_accountId_fkey"
FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
