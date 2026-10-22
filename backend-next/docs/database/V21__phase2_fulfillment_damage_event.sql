-- Phase 2：还车现场异常/损伤记录。
-- 异常记录是履约证据，不直接改变任务或订单状态。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS fulfillment_damage_event (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  task_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  severity VARCHAR(24) NOT NULL,
  description VARCHAR(1000) NOT NULL,
  location VARCHAR(120) NULL,
  estimated_amount DECIMAL(18,2) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_damage_task FOREIGN KEY (task_id) REFERENCES fulfillment_task(id),
  CONSTRAINT fk_damage_order FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_damage_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_damage_severity CHECK (severity IN ('minor','major','critical')),
  CONSTRAINT ck_damage_status CHECK (status IN ('open','resolved')),
  CONSTRAINT ck_damage_amount CHECK (estimated_amount IS NULL OR estimated_amount >= 0),
  KEY idx_damage_order_status (order_id, status, created_at),
  KEY idx_damage_task (task_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='还车现场异常损伤记录';

INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2122,'还车异常记录',2008,5,'#','','','',1,0,'F','0','0','business:fulfillment:damage','#','admin',NOW(),'登记还车现场异常或车辆损伤';
