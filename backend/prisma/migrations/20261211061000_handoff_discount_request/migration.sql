ALTER TABLE HandoffServiceLine ADD COLUMN approvedDiscountBps INT NULL;
CREATE TABLE HandoffDiscountRequest (
  id VARCHAR(191) PRIMARY KEY, lineId VARCHAR(191) NOT NULL,
  applicantId VARCHAR(191) NOT NULL, requestKey VARCHAR(191) NOT NULL,
  reason VARCHAR(500) NOT NULL, discountBps INT NOT NULL,
  status VARCHAR(191) NOT NULL DEFAULT 'pending',
  decidedBy VARCHAR(191), decisionReason VARCHAR(500), decidedAt DATETIME(3),
  createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY HandoffDiscountRequest_applicantId_requestKey_key (applicantId,requestKey),
  INDEX HandoffDiscountRequest_lineId_status_idx (lineId,status),
  CHECK (discountBps BETWEEN 0 AND 10000),
  FOREIGN KEY (lineId) REFERENCES HandoffServiceLine(id) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
