-- Phase 2：履约统一验收记录。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS fulfillment_acceptance_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  task_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  result VARCHAR(24) NOT NULL,
  customer_confirmed TINYINT(1) NOT NULL,
  vehicle_condition VARCHAR(1000) NOT NULL,
  exception_summary VARCHAR(1000) NULL,
  notes VARCHAR(1000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_acceptance_task FOREIGN KEY (task_id) REFERENCES fulfillment_task(id),
  CONSTRAINT fk_acceptance_order FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_acceptance_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_acceptance_result CHECK (result IN ('passed','passed_with_exception','failed')),
  UNIQUE KEY uk_acceptance_task (task_id),
  KEY idx_acceptance_order (order_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='履约统一验收记录';

INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2125,'履约统一验收',2008,8,'#','','','',1,0,'F','0','0','business:fulfillment:acceptance','#','admin',NOW(),'提交履约统一验收结果';
