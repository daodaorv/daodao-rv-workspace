-- Development-stage removal of account-level risk controls.
ALTER TABLE `Account`
  DROP INDEX `Account_riskLevel_riskUpdatedAt_idx`,
  DROP COLUMN `riskLevel`,
  DROP COLUMN `riskTags`,
  DROP COLUMN `riskRemark`,
  DROP COLUMN `riskUpdatedAt`,
  DROP COLUMN `riskUpdatedById`;
