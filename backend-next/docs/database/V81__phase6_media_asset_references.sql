SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS media_asset_reference (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  asset_id BIGINT NOT NULL,
  owner_type VARCHAR(32) NOT NULL,
  owner_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_media_asset_reference_asset FOREIGN KEY (asset_id) REFERENCES media_asset(id),
  UNIQUE KEY uk_media_asset_reference (asset_id, owner_type, owner_id),
  KEY idx_media_asset_reference_owner (owner_type, owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='媒体资产业务引用关系';
