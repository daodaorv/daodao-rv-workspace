-- Phase 6：社区内容审核台账。
-- 只有 approved 内容允许进入用户侧公开读取；rejected/offline 不代表删除原始内容。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS content_post (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  post_no VARCHAR(64) NOT NULL UNIQUE,
  author_id BIGINT NOT NULL,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  asset_ids JSON NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'submitted',
  rejection_reason VARCHAR(1000) NULL,
  reviewed_by BIGINT NULL,
  reviewed_at DATETIME(3) NULL,
  published_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_content_post_author FOREIGN KEY (author_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_content_post_reviewer FOREIGN KEY (reviewed_by) REFERENCES sys_user(user_id),
  CONSTRAINT ck_content_post_status CHECK (status IN ('draft','submitted','approved','rejected','offline')),
  KEY idx_content_post_review (status,created_at),
  KEY idx_content_post_author (author_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区内容审核台账';

CREATE TABLE IF NOT EXISTS content_review (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  post_id BIGINT NOT NULL,
  from_status VARCHAR(24) NOT NULL,
  to_status VARCHAR(24) NOT NULL,
  reason VARCHAR(1000) NULL,
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_content_review_post FOREIGN KEY (post_id) REFERENCES content_post(id),
  CONSTRAINT fk_content_review_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  KEY idx_content_review_post (post_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区内容审核动作记录';

INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2020,'内容审核',0,21,'content-review','content/review/index','ContentReview',1,0,'C','0','0','business:content:list','edit','admin',NOW(),'社区内容审核台账';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2020;
INSERT IGNORE INTO sys_menu(menu_id,menu_name,parent_id,order_num,path,component,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2146,'内容审核维护',2020,1,'#','','',1,0,'F','0','0','business:content:manage','#','admin',NOW(),'审核通过、驳回和下线社区内容';
INSERT IGNORE INTO sys_role_menu(role_id,menu_id) SELECT 1,menu_id FROM sys_menu WHERE menu_id=2146;
