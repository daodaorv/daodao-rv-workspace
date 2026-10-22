-- Preserve 40 CHECK constraints and 10 conditional unique indexes from PostgreSQL.
ALTER TABLE `CooperationBill` ADD CONSTRAINT `CooperationBill_balances_check` CHECK (((`grossCents` >= 0) AND (`paidCents` >= 0) AND (`waivedCents` >= 0) AND (version > 0) AND (`refundedCents` >= 0) AND (`reversedReceiptCents` >= 0) AND (`reversedWaiverCents` >= 0) AND ((((`paidCents`) - `refundedCents`) - `reversedReceiptCents`) >= 0) AND (`waivedCents` >= `reversedWaiverCents`) AND ((((((`paidCents`) - `refundedCents`) - `reversedReceiptCents`) + `waivedCents`) - `reversedWaiverCents`) <= `grossCents`)));

ALTER TABLE `CooperationBusinessRule` ADD CONSTRAINT `CooperationBusinessRule_businessType_check` CHECK ((`businessType` IN ('temporary', 'managed', 'consignment')));

ALTER TABLE `CooperationBusinessRule` ADD CONSTRAINT `CooperationBusinessRule_status_check` CHECK ((status IN ('draft', 'approved')));

ALTER TABLE `CooperationBusinessRule` ADD CONSTRAINT `CooperationBusinessRule_version_check` CHECK ((version > 0));

ALTER TABLE `CooperationParkingInterval` ADD CONSTRAINT `CooperationParkingInterval_check` CHECK (((`exitedAt` IS NULL) OR (`exitedAt` >= `enteredAt`)));

ALTER TABLE `CooperationPartner` ADD CONSTRAINT `CooperationPartner_entityType_check` CHECK ((`entityType` IN ('company', 'individual')));

ALTER TABLE `CooperationPartner` ADD CONSTRAINT `CooperationPartner_status_check` CHECK ((status IN ('draft', 'pending', 'active', 'rejected', 'paused', 'terminated')));

ALTER TABLE `CooperationPartner` ADD CONSTRAINT `CooperationPartner_version_check` CHECK ((version > 0));

