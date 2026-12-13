ALTER TABLE HandoffServiceOrder
  ADD COLUMN payerDiscountBps INT NOT NULL DEFAULT 10000,
  ADD COLUMN discountVersion INT NULL;

CREATE TABLE HandoffPayerDiscount (
  partnerId VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
  version INT NOT NULL,
  discountBps INT NOT NULL,
  actorId VARCHAR(191) NOT NULL,
  createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (partnerId, version),
  CHECK (discountBps BETWEEN 0 AND 10000),
  FOREIGN KEY (partnerId) REFERENCES CooperationPartner(id) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
