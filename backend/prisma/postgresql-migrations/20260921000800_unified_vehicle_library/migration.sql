ALTER TABLE "Vehicle" ADD COLUMN "businessUses" JSONB NOT NULL DEFAULT '["rental"]';
ALTER TABLE "StaticParkingVehicle" ADD COLUMN "libraryVehicleId" TEXT;
ALTER TABLE "StaticParkingVehicle" ADD CONSTRAINT "StaticParkingVehicle_libraryVehicleId_fkey" FOREIGN KEY ("libraryVehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reuse exact catalogue matches; preserve all existing vehicle facts.
UPDATE "Vehicle" v SET "modelCatalogId" = (
  SELECT m.id FROM "VehicleModelCatalog" m WHERE m.brand=v.brand AND m.model=v.model AND m.type=v.type ORDER BY m."createdAt",m.id LIMIT 1
) WHERE v."modelCatalogId" IS NULL;
INSERT INTO "VehicleModelCatalog" (id,code,name,brand,model,type,"defaultDailyPrice",seats,beds,transmission,"fuelType",description,image,images,features,tags,status,"updatedAt")
SELECT 'legacy-model-'||v.id,'LEGACY-'||v.id,v.name,v.brand,v.model,v.type,v."dailyPrice",v.seats,v.beds,v.transmission,v."fuelType",v.description,v.image,v.images,v.features,v.tags,'active',CURRENT_TIMESTAMP
FROM "Vehicle" v WHERE v."modelCatalogId" IS NULL;
UPDATE "Vehicle" SET "modelCatalogId"='legacy-model-'||id WHERE "modelCatalogId" IS NULL;
UPDATE "Vehicle" v SET "businessUses"='["rental","hosting"]' WHERE v."sourceType" IN ('hosting','owner_hosted') OR EXISTS (SELECT 1 FROM "HostingVehicleBinding" b WHERE b."vehicleId"=v.id);

-- Historical custody records retain their own ids; add a link to the master library.
UPDATE "StaticParkingVehicle" p SET "libraryVehicleId"=v.id FROM "Vehicle" v WHERE p.vin=v.vin;
INSERT INTO "VehicleModelCatalog" (id,code,name,brand,model,type,"defaultDailyPrice",images,features,tags,status,"updatedAt")
SELECT DISTINCT ON (p.vin) 'parking-model-'||p.id,'PARKING-'||p.id,p."vehicleName",'',p."vehicleName",plan."vehicleType",0,'[]','[]','[]','active',CURRENT_TIMESTAMP
FROM "StaticParkingVehicle" p JOIN "StaticParkingApplication" a ON a.id=p."applicationId" JOIN "StaticParkingPlan" plan ON plan.id=a."planId"
WHERE p."libraryVehicleId" IS NULL AND a."storeId" IS NOT NULL ORDER BY p.vin,p."checkedInAt",p.id;
INSERT INTO "Vehicle" (id,"modelCatalogId","storeId",name,brand,model,type,status,"dailyPrice",seats,beds,transmission,"fuelType",description,image,images,features,tags,"licensePlate",vin,"sourceType","businessUses","updatedAt")
SELECT DISTINCT ON (p.vin) 'parking-vehicle-'||p.id,'parking-model-'||p.id,a."storeId",p."vehicleName",'',p."vehicleName",plan."vehicleType",'offline',0,0,0,'unknown','unknown','历史静态托管车辆，规格待核验','','[]','[]','[]',p."licensePlate",p.vin,'hosting','["static_hosting"]',CURRENT_TIMESTAMP
FROM "StaticParkingVehicle" p JOIN "StaticParkingApplication" a ON a.id=p."applicationId" JOIN "StaticParkingPlan" plan ON plan.id=a."planId"
WHERE p."libraryVehicleId" IS NULL AND a."storeId" IS NOT NULL ORDER BY p.vin,p."checkedInAt",p.id;
UPDATE "StaticParkingVehicle" p SET "libraryVehicleId"=v.id FROM "Vehicle" v WHERE p.vin=v.vin AND p."libraryVehicleId" IS NULL;
UPDATE "Vehicle" v SET "businessUses"=v."businessUses" || '["static_hosting"]'::jsonb WHERE NOT v."businessUses" @> '["static_hosting"]' AND EXISTS (SELECT 1 FROM "StaticParkingVehicle" p WHERE p."libraryVehicleId"=v.id);
CREATE INDEX "StaticParkingVehicle_libraryVehicleId_idx" ON "StaticParkingVehicle"("libraryVehicleId");
