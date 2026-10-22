-- Phase 4：托管申请结构化字段与媒体引用。
SET NAMES utf8mb4;
ALTER TABLE hosting_application
  ADD COLUMN application_type VARCHAR(24) NOT NULL DEFAULT 'legacy' AFTER customer_id,
  ADD COLUMN owner_name VARCHAR(120) NULL AFTER application_type,
  ADD COLUMN owner_phone VARCHAR(32) NULL AFTER owner_name,
  ADD COLUMN city_id BIGINT NULL AFTER owner_phone,
  ADD COLUMN store_id BIGINT NULL AFTER city_id,
  ADD COLUMN license_asset_id BIGINT NULL AFTER store_id,
  ADD COLUMN photo_asset_ids_json JSON NULL AFTER license_asset_id,
  ADD COLUMN license_upload_session_id VARCHAR(80) NULL AFTER photo_asset_ids_json,
  ADD COLUMN photo_upload_session_id VARCHAR(80) NULL AFTER license_upload_session_id,
  ADD KEY idx_hosting_application_type (application_type,status,created_at),
  ADD KEY idx_hosting_application_store (store_id,status);
