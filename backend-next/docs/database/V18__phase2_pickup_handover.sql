-- Phase 2：取车现场交接记录；记录提交后才允许任务完成并将订单置为 in_use。
CREATE TABLE IF NOT EXISTS fulfillment_pickup_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  task_id BIGINT NOT NULL UNIQUE,
  order_id BIGINT NOT NULL,
  customer_confirmed TINYINT(1) NOT NULL,
  odometer DECIMAL(12,2) NOT NULL,
  vehicle_condition VARCHAR(500) NOT NULL,
  fuel_level DECIMAL(5,2) NULL,
  notes VARCHAR(1000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_pickup_task FOREIGN KEY (task_id) REFERENCES fulfillment_task(id),
  CONSTRAINT fk_pickup_order FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_pickup_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2120,'取车交接完成',2008,3,'#','','','',1,0,'F','0','0','business:fulfillment:pickup','#','admin',NOW(),'提交取车现场交接记录并完成任务';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,2120 FROM sys_role WHERE role_id=1;
