-- Phase 5：供应商应付内部台账；paid_recorded 仅表示外部付款凭证已登记。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_supplier_payable (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  payable_no VARCHAR(64) NOT NULL UNIQUE,
  supplier_id BIGINT NOT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'CNY',
  status VARCHAR(24) NOT NULL DEFAULT 'accrued',
  payment_channel VARCHAR(32) NULL,
  external_reference VARCHAR(128) NULL,
  proof_url VARCHAR(500) NULL,
  paid_at DATETIME(3) NULL,
  note VARCHAR(500) NULL,
  created_by BIGINT NOT NULL,
  reviewed_by BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  CONSTRAINT fk_supplier_payable_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_supplier_payable_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_supplier_payable_amount CHECK (amount > 0),
  CONSTRAINT ck_supplier_payable_status CHECK (status IN ('accrued','approved','paid_recorded','cancelled')),
  UNIQUE KEY uk_supplier_payable_source (supplier_id,source_type,source_id),
  KEY idx_supplier_payable_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='供应商应付台账';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2017,'供应商应付',0,17,'finance-payable','finance/payable/index','FinancePayable',1,0,'C','0','0','business:payable:list','money','admin',NOW(),'供应商应付台账和付款凭证';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2017;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2142,'供应商应付维护',2017,1,'#','','',1,0,'F','0','0','business:payable:manage','#','admin',NOW(),'审核应付和登记付款凭证';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2142;
