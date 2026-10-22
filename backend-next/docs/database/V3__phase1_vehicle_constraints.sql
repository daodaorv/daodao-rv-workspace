-- 新系统 Phase 1：车辆主档约束。
-- 车牌允许为空，但填写后必须唯一；空字符串统一由 API 归一化为 NULL。
SET NAMES utf8mb4;
ALTER TABLE vehicle ADD UNIQUE KEY uk_vehicle_plate_no (plate_no);
