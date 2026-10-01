-- 新服务预约以合作方报价审核结果为准；旧规则仅保留历史快照引用。
ALTER TABLE "CooperationServiceOrder" ALTER COLUMN "ruleId" DROP NOT NULL;
