本文集中解释“车辆主数据与品牌车型库”这一核心业务域：车辆台账以门店为归属边界，品牌车型资料作为可复用规格模板，车型分类作为四端统一的业务字典。阅读顺序建议为：先理解[数据库模型与共享业务对象](../shu-ju-ku-mo-xing-yu-gong-xiang-ye-wu-dui-xiang)中的 Prisma 关系，再结合[跨端契约与单一事实源](../kua-duan-qi-yue-yu-dan-shi-shi-yuan)理解同步边界，最后回到本文查看车辆录入、资料继承和品牌库维护的实现细节。

## 领域边界与第一性原则

车辆主数据最核心的约束是“品牌车型模板可复用，但实车档案必须独立”。`Vehicle` 保存每辆车的门店、牌照、来源、运营状态和租赁基础价，`BrandModelProfile` 保存品牌型号的通用规格与图片，二者通过 `brandModelProfileId` 形成可选关联；关联被显式设计为 `SetNull`，因此删除车型资料不会连带删除实车档案，只会解除模板引用。

来源上，`Vehicle` 需要同时承载租赁、托管、静态停放和多类销售业务，因此 `businessForms` 与 `sourceType` 被直接放在主表，而不是让不同业务各自复制一份车辆定义。统一主数据迁移清晰体现了这一点：历史静态托管车辆会按 VIN 合并到统一车辆库，并保留 `libraryVehicleId` 这种“记录仍归属历史业务、数据已进入统一台账”的关系。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1070-L1131), [migration.sql](backend/prisma/migrations/20260921000800_unified_vehicle_library/migration.sql#L1-L27)

## 数据模型与关键字段

`Vehicle` 主表可以拆成四组字段理解。基础规格包含姓名、品牌、型号、车型、座位、卧位、传动和燃料；媒体内容包含主图、图片数组、特性、参数和维度；运营资料包含状态、来源类型、来源主体、入库时间、保险/年检/保养到期以及车联网绑定；计费只保留 `rentalBasePriceCents` 这一个统一基础价。`BrandModelProfile` 则承担可复用资料：品牌、型号、车型、图片、座位、卧位、尺寸、燃料、传动、配置、参数和富文本详情，状态分为 `active` 与 `disabled`。

两表字段高度近似，但职责不同。品牌库用于“录车时带出资料”，实车表用于“这台车当前是什么”。因此后台更新实车配置时不会默默改写品牌库，品牌库更新也不会回溯改掉已录入实车的自定义规格。

Sources: [schema.prisma](backend/prisma/schema.prisma#L1133-L1156), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L1757-L1817)

## 车型字典：从不依赖业务表推导

“车型”在 `Vehicle` 和 `BrandModelProfile` 中都是普通字符串字段，但唯一事实源在小程序 `miniprogram/types/vehicle-types.ts`。该文件定义自行式 A/B/C 型和拖挂 A/B/C/D 型共七类，并提供明确的旧名称别名；未知值保留原值，而不是静默猜测。`scripts/sync-vehicle-types.mjs` 会将该文件编译同步到后端、管理后台和移动端，因此“车型库”页面实际上不是 CRUD 配置，而是展示这张固定字典。

查询层进一步收紧约束：后端 `vehicleTypeSchema` 只接受同步后的有效编码；商户端列表在上架状态之外还会用 `array_contains: ['rental']` 限定租赁业务，并用 `getVehicleTypeFilterValues` 做编码、中文名和明确别名的精确匹配，避免宽泛历史分类污染筛选结果。

Sources: [vehicle-types.ts](miniprogram/types/vehicle-types.ts#L1-L57), [sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L1-L27), [vehicle-types.ts](backend/src/lib/vehicle-types.ts#L1-L58), [vehicles.ts](backend/src/routes/v1/vehicles.ts#L112-L120)

## 品牌车型资料与实车录入的关系

品牌车型资料是实车录入的“默认值源”，不是强制约束。`resolveBrandModel` 先对品牌和型号做 NFKC 归一化与小写比较，再用 PostgreSQL advisory lock 串行化首次创建，避免并发录入造成重复模板；若存在多个同名 active 资料会直接报 409，明确要求用户选择资料版本。

新增车辆时，前端可以先查询品牌库并选择 `brandModelProfileId`。后端若未选择，会自动按品牌/型号创建或复用资料；若已经选择，会校验实车品牌型号与资料一致。随后 `inheritVehicleSpecification` 按“实车字段优先、资料字段兜底”的原则合并座位、床位、燃料、传动、特性、参数和尺寸，但租赁基础价、来源、成本这些所有权数据绝不从资料复制。

Sources: [brand-model-service.ts](backend/src/services/brand-model-service.ts#L20-L39), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2014-L2036), [vehicle-spec-schema.ts](backend/src/lib/vehicle-spec-schema.ts#L21-L29)

## 品牌库接口边界

品牌库的后台管理接口围绕查询、创建、更新、删除、媒体上传和 CSV/XLSX 导入组织：`GET /v1/brand-models` 支持关键词与车型分页，`POST`/`PATCH` 使用同一套 Zod 校验，媒体上传区分 `cover`、`gallery`、`detail`、`video` 四种用途，主轮播图最多 5 张。删除是受控操作：先对资料行加 `FOR UPDATE` 锁，再检查车辆、销售车源、销售订单引用；只要任一业务实体仍引用，就拒绝删除，以此避免软删除语义在不同业务模块之间漂移。

导入接口限制为 10MB、最多 10000 行，表头必须包含“品牌、型号、车型”。解析行采用“逐行强校验 + 失败行收集”策略，成功记录按品牌型号 upsert，错误行返回行号和错误信息，而不让单行脏数据阻断整批导入。

Sources: [admin-brand-models.ts](backend/src/routes/admin-brand-models.ts#L36-L58), [admin-brand-models.ts](backend/src/routes/admin-brand-models.ts#L61-L81), [admin-brand-models.ts](backend/src/routes/admin-brand-models.ts#L116-L151), [admin-brand-models.ts](backend/src/routes/admin-brand-models.ts#L153-L190)

## 管理端交互闭环

管理后台的“品牌库”与“车辆库”是两条互补路径。品牌库页面维护通用资料，列表按车型、座位、卧位数等展示，支持批量导入和新增编辑；车辆新增抽屉则先提供品牌资料远程搜索，选中后由 `VehicleStructuredFields` 带出结构化资料，允许运营在实车维度上覆盖或追加自定义配置。

“车型库”页面刻意保持轻量，只展示字典分组和说明，不提供增删改。这样“车型分类”的修改只能通过单一源同步脚本完成，避免了后台出现一套可编辑商品分类、业务表又混入历史值的分叉风险。

Sources: [BrandModelLibraryPage.vue](admin-console/src/modules/vehicles/pages/BrandModelLibraryPage.vue#L4-L20), [VehicleCreateDrawer.vue](admin-console/src/modules/vehicles/components/VehicleCreateDrawer.vue#L4-L20), [VehicleTypeLibraryPage.vue](admin-console/src/modules/vehicles/pages/VehicleTypeLibraryPage.vue#L2-L8)

## 对外读取与库存派生

商户端 `GET /v1/vehicles` 只读取 `status: available` 且含 `rental` 业务形态的车辆，并叠加未释放锁区间过滤，避免展示已被订单或运营锁定的车。列表输出会通过 `normalizeVehicleType` 和 `getVehicleTypeLabel` 把字符串编码转为稳定 `typeCode` 与中文 `type`；详情接口在此基础上返回参数、维度、铺位、设备、保险档位和库存锁定提示。

后台车辆列表则必须经过 `getAdminDataScope` 和 `ensureAdminStoreScope` 的门店数据范围校验；详情接口围绕同一车辆聚合最近锁单、订单、运营记录和调拨记录。也就是“商户端看可用性，后台看全量台账”，但底层都读取同一张 `Vehicle` 表。

Sources: [vehicles.ts](backend/src/routes/v1/vehicles.ts#L204-L232), [vehicles.ts](backend/src/routes/v1/vehicles.ts#L234-L287), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L1938-L1964), [admin-vehicles.ts](backend/src/routes/admin-vehicles.ts#L2058-L2117)

## 历史迁移启示

`20260924100000_remove_vehicle_model_catalog` 是一次值得注意的主数据纠偏：旧 `VehicleModelCatalog` 曾被当成“型号目录”，但每个人都能往里面塞实车字段，导致模板数被车辆数放大。迁移将旧目录原样归档到不可变的 `VehicleMasterDataArchive`，再抽取成 `BrandModelProfile`，并把已有车辆指向新资料后才删除旧表。

这条演进路线说明当前页面应当被理解为“统一品牌型号模板中的当前版本”，而不是普通字典表。后续涉及品牌库改动时，应先回答三个问题：是否有其他业务实体引用此资料？实车是否需要保留独立快照？车型分类是否需要同时同步四端？

Sources: [migration.sql](backend/prisma/migrations/20260924100000_remove_vehicle_model_catalog/migration.sql#L1-L25), [schema.prisma](backend/prisma/schema.prisma#L1175-L1184)

## 下一步阅读

若继续深入，建议先看品牌库删除与导入的完整契约测试，再回到跨端契约页理解类型同步门禁，最后结合订单页查看车辆状态如何影响可租库存。具体入口：[跨端契约与单一事实源](../kua-duan-qi-yue-yu-dan-shi-shi-yuan)、[租赁订单、库存与支付退款](../zu-ren-ding-dan-ku-cun-yu-zhi-fu-tui-kuan)。