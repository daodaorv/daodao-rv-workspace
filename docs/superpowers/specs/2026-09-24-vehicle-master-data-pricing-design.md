# 车辆主数据、品牌资料与车辆级定价架构设计

**状态：正式设计文档**  
**日期：2026-09-24**  
**适用范围：backend、admin-console、mobile-admin、miniprogram**

## 1. 目标

将车辆相关业务统一收敛到“具体车辆”这一核心实体，重新定义车型库、品牌库和业务形态，增加车辆级成本核算，并建立车辆级租赁报价与订单价格快照机制。

本次实施采用一次性架构切换：历史数据可以迁移和保留，但代码不保留旧架构与新架构并行读取、并行写入或兼容分支。迁移完成后，所有端只使用新字段、新接口和新业务语义。

## 2. 核心边界

### 2.1 车型库

车型库是稳定的车型分类字典，只保存：

- A 型车
- B 型车
- C 型车
- A 型拖挂
- B 型拖挂
- C 型拖挂
- D 型拖挂

车型库不保存品牌、型号、座位、卧位、图片、价格、成本或库存状态。座位、卧位、尺寸、配置等属于品牌型号资料或具体车辆资料。

### 2.2 品牌库

品牌库保存品牌与型号的可复用资料：图片、配置、尺寸、能源、变速箱、说明等。品牌库用于车辆录入时填充资料，不参与库存、价格、成本、订单和结算计算。

品牌资料可以由后台主动建立，也可以由车辆录入流程沉淀。沉淀必须经过明确的资料合并规则；品牌库修改不自动覆盖已存在车辆。

### 2.3 车辆库

车辆库中的每条记录代表一台真实车辆。车辆 ID 是租赁、销售、寄售、托管、静态托管、维修、调拨、订单和财务记录的唯一业务关联主体。

车辆自身保存车型、品牌、型号、图片、配置和业务相关快照，不能在业务运行时依赖品牌库或车型库实时回填。

## 3. 数据模型

### 3.1 VehicleType

车型分类使用稳定编码：

```text
motorhome_a / motorhome_b / motorhome_c
trailer_a / trailer_b / trailer_c / trailer_d
```

车型分类只用于分类、筛选和展示。

### 3.2 BrandModelProfile

品牌库记录至少包含：

```text
brand
model
vehicleType
images
seats
beds
dimensions
fuelType
transmission
features
description
```

品牌型号以品牌和型号作为业务匹配候选，但必须允许同名型号存在不同资料版本或人工确认合并。

### 3.3 Vehicle

车辆主表至少包含：

```text
id
vehicleType
brandModelProfileId
brand
model
images
configuration
businessForms
rentalBasePriceCents
status
storeId
licensePlate
vin
```

车辆上的品牌、型号和配置是车辆快照；品牌库只是录入辅助来源。

### 3.4 BusinessForm

业务形态允许多选：

```text
rental
new_vehicle_sale
used_vehicle_sale
consignment_sale
hosting
static_hosting
```

业务形态描述车辆参与的业务，不描述车辆物理分类。

### 3.5 VehicleCostRecord

成本按车辆和业务类型记录，并支持有效期：

```text
vehicleId
costType
amountCents
effectiveFrom
effectiveTo
source
remark
createdBy
```

成本类型：

```text
new_vehicle_sale
used_vehicle_sale
consignment_settlement
rental_daily
```

口径：

- 新车销售成本价：新车销售成本标的；
- 二手车成本价：二手销售成本标的；
- 寄售成本价：车主结算基准；
- 租赁成本价：日均成本。

已生成订单或已完成交易必须保存当时的成本快照。

## 4. 品牌资料回填流程

### 4.1 从品牌库录入车辆

1. 选择品牌和型号；
2. 复制品牌资料到车辆草稿；
3. 允许调整车辆自身资料；
4. 保存车辆快照；
5. 不反向修改品牌库。