ALTER TABLE `CooperationPartnerAccountBinding` ADD CONSTRAINT `CooperationPartnerAccountBinding_status_check` CHECK ((status IN ('active', 'inactive')));

ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_expected_range` CHECK (((`expectedEndAt` IS NULL) OR (`expectedEndAt` >= `expectedStartAt`)));

ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_handover_charge_check` CHECK ((`handoverAmountCents` IS NULL AND `handoverChargedAt` IS NULL) OR (`handoverAmountCents` IS NOT NULL AND `handoverAmountCents` >= 0 AND `handoverChargedAt` IS NOT NULL AND `status` = 'completed' AND (`services` = JSON_ARRAY('handover') OR (JSON_LENGTH(`services`) = 2 AND JSON_CONTAINS(`services`, JSON_ARRAY('pickup','return'))))));

ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_status_check` CHECK ((status IN ('pending', 'rejected', 'withdrawn', 'confirmed', 'in_progress', 'completed')));

ALTER TABLE `CooperationServiceOrder` ADD CONSTRAINT `CooperationServiceOrder_version_check` CHECK ((version > 0));

ALTER TABLE `MallViewingSlot` ADD CONSTRAINT `MallViewingSlot_duration_check` CHECK ((`endsAt` = (`startsAt` + INTERVAL 1 HOUR)));

ALTER TABLE `SalesListingRevision` ADD CONSTRAINT `SalesListingRevision_status_check` CHECK ((status IN ('pending_review', 'approved', 'rejected', 'published')));

ALTER TABLE `StaticParkingPlan` ADD CONSTRAINT `StaticParkingPlan_packageFee_positive` CHECK ((`packageFee` > 0));

ALTER TABLE `StaticParkingPlan` ADD CONSTRAINT `StaticParkingPlan_package_valid` CHECK (((months IN (1, 3, 12)) AND (`packageFee` >= 0) AND (`parkingType` IN ('indoor', 'outdoor'))));

ALTER TABLE `StaticParkingVehicle` ADD CONSTRAINT `StaticParkingVehicle_mileage_check` CHECK ((mileage >= 0));

ALTER TABLE `Store` ADD CONSTRAINT `Store_mallViewingCapacity_check` CHECK (((`mallViewingCapacity` >= 1) AND (`mallViewingCapacity` <= 50)));

ALTER TABLE `SupplierSettlementCredit` ADD CONSTRAINT `SupplierSettlementCredit_amount_check` CHECK ((`amountCents` > 0));

ALTER TABLE `SupplierSettlementRecovery` ADD CONSTRAINT `SupplierSettlementRecovery_amountCents_check` CHECK ((`amountCents` > 0));

ALTER TABLE `Vehicle` ADD CONSTRAINT `Vehicle_rentalBasePriceCents_nonnegative` CHECK ((`rentalBasePriceCents` >= 0));

ALTER TABLE `VehicleAcceptance` ADD CONSTRAINT `VehicleAcceptance_status_valid` CHECK ((status IN ('draft', 'awaiting_signatures', 'completed', 'voided', 'disputed')));

ALTER TABLE `VehicleAcceptance` ADD CONSTRAINT `VehicleAcceptance_version_positive` CHECK ((version > 0));

ALTER TABLE `VehicleAcceptancePaper` ADD CONSTRAINT `VehicleAcceptancePaper_pageCount_check` CHECK (((`pageCount` > 0) AND (`pageCount` <= 100)));

ALTER TABLE `VehicleAcceptancePaper` ADD CONSTRAINT `VehicleAcceptancePaper_status_check` CHECK ((status IN ('pending', 'approved', 'rejected')));

ALTER TABLE `VehicleAcceptancePaper` ADD CONSTRAINT `VehicleAcceptancePaper_version_check` CHECK ((version > 0));

ALTER TABLE `VehicleAcceptanceRevision` ADD CONSTRAINT `VehicleAcceptanceRevision_version_positive` CHECK ((version > 0));

ALTER TABLE `VehicleAcceptanceSignature` ADD CONSTRAINT `VehicleAcceptanceSignature_mode_valid` CHECK ((mode IN ('online', 'paper')));

ALTER TABLE `VehicleAcceptanceSignature` ADD CONSTRAINT `VehicleAcceptanceSignature_role_valid` CHECK ((role IN ('customer', 'staff')));

ALTER TABLE `VehicleAcceptanceSignature` ADD CONSTRAINT `VehicleAcceptanceSignature_version_positive` CHECK ((version > 0));

ALTER TABLE `VehicleRentalPriceRule` ADD CONSTRAINT `VehicleRentalPriceRule_check` CHECK ((`endDate` >= `startDate`));

ALTER TABLE `VehicleRentalPriceRule` ADD CONSTRAINT `VehicleRentalPriceRule_kind_check` CHECK ((kind IN ('city', 'season', 'custom')));

ALTER TABLE `VehicleRentalPriceRule` ADD CONSTRAINT `VehicleRentalPriceRule_version_check` CHECK ((version > 0));

ALTER TABLE `VehicleSalesReservation` ADD CONSTRAINT `VehicleSalesReservation_release_check` CHECK (((status = 'released') = (`releasedAt` IS NOT NULL)));

ALTER TABLE `VehicleSalesReservation` ADD CONSTRAINT `VehicleSalesReservation_status_check` CHECK ((status IN ('active', 'released', 'sold')));

CREATE TRIGGER `CooperationBillRequest_checks_insert` BEFORE INSERT ON `CooperationBillRequest` FOR EACH ROW BEGIN
IF NOT (((NEW.`kind` IN ('receipt', 'waiver', 'refund', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`amountCents` > 0) AND (NEW.`status` IN ('pending', 'approved', 'rejected')) AND (((NEW.`kind` IN ('receipt', 'refund')) AND (NEW.`receiptReference` IS NOT NULL) AND (NEW.`receivedAt` IS NOT NULL)) OR ((NEW.`kind` IN ('waiver', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`receiptReference` IS NULL) AND (NEW.`receivedAt` IS NULL))) AND (((NEW.`kind` IN ('receipt', 'waiver')) AND (NEW.`sourceRequestId` IS NULL)) OR ((NEW.`kind` IN ('refund', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`sourceRequestId` IS NOT NULL) AND (NEW.`sourceRequestId` <> NEW.`id`))) AND (((NEW.`status` = 'pending') AND (NEW.`reviewedById` IS NULL) AND (NEW.`reviewedAt` IS NULL)) OR ((NEW.`status` <> 'pending') AND (NEW.`reviewedById` IS NOT NULL) AND (NEW.`reviewedAt` IS NOT NULL) AND (NEW.`reviewedById` <> NEW.`submittedById`))))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationBillRequest_fields_check'; END IF;
END;

CREATE TRIGGER `CooperationBillRequest_checks_update` BEFORE UPDATE ON `CooperationBillRequest` FOR EACH ROW BEGIN
IF NOT (((NEW.`kind` IN ('receipt', 'waiver', 'refund', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`amountCents` > 0) AND (NEW.`status` IN ('pending', 'approved', 'rejected')) AND (((NEW.`kind` IN ('receipt', 'refund')) AND (NEW.`receiptReference` IS NOT NULL) AND (NEW.`receivedAt` IS NOT NULL)) OR ((NEW.`kind` IN ('waiver', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`receiptReference` IS NULL) AND (NEW.`receivedAt` IS NULL))) AND (((NEW.`kind` IN ('receipt', 'waiver')) AND (NEW.`sourceRequestId` IS NULL)) OR ((NEW.`kind` IN ('refund', 'receipt_reversal', 'waiver_reversal')) AND (NEW.`sourceRequestId` IS NOT NULL) AND (NEW.`sourceRequestId` <> NEW.`id`))) AND (((NEW.`status` = 'pending') AND (NEW.`reviewedById` IS NULL) AND (NEW.`reviewedAt` IS NULL)) OR ((NEW.`status` <> 'pending') AND (NEW.`reviewedById` IS NOT NULL) AND (NEW.`reviewedAt` IS NOT NULL) AND (NEW.`reviewedById` <> NEW.`submittedById`))))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationBillRequest_fields_check'; END IF;
END;

CREATE TRIGGER `CooperationParkingInterval_checks_insert` BEFORE INSERT ON `CooperationParkingInterval` FOR EACH ROW BEGIN
IF NOT ((((NEW.`exitedAt` IS NULL) AND (NEW.`days` IS NULL) AND (NEW.`amountCents` IS NULL) AND (NEW.`dateDetails` IS NULL) AND (NEW.`exitTaskId` IS NULL)) OR ((NEW.`exitedAt` IS NOT NULL) AND (NEW.`days` >= 0) AND (NEW.`amountCents` >= 0) AND (NEW.`dateDetails` IS NOT NULL) AND (NEW.`exitTaskId` IS NOT NULL)))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationParkingInterval_check1'; END IF;
END;

CREATE TRIGGER `CooperationParkingInterval_checks_update` BEFORE UPDATE ON `CooperationParkingInterval` FOR EACH ROW BEGIN
IF NOT ((((NEW.`exitedAt` IS NULL) AND (NEW.`days` IS NULL) AND (NEW.`amountCents` IS NULL) AND (NEW.`dateDetails` IS NULL) AND (NEW.`exitTaskId` IS NULL)) OR ((NEW.`exitedAt` IS NOT NULL) AND (NEW.`days` >= 0) AND (NEW.`amountCents` >= 0) AND (NEW.`dateDetails` IS NOT NULL) AND (NEW.`exitTaskId` IS NOT NULL)))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationParkingInterval_check1'; END IF;
END;

CREATE TRIGGER `CooperationServiceOrder_checks_insert` BEFORE INSERT ON `CooperationServiceOrder` FOR EACH ROW BEGIN
IF NOT ((((NEW.`orderType` IS NULL) AND (NEW.`orderId` IS NULL) AND (NEW.`settlementDirection` IS NULL)) OR ((NEW.`orderType` IS NOT NULL) AND (NEW.`vehicleId` IS NOT NULL) AND (((NEW.`orderType` = 'platform') AND (NEW.`orderId` IS NOT NULL) AND (NEW.`externalOrderNo` IS NULL) AND (NEW.`settlementDirection` = 'payable')) OR ((NEW.`orderType` = 'external') AND (NEW.`orderId` IS NULL) AND (length(TRIM(BOTH FROM NEW.`externalOrderNo`)) > 0) AND (NEW.`settlementDirection` = 'receivable')))))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationServiceOrder_origin_check'; END IF;
END;

CREATE TRIGGER `CooperationServiceOrder_checks_update` BEFORE UPDATE ON `CooperationServiceOrder` FOR EACH ROW BEGIN
IF NOT ((((NEW.`orderType` IS NULL) AND (NEW.`orderId` IS NULL) AND (NEW.`settlementDirection` IS NULL)) OR ((NEW.`orderType` IS NOT NULL) AND (NEW.`vehicleId` IS NOT NULL) AND (((NEW.`orderType` = 'platform') AND (NEW.`orderId` IS NOT NULL) AND (NEW.`externalOrderNo` IS NULL) AND (NEW.`settlementDirection` = 'payable')) OR ((NEW.`orderType` = 'external') AND (NEW.`orderId` IS NULL) AND (length(TRIM(BOTH FROM NEW.`externalOrderNo`)) > 0) AND (NEW.`settlementDirection` = 'receivable')))))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CooperationServiceOrder_origin_check'; END IF;
END;

CREATE TRIGGER `VehicleAcceptanceSignature_checks_insert` BEFORE INSERT ON `VehicleAcceptanceSignature` FOR EACH ROW BEGIN
IF NOT ((((NEW.`mode` = 'online') AND (NEW.`paperId` IS NULL)) OR ((NEW.`mode` = 'paper') AND (NEW.`paperId` IS NOT NULL)))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VehicleAcceptanceSignature_evidence_mode_valid'; END IF;
END;

CREATE TRIGGER `VehicleAcceptanceSignature_checks_update` BEFORE UPDATE ON `VehicleAcceptanceSignature` FOR EACH ROW BEGIN
IF NOT ((((NEW.`mode` = 'online') AND (NEW.`paperId` IS NULL)) OR ((NEW.`mode` = 'paper') AND (NEW.`paperId` IS NOT NULL)))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VehicleAcceptanceSignature_evidence_mode_valid'; END IF;
END;

CREATE UNIQUE INDEX `AccountAddress_one_default_per_account_idx` ON `AccountAddress` ((CASE WHEN (`isDefault` = true) THEN CAST(`accountId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `BusinessOnlinePayment_live_business_key` ON `BusinessOnlinePayment` ((CASE WHEN (status IN ('pending', 'success')) THEN CAST(`businessType` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END), (CASE WHEN (status IN ('pending', 'success')) THEN CAST(`businessId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `BusinessOnlinePayment_provider_channelTransactionId_key` ON `BusinessOnlinePayment` ((CASE WHEN (`channelTransactionId` IS NOT NULL) THEN CAST(`provider` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END), (CASE WHEN (`channelTransactionId` IS NOT NULL) THEN CAST(`channelTransactionId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `CooperationBillRequest_active_receipt_ref_key` ON `CooperationBillRequest` ((CASE WHEN ((kind = 'receipt') AND (status IN ('pending', 'approved'))) THEN CAST(`receiptReference` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `CooperationBillRequest_active_refund_ref_key` ON `CooperationBillRequest` ((CASE WHEN ((kind = 'refund') AND (status IN ('pending', 'approved'))) THEN CAST(`receiptReference` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `CooperationParkingInterval_active_plate` ON `CooperationParkingInterval` ((CASE WHEN (`exitedAt` IS NULL) THEN CAST(`licensePlate` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `SalesListing_effective_vehicle_key` ON `SalesListing` ((CASE WHEN ((`vehicleId` IS NOT NULL) AND (status IN ('pending_review', 'approved', 'published', 'reserved'))) THEN CAST(`vehicleId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `StaticParkingVehicle_parked_plate` ON `StaticParkingVehicle` ((CASE WHEN (status = 'parked') THEN CAST(`licensePlate` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `VehicleOperatingAssignment_one_active_vehicle_idx` ON `VehicleOperatingAssignment` ((CASE WHEN (`endedAt` IS NULL) THEN CAST(`vehicleId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));

CREATE UNIQUE INDEX `VehicleSalesReservation_active_vehicle_key` ON `VehicleSalesReservation` ((CASE WHEN (status IN ('active', 'sold')) THEN CAST(`vehicleId` AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END));
