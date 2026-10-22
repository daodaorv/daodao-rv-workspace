-- Restore the store relation retained by the Prisma schema after the commission migration.
ALTER TABLE "CooperationBill"
  ADD CONSTRAINT "CooperationBill_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
