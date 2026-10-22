-- Phase 2 第一切片：租赁订单基础快照与车辆日期锁定。
ALTER TABLE order_header
  ADD COLUMN vehicle_id BIGINT NULL AFTER user_id,
  ADD COLUMN rental_start_date DATE NULL AFTER vehicle_id,
  ADD COLUMN rental_end_date DATE NULL AFTER rental_start_date,
  ADD COLUMN idempotency_key VARCHAR(120) NULL AFTER status,
  ADD CONSTRAINT fk_order_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  ADD KEY idx_order_vehicle_dates (vehicle_id, rental_start_date, rental_end_date, status),
  ADD UNIQUE KEY uk_order_customer_idempotency (user_id, idempotency_key);
