-- Phase 4：众筹挂牌幂等字段，避免客户端重试产生重复挂牌。
SET NAMES utf8mb4;
ALTER TABLE crowdfunding_listing
  ADD COLUMN listing_no VARCHAR(48) NULL,
  ADD COLUMN client_request_id VARCHAR(80) NULL;
UPDATE crowdfunding_listing SET listing_no=CONCAT('LEGACY-',id) WHERE listing_no IS NULL;
ALTER TABLE crowdfunding_listing MODIFY listing_no VARCHAR(48) NOT NULL;
ALTER TABLE crowdfunding_listing ADD UNIQUE KEY uk_crowdfunding_listing_no (listing_no);
ALTER TABLE crowdfunding_listing ADD UNIQUE KEY uk_crowdfunding_listing_request (seller_customer_id,client_request_id);
