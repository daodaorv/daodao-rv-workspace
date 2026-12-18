-- Drop dependent tables first. Dropping each table also drops its own foreign keys.
DROP TABLE IF EXISTS `CrowdfundingIncomeWithdrawal`;
DROP TABLE IF EXISTS `CrowdfundingIncomeRecord`;
DROP TABLE IF EXISTS `CrowdfundingShareListing`;
DROP TABLE IF EXISTS `CrowdfundingSubscription`;
DROP TABLE IF EXISTS `CrowdfundingProject`;
DROP TABLE IF EXISTS `CrowdfundingModel`;
