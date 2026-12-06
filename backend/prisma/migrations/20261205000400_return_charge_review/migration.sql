ALTER TABLE `RentalAdditionalCharge`
    DROP CHECK `RentalAdditionalCharge_status_valid`,
    ADD CONSTRAINT `RentalAdditionalCharge_status_valid`
        CHECK (`status` IN ('pending_review', 'pending_confirmation', 'pending_payment', 'paid', 'cancelled'));
