-- Phase 4：托管用户自用预约，预约本身和车辆运营日历双重记录。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS hosting_self_use_booking (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  booking_no VARCHAR(64) NOT NULL UNIQUE,
  application_id BIGINT NOT NULL,
  vehicle_id BIGINT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'created',
  created_by BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_self_use_application FOREIGN KEY (application_id) REFERENCES hosting_application(id),
  CONSTRAINT fk_self_use_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT fk_self_use_user FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_self_use_dates CHECK (end_date >= start_date),
  CONSTRAINT ck_self_use_status CHECK (status IN ('created','cancelled','completed')),
  KEY idx_self_use_application (application_id,status), KEY idx_self_use_vehicle_dates (vehicle_id,start_date,end_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='托管车辆自用预约';
