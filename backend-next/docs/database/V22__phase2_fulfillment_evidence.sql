-- Phase 2：履约现场证据元数据。文件本体由后续受控媒体存储接入，本表不伪造上传成功。
SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS fulfillment_evidence (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  task_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  evidence_type VARCHAR(24) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  file_name VARCHAR(255) NULL,
  sha256 CHAR(64) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  operator_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_evidence_task FOREIGN KEY (task_id) REFERENCES fulfillment_task(id),
  CONSTRAINT fk_evidence_order FOREIGN KEY (order_id) REFERENCES order_header(id),
  CONSTRAINT fk_evidence_operator FOREIGN KEY (operator_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_evidence_type CHECK (evidence_type IN ('pickup_photo','return_photo','customer_signature','staff_signature','paper_record')),
  CONSTRAINT ck_evidence_status CHECK (status IN ('pending','accepted','rejected')),
  KEY idx_evidence_task (task_id, created_at),
  KEY idx_evidence_order (order_id, evidence_type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='履约现场证据元数据';

INSERT IGNORE INTO sys_menu (menu_id,menu_name,parent_id,order_num,path,component,query,route_name,is_frame,is_cache,menu_type,visible,status,perms,icon,create_by,create_time,remark)
SELECT 2123,'履约现场证据',2008,6,'#','','','',1,0,'F','0','0','business:fulfillment:evidence','#','admin',NOW(),'登记履约现场证据元数据';
