ALTER TABLE "ConversationMessage"
  ADD COLUMN "externalMessageId" TEXT,
  ADD COLUMN "sendStatus" TEXT;

CREATE UNIQUE INDEX "ConversationMessage_externalMessageId_key"
  ON "ConversationMessage"("externalMessageId");
