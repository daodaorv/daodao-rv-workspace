-- 新入库但尚未核实类型的车辆保持待完善，不默认归入任一业务类型。
ALTER TABLE "VehicleModelCatalog" ALTER COLUMN "type" SET DEFAULT '';
