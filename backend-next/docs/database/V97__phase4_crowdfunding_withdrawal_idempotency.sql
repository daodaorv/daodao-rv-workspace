ALTER TABLE crowdfunding_income_withdrawal
  ADD COLUMN client_request_id VARCHAR(80) NULL AFTER customer_id,
  ADD UNIQUE KEY uq_crowdfunding_income_withdrawal_request (customer_id, client_request_id);
