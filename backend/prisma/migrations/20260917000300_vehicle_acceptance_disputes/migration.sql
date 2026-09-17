-- 扩展状态，不更改任何历史签字或内容版本。
ALTER TABLE "VehicleAcceptance" DROP CONSTRAINT "VehicleAcceptance_status_valid";
ALTER TABLE "VehicleAcceptance" ADD CONSTRAINT "VehicleAcceptance_status_valid"
  CHECK ("status" IN ('draft', 'awaiting_signatures', 'completed', 'voided', 'disputed'));
