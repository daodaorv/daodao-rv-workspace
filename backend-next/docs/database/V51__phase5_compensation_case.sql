-- Phase 5：赔付申请、审核和付款凭证台账。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_compensation_case (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  case_no VARCHAR(64) NOT NULL UNIQUE,
  claimant_type VARCHAR(32) NOT NULL,
  claimant_id BIGINT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'CNY',
  reason VARCHAR(1000) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'reported',
  payment_channel VARCHAR(32) NULL,
  external_reference VARCHAR(128) NULL,
  proof_url VARCHAR(500) NULL,
  paid_at DATETIME(3) NULL,
  review_reason VARCHAR(500) NULL,
  created_by BIGINT NOT NULL,
  reviewed_by BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  CONSTRAINT fk_compensation_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_compensation_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_compensation_amount CHECK (amount > 0),
  CONSTRAINT ck_compensation_status CHECK (status IN ('reported','approved','rejected','paid_recorded','cancelled')),
  UNIQUE KEY uk_compensation_source (claimant_type,claimant_id,source_type,source_id),
  KEY idx_compensation_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='赔付申请和付款凭证台账';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2018,'赔付管理',0,18,'finance-compensation','finance/compensation/index','FinanceCompensation',1,0,'C','0','0','business:compensation:list','money','admin',NOW(),'赔付申请、审核和付款凭证';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2018;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2143,'赔付维护',2018,1,'#','','',1,0,'F','0','0','business:compensation:manage','#','admin',NOW(),'审核赔付和登记付款凭证';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2143;
