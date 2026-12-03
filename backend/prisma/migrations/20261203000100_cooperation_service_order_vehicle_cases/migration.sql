ALTER TABLE `CooperationServiceOrder`
    DROP CHECK `CooperationServiceOrder_status_check`,
    ADD CONSTRAINT `CooperationServiceOrder_status_check`
        CHECK (`status` IN (
            'pending', 'rejected', 'withdrawn', 'confirmed', 'in_progress', 'completed',
            'pending_partner_handover', 'pending_intake'
        ));
