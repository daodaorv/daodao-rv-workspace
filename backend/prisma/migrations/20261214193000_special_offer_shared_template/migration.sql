-- 上线前按实施计划导出旧套餐配置并核对差异。订单价格快照和门店关系保持不变。
CREATE TABLE SpecialOfferTemplate (
  version INTEGER NOT NULL PRIMARY KEY,
  announcement LONGTEXT NOT NULL,
  packageIncludes JSON NOT NULL,
  bookingNotices JSON NOT NULL,
  turnaroundMinutes INTEGER NULL,
  createdById VARCHAR(191) NULL,
  createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO SpecialOfferTemplate (version, announcement, packageIncludes, bookingNotices)
VALUES (1, '请按约定时间在{取车门店}取车，并在订单指定门店还车。',
 JSON_ARRAY(JSON_OBJECT('name','车辆租金','description','{租期天数}天固定租期，包含约定路线异地还车费')),
 JSON_ARRAY('套餐按固定租期执行，不支持拆分使用。'));

ALTER TABLE SpecialOfferProduct
  DROP INDEX SpecialOfferProduct_routeKey_active_sort_idx,
  DROP COLUMN routeKey, DROP COLUMN routeFrom, DROP COLUMN routeTo,
  DROP COLUMN originalPriceCents, DROP COLUMN announcement,
  DROP COLUMN packageIncludes, DROP COLUMN bookingNotices;
