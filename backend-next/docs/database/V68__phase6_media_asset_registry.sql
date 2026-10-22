-- Phase 6：媒体资产登记。当前使用本地受控存储，后续可替换 OSS 适配器。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS media_asset (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  owner_id BIGINT NOT NULL,
  domain VARCHAR(32) NOT NULL,
  storage_key VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NULL,
  content_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_media_asset_owner FOREIGN KEY (owner_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_media_asset_size CHECK (size_bytes > 0),
  CONSTRAINT ck_media_asset_status CHECK (status IN ('active','hidden','deleted')),
  KEY idx_media_asset_owner (owner_id,domain,status),
  KEY idx_media_asset_storage_key (storage_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='受控媒体资产登记';
