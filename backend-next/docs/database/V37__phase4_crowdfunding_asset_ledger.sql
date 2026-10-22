-- Phase 4：众筹项目、份额、挂牌和成交台账。支付与收益到账由后续财务域推进。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS crowdfunding_project (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  project_no VARCHAR(48) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  vehicle_id BIGINT NOT NULL,
  total_shares INT NOT NULL,
  share_price DECIMAL(12,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft',
  risk_version VARCHAR(64) NOT NULL DEFAULT 'crowdfunding-risk-v1',
  description VARCHAR(4000) NOT NULL,
  operator_id BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_crowdfunding_project_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT fk_crowdfunding_project_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_crowdfunding_project_status CHECK (status IN ('draft','reviewing','募集','operating','closed','rejected')),
  CONSTRAINT ck_crowdfunding_project_shares CHECK (total_shares > 0),
  CONSTRAINT ck_crowdfunding_project_price CHECK (share_price >= 0),
  KEY idx_crowdfunding_project_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹项目';

CREATE TABLE IF NOT EXISTS crowdfunding_holding (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  project_id BIGINT NOT NULL,
  customer_id BIGINT NOT NULL,
  shares INT NOT NULL,
  source VARCHAR(24) NOT NULL DEFAULT 'subscription',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_crowdfunding_holding_project FOREIGN KEY (project_id) REFERENCES crowdfunding_project(id),
  CONSTRAINT fk_crowdfunding_holding_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_crowdfunding_holding_shares CHECK (shares > 0),
  UNIQUE KEY uk_crowdfunding_holding_owner (project_id,customer_id),
  KEY idx_crowdfunding_holding_customer (customer_id,project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹持仓台账';

CREATE TABLE IF NOT EXISTS crowdfunding_listing (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  project_id BIGINT NOT NULL,
  seller_customer_id BIGINT NOT NULL,
  shares INT NOT NULL,
  price_per_share DECIMAL(12,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'listed',
  rule_version VARCHAR(64) NOT NULL DEFAULT 'crowdfunding-exit-v1',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  closed_at DATETIME(3) NULL,
  CONSTRAINT fk_crowdfunding_listing_project FOREIGN KEY (project_id) REFERENCES crowdfunding_project(id),
  CONSTRAINT fk_crowdfunding_listing_seller FOREIGN KEY (seller_customer_id) REFERENCES customer_profile(id),
  CONSTRAINT ck_crowdfunding_listing_status CHECK (status IN ('listed','sold','cancelled')),
  CONSTRAINT ck_crowdfunding_listing_shares CHECK (shares > 0),
  CONSTRAINT ck_crowdfunding_listing_price CHECK (price_per_share >= 0),
  KEY idx_crowdfunding_listing_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='众筹份额挂牌';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2013,'众筹资产',0,13,'crowdfunding','crowdfunding/index','Crowdfunding',1,0,'C','0','0','business:crowdfunding:list','money','admin',NOW(),'众筹项目、份额、挂牌和持仓台账';
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2136,'众筹项目维护',2013,1,'#','','',1,0,'F','0','0','business:crowdfunding:manage','#','admin',NOW(),'审核及推进众筹项目状态';
