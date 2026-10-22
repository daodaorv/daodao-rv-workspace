-- Phase 4：托管申请、车辆绑定与核验准入。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS hosting_application (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  application_no VARCHAR(48) NOT NULL UNIQUE,
  customer_id BIGINT NOT NULL,
  description VARCHAR(2000) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'submitted',
  operator_id BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_hosting_customer FOREIGN KEY (customer_id) REFERENCES customer_profile(id),
  CONSTRAINT fk_hosting_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_hosting_status CHECK (status IN ('submitted','reviewing','approved','verify_pending','verified','operating','rejected')),
  KEY idx_hosting_customer_status (customer_id,status,created_at),
  KEY idx_hosting_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='托管申请';

CREATE TABLE IF NOT EXISTS hosting_vehicle_binding (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  application_id BIGINT NOT NULL,
  vehicle_id BIGINT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'bound',
  bound_by BIGINT NOT NULL,
  bound_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_hosting_binding_application FOREIGN KEY (application_id) REFERENCES hosting_application(id),
  CONSTRAINT fk_hosting_binding_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicle(id),
  CONSTRAINT fk_hosting_binding_operator FOREIGN KEY (bound_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_hosting_binding_status CHECK (status IN ('bound','released')),
  UNIQUE KEY uk_hosting_application_vehicle (application_id,vehicle_id),
  KEY idx_hosting_vehicle_status (vehicle_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='托管车辆绑定';

INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2012,'托管申请',0,12,'hosting-applications','hosting/application/index','HostingApplication',1,0,'C','0','0','business:hosting:list','management','admin',NOW(),'托管申请审核、核验和车辆绑定';
INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2135,'托管申请维护',2012,1,'#','','',1,0,'F','0','0','business:hosting:manage','#','admin',NOW(),'推进托管申请状态';
