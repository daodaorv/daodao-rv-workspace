-- Phase 5：分润规则快照与应计台账。
-- accrued 仅代表系统内部应计，不代表收益已到账。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_profit_rule (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  rule_no VARCHAR(64) NOT NULL UNIQUE,
  rule_name VARCHAR(120) NOT NULL,
  source_type VARCHAR(32) NOT NULL,
  beneficiary_type VARCHAR(32) NOT NULL,
  beneficiary_id BIGINT NULL,
  rate DECIMAL(8,5) NOT NULL DEFAULT 0.00000,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  version INT NOT NULL DEFAULT 1,
  effective_from DATETIME(3) NOT NULL,
  effective_to DATETIME(3) NULL,
  created_by BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_profit_rule_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_profit_rule_rate CHECK (rate >= 0 AND rate <= 1),
  CONSTRAINT ck_profit_rule_status CHECK (status IN ('active','inactive')),
  KEY idx_profit_rule_lookup (source_type,beneficiary_type,status,effective_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='分润规则';

CREATE TABLE IF NOT EXISTS finance_profit_ledger (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  ledger_no VARCHAR(64) NOT NULL UNIQUE,
  rule_id BIGINT NOT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_id BIGINT NOT NULL,
  beneficiary_type VARCHAR(32) NOT NULL,
  beneficiary_id BIGINT NULL,
  gross_amount DECIMAL(18,2) NOT NULL,
  rate_snapshot DECIMAL(8,5) NOT NULL,
  profit_amount DECIMAL(18,2) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'accrued',
  note VARCHAR(500) NULL,
  created_by BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_profit_ledger_rule FOREIGN KEY (rule_id) REFERENCES finance_profit_rule(id),
  CONSTRAINT fk_profit_ledger_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_profit_ledger_amount CHECK (gross_amount >= 0 AND profit_amount >= 0),
  CONSTRAINT ck_profit_ledger_status CHECK (status IN ('accrued','confirmed','cancelled')),
  UNIQUE KEY uk_profit_ledger_source (rule_id,source_type,source_id,beneficiary_type,beneficiary_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='分润应计台账';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2016,'分润台账',0,16,'finance-profit','finance/profit/index','FinanceProfit',1,0,'C','0','0','business:profit:list','money','admin',NOW(),'分润规则与应计台账';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2016;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2141,'分润规则维护',2016,1,'#','','',1,0,'F','0','0','business:profit:manage','#','admin',NOW(),'维护分润比例规则';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2141;
