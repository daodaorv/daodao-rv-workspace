SET NAMES utf8mb4;
CREATE TABLE business_status_history (
  id BIGINT NOT NULL AUTO_INCREMENT,
  domain VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT NOT NULL,
  field_name VARCHAR(64) NOT NULL,
  from_value VARCHAR(255) NULL,
  to_value VARCHAR(255) NOT NULL,
  reason VARCHAR(500) NULL,
  operator_id BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id), KEY idx_status_history_entity (entity_type, entity_id, id), KEY idx_status_history_domain (domain, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE business_audit_log (
  id BIGINT NOT NULL AUTO_INCREMENT,
  domain VARCHAR(64) NOT NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id BIGINT NOT NULL,
  detail VARCHAR(1000) NULL,
  operator_id BIGINT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id), KEY idx_audit_entity (entity_type, entity_id, id), KEY idx_audit_domain (domain, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