### 4.2 从车辆录入沉淀品牌库

1. 录入品牌和型号；
2. 对品牌和型号做标准化匹配；匹配不到时，车辆保存事务内自动创建启用的品牌资料；
3. 同品牌型号并发录入必须防止重复创建；
4. 已存在资料只关联，不以单台车辆的微调覆盖共享资料；如存在多个候选，必须明确选择；
5. 后续车辆立即可调用该资料，无需额外的人工审批。

不得在每次车辆保存时无条件覆盖品牌库，避免单台车辆的特殊配置污染通用资料。

## 5. 租赁定价

车辆当日最终租赁价：

```text
车辆基础价
+ 城市调整
+ 季节调整
+ 自定义调整
= 当日最终租赁价
```

四项均以金额进入最终计算。若未来规则以百分比配置，必须先转换为金额再进入快照。

规则作用对象最终必须是具体车辆：

- 基础价：车辆自身；
- 城市调整：车辆所在门店或城市；
- 季节调整：租赁日期；
- 自定义调整：具体车辆或明确车辆集合。

每次报价保存：

```text
vehicleId
rentalDate
basePriceCents
cityAdjustmentCents
seasonAdjustmentCents
customAdjustmentCents
finalDailyPriceCents
pricingRuleVersion
quotedAt
```

## 6. 订单价格冻结

订单创建时冻结：

- 具体车辆；
- 车型、品牌、型号和业务形态快照；
- 基础价、城市调整、季节调整、自定义调整；
- 最终日租价和租赁总价；
- 当时有效的成本快照；
- 价格规则版本和成本规则版本。

后续修改车辆价格、城市规则、季节规则、自定义规则、品牌资料、车型字典或成本记录，不得改变已生成原始订单。

续租作为新的租赁区间重新报价；原始租赁区间继续使用原订单快照。

## 7. 一次性迁移原则

### 7.1 数据迁移

- 将现有车型记录拆分为车型分类、品牌型号资料和车辆快照；
- 根据现有车辆的 `type` 映射新的车型分类；
- 将现有品牌、型号、图片和配置沉淀为品牌型号资料；
- 将现有 `businessUses` 转换为 `businessForms`；
- 将现有 `dailyPrice` 转为车辆基础租赁价；
- 历史数据无法可靠推导的成本标记为待补录，不得伪造金额；
- 为已有订单补齐价格和成本快照，无法补齐的记录进入财务复核清单。

### 7.2 代码切换

迁移发布后删除或替换：

- 旧车型库作为品牌型号库使用的接口和页面语义；
- 旧 `businessUses` 对外读写路径；
- 以车型库作为业务选择第一层的选择器；
- 直接读取车辆当前 `dailyPrice` 计算订单价格的路径；
- 品牌库或车型库参与业务定价和成本计算的路径；
- 新旧字段并行写入和运行时兜底读取。

历史字段只允许存在于数据迁移脚本或一次性清理工具中，不得继续进入业务运行代码。

## 8. 四端改造范围

### backend

- Prisma 数据模型和迁移；
- 车型字典接口；
- 品牌库接口；
- 车辆录入和编辑接口；
- 业务形态多选校验；
- 车辆成本接口和历史版本；
- 统一租赁报价服务；
- 订单价格和成本快照；
- 销售、寄售、托管和静态托管接口改用车辆 ID。

### admin-console

- 车辆库作为默认核心入口；
- 车型分类管理；
- 品牌库管理；
- 车辆录入时品牌资料填充；
- 业务形态多选；
- 四类成本维护；
- 车辆级价格预览和调价；
- 清理旧车型模板式业务选择器。

### mobile-admin

- 托管和车辆入库使用车辆 ID；
- 车辆业务形态多选；
- 读取车辆级品牌和配置资料；
- 不再依赖车型库完成业务入场。

### miniprogram

