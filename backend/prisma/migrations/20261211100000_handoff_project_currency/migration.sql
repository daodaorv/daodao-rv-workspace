-- All existing handoff prices are denominated in RMB fen. Keep their original numeric amounts.
ALTER TABLE `HandoffProjectRevision` ADD COLUMN `currency` CHAR(3) NOT NULL DEFAULT 'CNY',
  ADD CONSTRAINT `handoff_revision_currency_cny` CHECK (BINARY `currency` = BINARY 'CNY');
