SET NAMES utf8mb4;
ALTER TABLE static_parking_renewal ADD COLUMN idempotency_key VARCHAR(120) NULL;
CREATE UNIQUE INDEX uk_parking_renewal_idempotency ON static_parking_renewal(application_id,idempotency_key);