- 租赁列表和详情显示具体车辆价格；
- 下单前请求统一报价；
- 订单确认展示价格组成；
- 订单详情和续租读取冻结快照；
- 品牌和车型仅作为展示信息。

## 9. 验收标准

### 数据

- 每台历史车辆都有明确车型分类；
- 每台车辆都有独立品牌、型号和资料快照；
- 业务形态支持多选；
- 四类成本可分别维护；
- 租赁成本按日均成本保存；
- 寄售成本按车主结算基准保存。

### 价格

- 同一车辆在不同城市、日期和自定义规则下得到正确报价；
- 价格组成可追溯；
- 规则变更不影响已生成订单；
- 续租按新租赁区间重新报价。

### 代码

- 业务运行代码不再读取旧业务形态字段；
- 业务运行代码不再把车型库或品牌库作为价格、成本和库存主体；
- 不存在新旧字段双写或双读；
- 四端接口字段一致；
- 迁移后旧接口和旧页面路径按设计下线。

### 验证

```powershell
npm run lint
npm run typecheck
npm test
```

并补充：

- 数据迁移契约测试；
- 品牌资料回填测试；
- 业务形态多选测试；
- 成本有效期和快照测试；
- 车辆级租赁报价测试；
- 已有订单价格冻结测试；
- 四端接口契约测试。

## 10. 实施顺序

1. 建立新数据模型和迁移脚本；
2. 编写历史数据转换和异常记录；
3. 切换后端车辆、品牌、业务形态和成本接口；
4. 接入统一租赁报价与订单快照；
5. 改造 PC 管理端；
6. 改造移动管理端和小程序；
7. 删除旧代码路径；
8. 执行完整验证和文档同步。

本设计不允许通过保留旧接口、旧字段兜底或双轨读取来降低迁移难度。遇到历史数据无法自动转换时，应进入明确的人工补录或复核清单，而不是在业务代码中继续保留错误语义。


## 11. 实施核验边界（2026-09-24）

正式设计代表目标，不代表已完成切换。当前工作区仍处于开发中，不可按本设计直接宣称四端交付。

已接入车辆独立新增、品牌资料自动创建与复用、成本有效期记录、租赁报价与原订单/续租快照基础链路。PC车辆新增已替换强制车型模板：可直接录入，也可搜索品牌资料复制图片和配置，业务形态使用勾选。选择品牌资料后改变品牌或型号，必须清除或重新选择关联，服务端拒绝不一致关联。

尚需收口：旧车型目录页面和接口、托管验收入库依赖、旧价格字段读写、历史数据完整迁移、统一分类字典、车辆编辑契约、调价管理界面、小程序报价展示及全部订单创建路径。上述旧结构只属于未完成开发状态，不是获准保留的最终兼容架构。

本次专项证据：PC车辆录入页面逻辑与API共14项测试通过；车辆独立新增、品牌复用不覆盖及错误品牌关联拒绝的真实测试库契约通过；PC类型检查通过。尚未完成新录入界面真实浏览器验收、四端整体回归及生产迁移。


补充验证：仓库级lint和typecheck通过；PC全量87个测试文件、656项通过。根测试在后端阶段出现7项失败：已修复字符串数组字段导致的测试数据清理SQL错误，并更新不再适用的车型模板入库断言，相关3个文件20项复测通过。另5项取还车履约验收用例独立复测仍失败（预期200、实际409），尚未完成排查。根测试因后端失败未进入其余端，不能标注全量通过；PC测试为后续单独执行结果。

## 12. 历史实施计划承接记录（2026-10-14）

原实施计划 `docs/superpowers/plans/2026-09-24-vehicle-master-data-pricing-plan.md` 的任务拆分已并入本设计文档，原计划不再作为独立实施事实源。该计划的独有信息是历史任务台账，不是当前完成状态：

### 12.1 历史任务与文件/测试映射

