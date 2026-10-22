-- 收口小程序普通租赁契约：保存取还车、保险、附加服务和联系人冻结快照。
ALTER TABLE order_header
  ADD COLUMN pickup_store_id BIGINT NULL AFTER vehicle_id,
  ADD COLUMN return_store_id BIGINT NULL AFTER pickup_store_id,
  ADD COLUMN pickup_time DATETIME(3) NULL AFTER rental_start_date,
  ADD COLUMN return_time DATETIME(3) NULL AFTER pickup_time,
  ADD COLUMN insurance_type VARCHAR(40) NULL,
  ADD COLUMN insurance_plan_id VARCHAR(80) NULL,
  ADD COLUMN insurance_plan_name VARCHAR(160) NULL,
  ADD COLUMN insurance_fee DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN service_fee DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN additional_services JSON NULL,
  ADD COLUMN contact_name VARCHAR(120) NULL,
  ADD COLUMN contact_phone VARCHAR(40) NULL;

ALTER TABLE order_header
  ADD KEY idx_order_pickup_time (pickup_store_id, pickup_time),
  ADD KEY idx_order_return_time (return_store_id, return_time);
