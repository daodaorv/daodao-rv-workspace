-- Phase 1：用户车辆收藏和短时库存锁定。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS vehicle_favorite (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  vehicle_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_vehicle_favorite_user FOREIGN KEY (user_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_vehicle_favorite_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  UNIQUE KEY uk_vehicle_favorite_user_vehicle(user_id,vehicle_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户车辆收藏';

CREATE TABLE IF NOT EXISTS vehicle_inventory_lock (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  lock_no VARCHAR(64) NOT NULL UNIQUE,
  user_id BIGINT NOT NULL,
  vehicle_id BIGINT NOT NULL,
  order_no VARCHAR(64) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  expires_at DATETIME(3) NOT NULL,
  released_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_vehicle_lock_user FOREIGN KEY (user_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_vehicle_lock_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT ck_vehicle_lock_status CHECK(status IN ('active','released','expired')),
  CONSTRAINT ck_vehicle_lock_dates CHECK(end_date >= start_date),
  KEY idx_vehicle_lock_lookup(vehicle_id,status,start_date,end_date),
  KEY idx_vehicle_lock_user(user_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='车辆库存短时锁定';
