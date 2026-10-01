ALTER TABLE "ConsignmentSettlementRevision" DROP CONSTRAINT "ConsignmentSettlementRevision_mandateId_fkey";
ALTER TABLE "ConsignmentSettlementRevision" ADD CONSTRAINT "ConsignmentSettlementRevision_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "ConsignmentMandate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
