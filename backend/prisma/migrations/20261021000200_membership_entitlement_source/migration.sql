-- One membership purchase grants multiple distinct benefits. Source is a
-- lookup index, not a unique business identity (same as PostgreSQL).
DROP INDEX `MembershipEntitlement_sourceType_sourceId_key` ON `MembershipEntitlement`;
