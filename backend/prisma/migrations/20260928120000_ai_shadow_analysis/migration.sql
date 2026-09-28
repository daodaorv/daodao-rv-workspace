CREATE TABLE "AIShadowAnalysis" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "analysisVersion" TEXT NOT NULL,
    "throughMessageId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "model" TEXT,
    "promptVersion" TEXT NOT NULL,
    "latencyMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AIShadowAnalysis_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AIShadowAnalysis_conversationId_analysisVersion_createdAt_idx" ON "AIShadowAnalysis"("conversationId", "analysisVersion", "createdAt");
CREATE INDEX "AIShadowAnalysis_conversationId_throughMessageId_status_idx" ON "AIShadowAnalysis"("conversationId", "throughMessageId", "status");
ALTER TABLE "AIShadowAnalysis" ADD CONSTRAINT "AIShadowAnalysis_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
