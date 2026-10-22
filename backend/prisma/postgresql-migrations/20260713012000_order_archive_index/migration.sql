CREATE INDEX CONCURRENTLY "Order_archivedAt_createdAt_idx"
ON "Order"("archivedAt", "createdAt");
