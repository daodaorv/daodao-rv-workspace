-- Phase 2：履约售后事件，赔付与资金流水留到 Phase 5。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS fulfillment_after_sales_case (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  case_no VARCHAR(40) NOT NULL,
  order_id BIGINT NOT NULL,
  task_id BIGINT NULL,
  case_type VARCHAR(24) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description VARCHAR(2000) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  resolution VARCHAR(2000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_after_sales_order FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_after_sales_task FOREIGN KEY (task_id) REFERENCES fulfillment_task(id),
  CONSTRAINT fk_after_sales_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_after_sales_type CHECK (case_type IN ('damage','complaint','lost_item','service_quality','other')),
  CONSTRAINT ck_after_sales_status CHECK (status IN ('open','in_progress','resolved','closed')),
  UNIQUE KEY uk_after_sales_no (case_no),
  KEY idx_after_sales_order (order_id, created_at),
  KEY idx_after_sales_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='履约售后事件';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2009,'售后事件',0,9,'after-sales','order/after-sales/index','','AfterSales',1,0,'C','0','0','business:after-sales:list','service','admin',NOW(),'履约售后事件工作台';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2126,'售后事件处理',2009,1,'#','','','',1,0,'F','0','0','business:after-sales:manage','#','admin',NOW(),'创建和推进售后事件';
