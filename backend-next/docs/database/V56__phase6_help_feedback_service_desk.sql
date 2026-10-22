-- Phase 6：小程序帮助反馈与 PC 客服工作台。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS help_feedback (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  feedback_no VARCHAR(64) NOT NULL UNIQUE,
  account_id BIGINT NOT NULL,
  source VARCHAR(24) NOT NULL DEFAULT 'miniprogram',
  category VARCHAR(48) NOT NULL,
  title VARCHAR(160) NOT NULL,
  content VARCHAR(4000) NOT NULL,
  contact_phone VARCHAR(32) NULL,
  images_json LONGTEXT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  priority VARCHAR(16) NOT NULL DEFAULT 'normal',
  assignee_id BIGINT NULL,
  tags_json LONGTEXT NULL,
  order_no VARCHAR(64) NULL,
  vehicle_id BIGINT NULL,
  after_sales_id BIGINT NULL,
  first_response_due_at DATETIME(3) NULL,
  resolved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_help_feedback_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_help_feedback_assignee FOREIGN KEY (assignee_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_help_feedback_status CHECK (status IN ('pending','assigned','in_progress','resolved','closed')),
  CONSTRAINT ck_help_feedback_priority CHECK (priority IN ('normal','high','urgent')),
  KEY idx_help_feedback_queue (status,priority,created_at),
  KEY idx_help_feedback_account (account_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='小程序帮助反馈客服台账';

CREATE TABLE IF NOT EXISTS help_feedback_action (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  feedback_id BIGINT NOT NULL,
  action_type VARCHAR(24) NOT NULL,
  from_status VARCHAR(24) NULL,
  to_status VARCHAR(24) NULL,
  note VARCHAR(2000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_help_feedback_action_feedback FOREIGN KEY (feedback_id) REFERENCES help_feedback(id),
  CONSTRAINT fk_help_feedback_action_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  KEY idx_help_feedback_action (feedback_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='帮助反馈客服处理记录';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2022,'帮助反馈',0,23,'help-feedback','content/help-feedback/index','HelpFeedback',1,0,'C','0','0','content:customer_service:list','service','admin',NOW(),'小程序帮助反馈客服工作台';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2022;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2148,'客服反馈维护',2022,1,'#','','',1,0,'F','0','0','content:customer_service:manage','#','admin',NOW(),'分派、状态流转和处理记录';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2148;
