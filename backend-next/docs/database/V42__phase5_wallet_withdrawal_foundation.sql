-- Phase 5 财务基础：钱包余额快照、不可变流水、提现申请。暂不连接真实支付渠道。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS customer_wallet (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  customer_id BIGINT NOT NULL UNIQUE,
  available_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  frozen_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  currency CHAR(3) NOT NULL DEFAULT 'CNY',
  version BIGINT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_customer_wallet_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_customer_wallet_available CHECK (available_amount >= 0),
  CONSTRAINT ck_customer_wallet_frozen CHECK (frozen_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='客户钱包账户';
CREATE TABLE IF NOT EXISTS customer_wallet_entry (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  entry_no VARCHAR(64) NOT NULL UNIQUE,
  wallet_id BIGINT NOT NULL,
  customer_id BIGINT NOT NULL,
  direction VARCHAR(12) NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  balance_after DECIMAL(18,2) NOT NULL,
  reference_type VARCHAR(48) NOT NULL,
  reference_id BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_wallet_entry_wallet FOREIGN KEY (wallet_id) REFERENCES customer_wallet(id),
  CONSTRAINT fk_wallet_entry_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_wallet_entry_direction CHECK (direction IN ('credit','debit','freeze','unfreeze')),
  CONSTRAINT ck_wallet_entry_amount CHECK (amount > 0),
  KEY idx_wallet_entry_customer (customer_id,created_at),
  UNIQUE KEY uk_wallet_entry_reference (reference_type,reference_id,direction)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='客户钱包不可变流水';
CREATE TABLE IF NOT EXISTS customer_withdrawal_request (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  withdrawal_no VARCHAR(64) NOT NULL UNIQUE,
  customer_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  method VARCHAR(24) NOT NULL,
  account_masked VARCHAR(120) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT NULL,
  review_reason VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  CONSTRAINT fk_withdrawal_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT fk_withdrawal_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_withdrawal_status CHECK (status IN ('pending','approved','rejected','paid')),
  CONSTRAINT ck_withdrawal_amount CHECK (amount > 0),
  KEY idx_withdrawal_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='客户提现申请';
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2015,'财务资金',0,15,'finance-wallet','finance/wallet/index','FinanceWallet',1,0,'C','0','0','business:finance:list','money','admin',NOW(),'钱包、不可变流水和提现申请查询';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2015;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2140,'提现审核',2015,1,'#','','',1,0,'F','0','0','business:finance:review','#','admin',NOW(),'审核提现申请，不代表银行付款';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2140;
