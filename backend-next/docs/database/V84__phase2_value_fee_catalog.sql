-- 客户可购买的统一增值费用目录；客户端只能提交目录 ID，不能提交价格事实。
CREATE TABLE value_fee (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(80) NOT NULL UNIQUE,
  fee_type VARCHAR(32) NOT NULL,
  name VARCHAR(160) NOT NULL,
  pricing_unit VARCHAR(24) NOT NULL DEFAULT 'per_order',
  price DECIMAL(18,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  effective_from DATETIME(3) NOT NULL,
  effective_to DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_value_fee_lookup (fee_type,status,effective_from,effective_to)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
