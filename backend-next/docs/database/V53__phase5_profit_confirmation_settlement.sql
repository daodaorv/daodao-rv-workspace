-- Phase 5：分润确认与受控内部结算。
-- confirmed 仍表示人工确认的内部应计；recorded 仅表示内部结算已登记，不代表外部收益到账。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS finance_profit_settlement (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  settlement_no VARCHAR(64) NOT NULL UNIQUE,
  beneficiary_type VARCHAR(32) NOT NULL,
  beneficiary_id BIGINT NOT NULL,
  amount DECIMAL(18,2) NOT NULL,
  ledger_count INT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'prepared',
  note VARCHAR(500) NULL,
  created_by BIGINT NOT NULL,
  approved_by BIGINT NULL,
  recorded_by BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  approved_at DATETIME(3) NULL,
  recorded_at DATETIME(3) NULL,
  CONSTRAINT fk_profit_settlement_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_profit_settlement_approver FOREIGN KEY (approved_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_profit_settlement_recorder FOREIGN KEY (recorded_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_profit_settlement_amount CHECK (amount > 0),
  CONSTRAINT ck_profit_settlement_status CHECK (status IN ('prepared','approved','recorded','rejected')),
  KEY idx_profit_settlement_beneficiary (beneficiary_type,beneficiary_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='分润受控内部结算批次';

ALTER TABLE finance_profit_ledger ADD COLUMN settlement_id BIGINT NULL;
ALTER TABLE finance_profit_ledger ADD CONSTRAINT fk_profit_ledger_settlement FOREIGN KEY (settlement_id) REFERENCES finance_profit_settlement(id);
ALTER TABLE finance_profit_ledger ADD KEY idx_profit_ledger_settlement (settlement_id,status);

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2145,'分润结算',0,20,'finance-profit-settlement','finance/profit/settlement','FinanceProfitSettlement',1,0,'C','0','0','business:profit:settle','money','admin',NOW(),'分润确认和受控内部结算';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2145;
