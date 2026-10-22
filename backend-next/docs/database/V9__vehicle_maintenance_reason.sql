-- 新系统车辆运营约束：维修原因与运营状态分离。
SET NAMES utf8mb4;
ALTER TABLE vehicle ADD COLUMN operation_reason VARCHAR(255) NULL AFTER operation_status;
