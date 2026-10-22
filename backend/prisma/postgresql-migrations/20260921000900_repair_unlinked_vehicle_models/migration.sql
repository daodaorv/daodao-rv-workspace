INSERT INTO "VehicleModelCatalog" (id,code,name,brand,model,type,"defaultDailyPrice",seats,beds,transmission,"fuelType",description,image,images,features,tags,status,"updatedAt")
SELECT 'legacy-model-'||v.id,'LEGACY-'||v.id,v.name,v.brand,v.model,v.type,v."dailyPrice",v.seats,v.beds,v.transmission,v."fuelType",v.description,v.image,v.images,v.features,v.tags,'active',CURRENT_TIMESTAMP
FROM "Vehicle" v WHERE v."modelCatalogId" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "VehicleModelCatalog" m WHERE m.id='legacy-model-'||v.id);
UPDATE "Vehicle" SET "modelCatalogId"='legacy-model-'||id WHERE "modelCatalogId" IS NULL;
