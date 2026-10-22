-- Phase 6：小程序页面装修版本与公开读取。
-- 草稿不影响公开内容；只有 published 版本可由用户侧读取。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS content_page_revision (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  page_key VARCHAR(48) NOT NULL,
  title VARCHAR(160) NOT NULL,
  channel VARCHAR(32) NOT NULL DEFAULT 'miniprogram',
  description VARCHAR(500) NULL,
  blocks_json LONGTEXT NOT NULL,
  version_no INT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  created_by BIGINT NOT NULL,
  published_by BIGINT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  published_at DATETIME(3) NULL,
  CONSTRAINT fk_content_page_creator FOREIGN KEY (created_by) REFERENCES sys_user(user_id),
  CONSTRAINT fk_content_page_publisher FOREIGN KEY (published_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_content_page_status CHECK (status IN ('draft','published','offline')),
  CONSTRAINT uq_content_page_version UNIQUE (page_key,version_no),
  KEY idx_content_page_latest (page_key,status,version_no),
  KEY idx_content_page_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='小程序页面装修版本';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2021,'页面装修',0,22,'content-pages','content/pages/index','ContentPages',1,0,'C','0','0','business:content:page:list','guide','admin',NOW(),'小程序页面装修版本管理';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2021;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2147,'页面装修维护',2021,1,'#','','',1,0,'F','0','0','business:content:page:manage','#','admin',NOW(),'保存草稿、发布和下线页面装修';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2147;
