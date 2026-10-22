-- 众筹交易准备台账。pending_payment 只能由真实支付/财务域推进，后台不提供伪造 completed 的动作。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS crowdfunding_trade (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  trade_no VARCHAR(48) NOT NULL UNIQUE,
  listing_id BIGINT NOT NULL,
  project_id BIGINT NOT NULL,
  seller_customer_id BIGINT NOT NULL,
  buyer_customer_id BIGINT NOT NULL,
  shares INT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending_payment',
  payment_reference VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at DATETIME(3) NULL,
  CONSTRAINT fk_crowdfunding_trade_listing FOREIGN KEY (listing_id) REFERENCES crowdfunding_listing(id),
  CONSTRAINT fk_crowdfunding_trade_project FOREIGN KEY (project_id) REFERENCES crowdfunding_project(id),
  CONSTRAINT fk_crowdfunding_trade_seller FOREIGN KEY (seller_customer_id) REFERENCES customer_profile(id),
  CONSTRAINT fk_crowdfunding_trade_buyer FOREIGN KEY (buyer_customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_crowdfunding_trade_status CHECK (status IN ('pending_payment','completed','cancelled')),
  CONSTRAINT ck_crowdfunding_trade_shares CHECK (shares > 0),
  CONSTRAINT ck_crowdfunding_trade_amount CHECK (amount >= 0),
  CONSTRAINT ck_crowdfunding_trade_parties CHECK (seller_customer_id <> buyer_customer_id),
  UNIQUE KEY uk_crowdfunding_trade_listing (listing_id),
  KEY idx_crowdfunding_trade_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹交易准备台账';
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2139,'众筹交易台账',2014,3,'#','','',1,0,'F','0','0','business:crowdfunding:list','#','admin',NOW(),'交易意向及支付核验状态';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2139;
