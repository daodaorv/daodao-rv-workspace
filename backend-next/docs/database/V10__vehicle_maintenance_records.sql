-- 新系统车辆维修记录。
SET NAMES utf8mb4;
CREATE TABLE vehicle_maintenance (
  id BIGINT NOT NULL AUTO_INCREMENT,
  vehicle_id BIGINT NOT NULL,
  reason VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_vehicle_maintenance_vehicle (vehicle_id, status),
  CONSTRAINT fk_vehicle_maintenance_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
