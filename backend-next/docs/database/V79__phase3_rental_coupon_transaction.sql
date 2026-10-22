-- Phase 3：租赁订单优惠券快照与事务内核销。
SET NAMES utf8mb4;
ALTER TABLE order_header
  ADD COLUMN coupon_grant_id BIGINT NULL,
  ADD COLUMN discount_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  ADD CONSTRAINT fk_order_coupon_grant FOREIGN KEY (coupon_grant_id) REFERENCES coupon_grant(id),
  ADD CONSTRAINT ck_order_discount_amount CHECK (discount_amount >= 0);
CREATE INDEX idx_order_coupon_grant ON order_header(coupon_grant_id);
