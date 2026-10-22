-- 车辆运营日历：记录租赁、维修、停放、托管自用等不可运营区间。
CREATE TABLE vehicle_operation_calendar (
  id BIGINT NOT NULL AUTO_INCREMENT,
  vehicle_id BIGINT NOT NULL,
  constraint_type VARCHAR(32) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  source_type VARCHAR(32) NULL,
  source_id BIGINT NULL,
  operator_id BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_calendar_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT ck_calendar_date_range CHECK (end_date >= start_date),
  KEY idx_calendar_vehicle_date (vehicle_id, start_date, end_date, status),
  KEY idx_calendar_constraint (constraint_type, status, start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
