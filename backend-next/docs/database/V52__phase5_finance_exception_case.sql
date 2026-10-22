-- Phase 5：财务异常工作台。异常处理只记录调查与处置，不自动修改任何资金业务状态。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_exception_case (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  exception_no VARCHAR(64) NOT NULL UNIQUE,
  exception_type VARCHAR(48) NOT NULL,
  severity VARCHAR(16) NOT NULL DEFAULT 'medium',
  source_type VARCHAR(48) NOT NULL,
  source_id BIGINT NULL,
  title VARCHAR(160) NOT NULL,
  detail VARCHAR(2000) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  resolution_note VARCHAR(1000) NULL,
  created_by BIGINT NOT NULL,
  assigned_to BIGINT NULL,
  resolved_by BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  resolved_at DATETIME(3) NULL,
  CONSTRAINT fk_finance_exception_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_finance_exception_assignee FOREIGN KEY (assigned_to) REFERENCES sys_user(user_id),
  CONSTRAINT fk_finance_exception_resolver FOREIGN KEY (resolved_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_finance_exception_severity CHECK (severity IN ('low','medium','high','critical')),
  CONSTRAINT ck_finance_exception_status CHECK (status IN ('open','investigating','resolved','ignored')),
  KEY idx_finance_exception_status (status,severity,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='财务异常调查与处置台账';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2019,'财务异常',0,19,'finance-exception','finance/exception/index','FinanceException',1,0,'C','0','0','business:exception:list','warning','admin',NOW(),'财务异常调查与处置台账，不自动修改资金状态';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2019;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2144,'财务异常维护',2019,1,'#','','',1,0,'F','0','0','business:exception:manage','#','admin',NOW(),'创建、调查、关闭和忽略财务异常';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2144;