- Task 1 数据模型与历史迁移：原计划预定修改 `backend/prisma/schema.prisma`，新增 `backend/prisma/migrations/<timestamp>_vehicle_master_data_pricing/migration.sql`、`backend/prisma/migrate-vehicle-master-data.ts`，并新增 `backend/tests/vehicle-master-data-migration.contract.test.ts`。要求包括输出无法推导成本的补录清单、Prisma 生成检查和迁移契约测试。当前实际 schema、migration、迁移脚本和测试路径必须以仓内现状核对；原计划中的占位路径不是现行文件名。
- Task 2 后端车辆、品牌和成本接口：原计划映射 `backend/src/routes/admin-vehicles.ts`、新增 `backend/src/routes/admin-brand-models.ts`、新增 `backend/src/services/vehicle-cost-service.ts`，以及 `backend/src/routes/fulfillment.ts`、`backend/src/routes/static-parking-custody.ts`；测试预定为 `backend/tests/admin-vehicles.contract.test.ts`。托管、静态托管和销售按车辆 ID 的影响范围必须一并核对，不能只查车辆路由。
- Task 3 统一租赁报价和订单快照：原计划映射新增 `backend/src/services/vehicle-rental-pricing-service.ts`、修改 `backend/src/routes/v1/orders.ts` 和 `backend/prisma/schema.prisma`，测试为 `backend/tests/vehicle-rental-pricing.contract.test.ts` 与 `backend/tests/orders.contract.test.ts`。重叠季节规则必须按明确优先级选出唯一结果；已生成订单继续使用快照，续租按新日期区间重新报价。
- Task 4 PC 管理端：原计划映射 `admin-console/src/modules/vehicles/pages/AdminVehiclesPage.vue`、`admin-console/src/modules/vehicles/admin-vehicles-page-logic.ts`、`admin-console/src/api/vehicles.ts`，新增 `admin-console/src/modules/vehicles/pages/BrandModelLibraryPage.vue`，测试为 `admin-console/tests/admin-vehicles-page-flow.spec.ts`。当前目录若已拆分或改名，须记录原计划路径与当前实际路径的对应关系。
- Task 5 移动管理端、小程序和契约同步：原计划映射 `mobile-admin/src/**`（实际车辆和托管录入路径）、`miniprogram/api/**`、`miniprogram/pages/order/**`、`miniprogram/types/**`、`跨端共享业务定义.md`、`docs/contract-sync.md`，测试范围为 `mobile-admin/tests/**` 与 `miniprogram/tests/contract/**`。托管 VIN 收口等后续决议已改变部分边界，不能把原计划文本直接当作当前契约。
- Task 6 删除旧代码与全量验证：原计划要求清理旧 `businessUses` 运行时读写、旧车型模板业务选择器和直接 `dailyPrice` 报价路径，并按“精确搜索残留→根 lint/typecheck/test→四端专项契约测试→记录未覆盖边界”的顺序验收。该项是清理目标，不得仅凭历史计划或一次局部测试宣称完成。

### 12.2 历史状态与当前状态的分界

计划的 Task 1–6 勾选框全部为空，只能说明计划未维护完成标记，不能证明六项均未实现。原第 11 节的“已接入”“尚需收口”和历史测试失败属于 2026-09-24 核验时点；当前结论须以现行源码、测试、`docs/项目现状总览.md`、`docs/contract-sync.md` 和本 CHANGELOG 为准。当前源码已存在车辆、品牌资料、车辆成本和车辆级报价的部分实现，但订单路由仍出现 `dailyPrice` 等旧语义迹象，不能宣称整体架构切换已完成。

本承接记录保留原计划的预定文件/模块路径、测试映射、任务顺序、优先级裁决和验收意图，不复制历史勾选状态，也不把历史测试失败当作当前结果。后续任何车辆主数据改动必须更新本设计规格或现行模块 CHANGELOG，并以项目文档索引中的现行事实文档为入口。
