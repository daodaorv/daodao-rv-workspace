CREATE INDEX CONCURRENTLY "Order_accountId_customerHiddenAt_createdAt_idx"
ON "Order"("accountId", "customerHiddenAt", "createdAt");
