-- Phase 6：通知模板、通知记录与已读台账。
-- 本批只记录应用内通知台账，不代表短信、微信或第三方渠道已真实送达。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS notification_template (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  template_code VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  channel VARCHAR(24) NOT NULL DEFAULT 'in_app',
  title_template VARCHAR(200) NOT NULL,
  content_template TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_notification_template_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_notification_template_channel CHECK (channel IN ('in_app','sms','wechat')),
  CONSTRAINT ck_notification_template_status CHECK (status IN ('draft','active','offline')),
  KEY idx_notification_template_status (status,channel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知模板';

CREATE TABLE IF NOT EXISTS notification_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  template_id BIGINT NULL,
  recipient_account_id BIGINT NOT NULL,
  channel VARCHAR(24) NOT NULL DEFAULT 'in_app',
  title VARCHAR(200) NOT NULL,
  content TEXT NOT NULL,
  business_type VARCHAR(64) NULL,
  business_id VARCHAR(80) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  sent_at DATETIME(3) NULL,
  read_at DATETIME(3) NULL,
  failure_reason VARCHAR(500) NULL,
  operator_id BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_notification_record_template FOREIGN KEY (template_id) REFERENCES notification_template(id),
  CONSTRAINT fk_notification_record_recipient FOREIGN KEY (recipient_account_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_notification_record_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_notification_record_channel CHECK (channel IN ('in_app','sms','wechat')),
  CONSTRAINT ck_notification_record_status CHECK (status IN ('pending','sent','read','failed')),
  KEY idx_notification_record_recipient (recipient_account_id,status,created_at),
  KEY idx_notification_record_status (status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='通知记录';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2025,'通知运营',0,26,'notifications','operations/notifications/index','Notifications',1,0,'C','0','0','business:notification:list','message', 'admin',NOW(),'通知模板和通知记录';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2025;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2151,'通知运营维护',2025,1,'#','','',1,0,'F','0','0','business:notification:manage','#','admin',NOW(),'通知模板启停、发送和失败登记';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2151;
