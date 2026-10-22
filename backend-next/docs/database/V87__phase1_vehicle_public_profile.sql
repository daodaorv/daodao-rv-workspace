-- Phase 1：小程序车辆公开展示档案，公开编号与内部车辆主键分离。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS vehicle_public_profile (
  vehicle_id BIGINT PRIMARY KEY,
  public_code VARCHAR(48) NOT NULL UNIQUE,
  cover_asset_id BIGINT NULL,
  gallery_json JSON NOT NULL,
  equipment_json JSON NOT NULL,
  features_json JSON NOT NULL,
  services_json JSON NOT NULL,
  rich_content_json JSON NOT NULL,
  seats INT NOT NULL DEFAULT 0,
  basic_insurance DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_vehicle_public_profile_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT ck_vehicle_public_profile_status CHECK (status IN ('draft','published','offline')),
  CONSTRAINT ck_vehicle_public_profile_seats CHECK (seats >= 0),
  CONSTRAINT ck_vehicle_public_profile_insurance CHECK (basic_insurance >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='小程序车辆公开展示档案';

INSERT INTO vehicle_public_profile(vehicle_id,public_code,gallery_json,equipment_json,features_json,services_json,rich_content_json,seats,basic_insurance,status)
SELECT v.id, CONCAT('vehicle-', v.id), JSON_ARRAY(), JSON_ARRAY(), JSON_ARRAY(), JSON_ARRAY(), JSON_OBJECT('schema','daodaorv.rich-content','blocks',JSON_ARRAY()), 0, 0.00, 'draft'
FROM vehicle v LEFT JOIN vehicle_public_profile p ON p.vehicle_id=v.id WHERE p.vehicle_id IS NULL;
