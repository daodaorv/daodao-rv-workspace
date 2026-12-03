# 车辆资源模块版本记录

## v2026.12.02-commission-cooperation · 2026-12-02

- 变更文档包括本记录及 `docs/contract-sync.md`。
- 实现范围。车辆库资料新增 `Vehicle.cooperationTerms`，独立 MySQL 增量迁移。分润点、底价互斥，支持生效日期及批量套用。变更来源主体后清除旧合作条件。
- PC 车辆列表按来源、已建档合作方与合作方式查询；登记及编辑入口共用车辆资料保存，保存并上架进入原车辆状态处置，档期从原车辆日历查看。定向 PC API 与页面逻辑测试通过。
- 兼容边界。隔离分支上的已确认页面结构，生产开关保持关闭，原历史迁移保留。小程序、移动管理端需在 HBuilderX 中人工编译验证。
- 回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。若隔离库已应用新迁移，优先删除该次测试库并复验。真实环境数据处理及回滚需另行授权。

## v2026.12.01-ui-direction-b-batch5 · 2026-12-01

- 移动端车辆价格策略、车辆入库、维保与运营记录按已确认的第五批线框落地方向 B，顶栏采用旅途蓝白字。价格预览计算为实心主按钮，编辑时由保存规则接替。运营列表登记为实心、下线或退役入口为描边，表单内仅保存或确认实心。保留既有状态、类型、价格及「平台」用词。
- 更新本 CHANGELOG。验证记录见第五批仓外交付证据，包含根目录 lint、受影响三端检查、PC 构建及相关定向测试。小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 沿用现有 API、跨端契约和数据库结构。可撤销本批提交恢复父提交 `bbf06ba4a79dc01eec9ffee40354ea8c4af95169` 的页面。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

## v2026.12.01-ui-direction-b-batch3 · 2026-12-01

- PC 品牌库列表与新增/编辑、只读车型库和车辆使用日历，以及移动端车辆档案、详情、品牌库、车型库与使用日历，按已确认的第三批线框落地方向 B。PC 日历页头与页内标题统一为「车辆使用日历」，保留格子「可出租」及汇总「可租车日」。第二批 PC 车辆库视图继续沿用既有样式。
- 文档更新本 CHANGELOG。PC 定向测试覆盖车辆、品牌型号及车型库，移动端通过路由与模板结构检查。移动端需在 HBuilderX 中人工编译验证。
- 沿用既有 API、跨端契约与数据库结构。可撤销第三批提交以恢复父提交 `3fc6cad1ccc8760cca75ccf24f7350ddbd2f3074` 的页面，方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

## v2026.12.01-ui-direction-b-copy-fix · 2026-12-01

- 叨叨房车 PC 车辆库表格的车辆状态展示以车辆库状态选项为准。已有旧值 rented 显示「订单使用中」，inactive 显示「暂停下线」，保留未知值及空值回退、筛选简称和库存日历用词。
- 文档更新本 CHANGELOG。根目录 lint、typecheck 和 PC 构建通过，车辆库页面与布局定向单测 27 项通过。
- 沿用状态码、API、跨端契约长文案及数据库结构。本次文案可单独撤销，父提交为 `282113ab70032e30997c1362ff6070677d1e1f38`。方向 B 工作树回滚点仍为 `a8df0fee6115b02e426ec4ccbeb790651b604701`，无需回滚数据。

## v2026.11.30-ui-direction-b-batch2 · 2026-11-30

- PC 车辆库工具栏以新增车辆为实心主按钮，车辆详情重排档案健康、车联网、不可售日历和明细，基础价标明用于计算策略 B。车辆价格策略保留默认 T 及其他公式页签、覆盖检查和节假日同步。保留车辆库筛选与表内各自的状态用词。
- 文档更新本 CHANGELOG。PC 定向单测覆盖车辆库、价格策略及结算，共 64 项通过。
- 接口和数据库结构沿用现行版本，无新增迁移。可撤销本批代码变更，回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## v2026.11.30-quality-gate-fixtures · 2026-11-30

本批更新车辆档案契约夹具及本版本记录。手工不可用锁和公开字段隔离用例临时移除种子托管绑定，用例和套件结束时恢复。保留托管来源保护及公开详情 200、锁影响可订、管理字段隔离的原有断言。生产 API 与数据库结构沿用现行版本，无新增迁移。代码回滚点为 `3d6fc6e3c4dc6c0a41378412073aa271d239a9dd`，无需回滚数据。

隔离 MySQL 中车辆档案与锁契约 10 项、公开车辆 3 项、管理车辆 4 项、托管运营 13 项通过。托管专项覆盖暂停下架后拒绝新租赁和恢复上架后的公开详情。

## v2026.11.27-retirement-archive · 2026-11-27

微信车辆运营页支持填写退役和下线归档模板，导出当前表单为 TXT。导出与提交分开操作，复用当前员工可访问的车辆资料，分享结束后清理本地临时文件。本次更新车辆运营页及本版本记录，沿用原有 API 和数据库。移动端结构检查通过，HBuilderX 开发产物含导出按钮。用文件系统与分享接口替身运行页面处理函数，正常分享、用户取消、写文件时切换账号三项通过。三种情况均清理文件且仅发起车辆详情读取，切换账号后未调用分享。真机分享待验。回滚范围为运营页模板填写与文件导出。

## v2026.11.27-hosting-source-guard · 2026-11-27

更新《跨端契约现状》和移动端实施计划。PC 与微信车辆档案共用托管来源检查，来源变更不再自动结束或恢复托管绑定。关联相同车主时更新车牌并保留付款、合同和运营状态。车主候选与保存统一限定在用客户。车辆档案及来源变更同事务，数据库结构沿用现行版本。车辆档案、移动登记与托管运营隔离契约 36 项通过，覆盖两个入口的来源冲突和终止保护，全量回归及微信真机验收待完成。回滚可单独撤下本次来源校验，已有档案、合同及绑定记录维持原值。

## v2026.11.26-staff-intake-retire · 2026-11-26

PC 与微信入库、退役专项通过 15 项。更新员工媒体契约，详情可返回公开图文并上传封面及轮播照片。入库草稿限当前车辆管理员，车辆图片落库前按门店重新校验。HBuilderX 已生成微信端产物，真实 OSS 上传回读待验。无数据库变更，可撤回员工媒体接口和详情字段。

更新跨端契约和移动端重建计划。微信员工入库复用 PC 型号继承、媒体和来源绑定，创建车辆时在同一事务登记审计。员工退役按当前状态和门店范围办理，使用既有车辆运营记录和私有附件。退役所在车辆契约 10 项通过，入库专项及微信办理待复验。无数据库迁移，回滚可撤回员工路由和页面。

## v2026.11.26-mobile-vehicle-compliance · 2026-11-26

- 更新跨端契约和移动端重建计划。员工可在车辆档案修改保险状态、保险到期、年检到期和下次维保日期。服务端核对车辆归属和逐字段原值，更新与审计同事务完成。沿用现有车辆表，回滚可撤回员工接口和编辑组件。
- 全量检查覆盖后端 195 个文件（1095 项通过、4 项跳过）、PC 单测 899 项、浏览器测试 31 项及 PC 构建。移动端结构检查覆盖 23 页、37 个 Vue 文件。私有媒体授权专项 11 项通过。需在 HBuilderX 中人工编译验证。

## v2026.11.26-mobile-operation-records · 2026-11-26

- 更新跨端契约和重建计划。车辆档案支持维保、清洁、事故和年检记录，办理人可登记时间、费用、里程、说明和现场照片或视频。车辆档案支持状态调整，后端校验当前归属和操作者看到的原状态，同事务审计。复用 PC 记录与私有附件绑定逻辑，未变更数据库。回滚可撤回员工路由和运营记录页。
- 后端类型检查和移动结构验证通过，覆盖 23 个页面、36 个 Vue 文件。员工车辆隔离契约 7 项通过，涵盖调拨并发、运营费用回读、跨店拒绝及无效附件回滚。运营记录已接入私有图片、视频预览；读取时核对记录引用、资产路径、当前车辆门店及组织。私有媒体授权专项复验、微信相册返回及实拍回传待验。

## v2026.11.26-mobile-vehicle-locks · 2026-11-26

- 更新跨端契约和重建计划。微信车辆档案可查看、新增和解除人工锁定，写入与审计在同一事务完成，沿用车辆表和锁定表。回滚可撤回移动业务路由及档案内办理入口。移动结构检查覆盖 22 页及 34 个 Vue 文件。锁车隔离数据库契约 5 项通过。另接入车辆调拨查询与登记，更新上述契约和计划；复用现有调拨表，可单独撤回调拨路由及档案组件。移动端结构复验覆盖 22 页及 35 个 Vue 文件。并发调拨与微信交互待验。

## v2026.11.26-mobile-brand-models · 2026-11-26

- 更新《跨端契约现状》和《重建需求与开发计划》。微信品牌库使用现有品牌资料表，门店车辆管理员可查询，具备平台范围的车辆管理员可维护。页面支持基础资料、启停、删除、封面和轮播图，以及从微信聊天选择表格导入。可撤回移动路由注册、工作台入口和页面以回滚。
- 隔离库车辆档案契约 4 项通过，包含品牌权限、平台增改删和撤权。移动结构检查通过（21 页、27 个 Vue 文件）。微信编辑器增加车身和铺位毫米尺寸、布局与拓展、准驾车型、设备、水电容量；富文本段落编辑与媒体草稿上传已接入。移动端结构复验覆盖 21 页、28 个 Vue 文件；微信选文件、真实上传及保存回读待验。车辆价格策略沿用平台权限，工作台可进入规则列表、单车逐日报价和整体覆盖检查；结构验证覆盖 22 页、30 个 Vue 文件。已接入五类规则维护、版本冲突、适用对象、日期标记、节假日参考及手动同步；同步需平台范围、车辆管理与系统设置权限。结构复验覆盖 22 页、33 个 Vue 文件。跨月假期合并及补班分组断言通过。外部同步及微信交互待验。

## v2026.11.26-mobile-vehicle-types · 2026-11-26

- 更新《重建需求与开发计划》。工作台按车辆管理权限开放车型库，展示共享车型字典中的两个类别和七种车型，直接访问页面时重新核对权限。沿用既有员工资料接口和数据库结构。回滚可撤回页面、入口及重登路由。
- 移动端结构验证通过，覆盖 20 个页面、26 个 Vue 文件及同账号重登用例。微信端交互待验。

## v2026.11.26-mobile-inventory-calendar · 2026-11-26

- 更新《重建需求与开发计划》和《跨端契约现状》。微信工作台增加车辆使用日历。员工按归属门店查询车日、车辆占用和调拨统计，查看指定日期后可打开车辆档案。平台人员可按城市及门店筛选。两端共用日历计算，未增加数据库迁移。
- 微信开发者工具以普通门店员工直接打开日历，页面显示无操作权限。移动端结构检查覆盖 19 个页面和 25 个 Vue 文件，编译产物模拟覆盖逐日状态、门店及车辆利用率、调拨路线和收回权限后的数据清理。回滚可撤回工作台入口、日历页及员工查询路由。

- 全量回归记录：修复通用车辆日期解析后，后端 1082 项通过、4 项跳过、7 项失败。失败集中在交车履约和保证金用例，均在交车车牌校验处中断。此次全量检查未通过。

## v2026.11.26-mobile-vehicle-library · 2026-11-26

- 更新《重建需求与开发计划》和《跨端契约现状》。工作台按车辆管理权限显示独立车辆档案，支持列表、条件筛选、分页及详情。平台账号的城市和门店筛选来自授权范围内实际有车辆的门店。员工接口只查询档案字段，车辆调走后重新判定可见范围。
- 微信模拟器中，普通门店验证账号未显示车辆入口，直接打开列表也收到权限提示。移动端结构检查覆盖 18 个注册页面和 24 个 Vue 文件。两项 MySQL 隔离契约通过，覆盖授权访问、跨店、调拨后读取、分页及字段边界。无数据库迁移，回滚可撤回员工查询路由、工作台入口和档案页面。

## 2026-11-23 · v2026.11.23-vehicle-favorite

- 车辆详情支持按登录账号查看、添加和取消收藏。「我的收藏」确认后更新，加载失败可重试，已下架车辆可移除。
- `miniprogram/docs/小程序端API.md` 同步按车辆 ID 的 GET/PUT 目标状态契约、列表 pageSize 分页及下架记录。沿用 VehicleFavorite 唯一约束，无数据库结构修改。
- 收藏读写和列表仅允许客户账号。`npm.cmd --prefix backend test -- vehicles.contract.test.ts` 通过 7 项，验证重复设置、账号隔离、员工访问受限及下架脱敏。临时库 `daodao_test_run_2b6bfe04d17346208fb1ee99` 已核对清理。`node --test miniprogram/tests/ui/vehicle-favorites.test.mjs` 通过 3 项，覆盖确认、失败、重复点击和切换账号。
- 回退时需同步恢复收藏客户端与服务端契约。小程序类型检查通过；需在 HBuilderX 中人工编译验证。
- 2026-11-23 在支付宝 IDE 重新加载 HBuilderX 更新的产物，使用隔离后端验证了详情添加、列表显示、列表确认取消及返回详情刷新。两次变更均经过原生 `my.request` 发出 `PUT`。过期测试令牌在读取收藏后已清除。测试结束后恢复原项目并清理临时数据库；验收范围为支付宝模拟器。

## 2026-11-22 · v2026.11.22-mini-vehicle-summary

- 小程序车辆详情在有已发布评价时显示接口聚合均分，零评价时显示「暂无评价」。名称、门店和日租价分层排版。确认订单页接收详情页车图，按比例展示，单张加载失败时尝试下一张。
- 更新本版本记录。改动限于车辆详情和订单确认页，接口和数据库结构沿用原有实现。回退本次两页改动即可恢复旧行为。
- 本地车辆接口复现零评价返回 4.8、首张车图 HTTP 200；小程序界面相关测试 188 项通过。需在 HBuilderX 中人工编译验证。

## 2026-11-08 · v2026.11.08-auto-active-rental-pricing

- 变更文档：`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG。
- 代码/schema/API：取消车辆日租价格的独立发布动作；新报价直接读取已启用综合策略，未来 18 个月覆盖检查保留为预览，缺口显示车牌与车辆名称。旧发布表和管理接口移除；已有订单逐日价格快照保持冻结。
- 验证：`daodao_dev` 已应用 `20261108000400_rental_price_auto_effective`，24 个迁移同步，后端 `/ready` 返回 200；Prisma Client 已生成。根级 `npm.cmd run lint`、`npm.cmd run typecheck` 通过；后端价格纯单测 7/7、独立临时库策略契约 3/3 和订单契约 21/21 通过并清理；PC typecheck、build 与专项测试 5/5 通过。PC 浏览器刷新后覆盖检查显示车牌和名称，无发布按钮；微信小程序真机未验证。
- 回滚：需同步恢复后端报价来源、管理接口、PC 操作及发布表结构；此前发布表无已发布快照，回滚时不能凭空恢复价格版本。

## 2026-11-08 · v2026.11.08-composite-price-rules

- 变更文档：`docs/contract-sync.md`、`跨端共享业务定义.md`、本 CHANGELOG。
- 代码/schema/API：`VehicleRentalPriceRule` 保留共同参数，新增适用对象关联表；C/V 多目标及 A/R 显式配对目标成为一条综合策略。管理接口按策略分页和版本编辑，发布时展开为逐对象报价快照，订单冻结契约保持。PC 一条策略显示一行，可展开目标并在编辑时增删明确组合。聚美同步及草稿保存都不自动发布价格。
- 验证：开发库执行 `20261108000300_vehicle_price_rule_groups` 后由 27 条旧记录归为 17 条综合策略，14 个适用目标与 13 条 T 时段守恒；迁移前后目标、日期、参数值逐项一致。全新隔离库 23/23 迁移、价格策略契约 3/3、订单契约 21/21 通过并清理；根级 `lint`、`typecheck`、PC build 通过。浏览器操作和真机边界见交付结果。
- 兼容与回滚：项目未正式运营，旧逐对象管理接口直接改为综合策略契约；迁移前规则与发布状态导出到忽略目录 `backend/storage/db-backups`。回滚需同步恢复旧 schema、管理接口与备份草稿；既有订单价格快照不重算。

## 2026-11-08 · v2026.11.08-time-factor-chronological-list

- 变更文档：本 CHANGELOG。
- 代码/API：价格策略的 T 规则列表在后端分页前按开始日期、结束日期及 ID 升序排列；新建或编辑后重新读取也保持从早到晚，不改变规则生效或发布快照。
- 验证：根级 `npm.cmd run lint`、`npm.cmd run typecheck` 通过；`node scripts/run-backend-tests.mjs tests/vehicle-price-strategy.contract.test.ts` 在全新 `daodao_test_run_*` 库完成迁移、seed、测试及清理，2/2 通过。测试打乱 T 规则创建顺序后确认列表仍按日期升序。
- 兼容与回滚：仅改变管理端 T 列表顺序；回退列表查询排序即可。

## 2026-11-08 · v2026.11.08-vehicle-price-batch-editor

- 变更文档：`docs/contract-sync.md`、本 CHANGELOG。
- 代码/schema/API：聚美假期按连续区间展示，可由管理员一键创建默认 `1.00` 的 T 草稿；与已有 T 重叠时经确认原子拆分。人工日期标记支持单日和区间。C、A、V、R 支持多选创建及显式勾选的批量范围编辑；R 改用门店 `storeId` 精确匹配。新增原子批量规则接口；价格发布流程及聚美同步不自动改价的边界保持一致。
- 验证：`daodao_dev` 已应用 `20261108000200_price_strategy_batch_scope`；首次迁移因 MySQL 索引名及自动删除旧索引的细节失败，核对实际结构后补齐索引并标记完成，`prisma migrate status` 与 `prisma validate` 通过。最终 SQL 在全新隔离测试库从零迁移成功。根级 `lint`、`typecheck` 通过；PC `typecheck`、`build`、定向测试 5/5；后端价格单测 9/9、隔离价格策略 HTTP 契约 2/2、订单契约 21/21。租赁规则全集 48/49，唯一失败为既有费用中心中文名称自动编码缺陷，未纳入本批业务改动。本地 PC 浏览器已检查假期合并、日期区间弹窗和 R 门店／品牌型号多选表单；微信小程序真机未在本批验证。
- 兼容与回滚：开发库执行前无 R 草稿或人工日期标记；已有城市级 R 配置不能推断为某门店，需按门店重录。回滚须同时恢复规则 schema、日期标记结构、后端报价及 PC 契约；已发布价格快照不因本批草稿编辑自动改变。

## 2026-11-08 · v2026.11.08-vehicle-price-strategy

- 变更文档：`GLOSSARY.md`、`跨端共享业务定义.md`、`docs/contract-sync.md`、小程序 API 文档、本 CHANGELOG。
- 代码/schema/API：车辆资源新增车辆价格策略；品牌型号基础价 B、城市系数 C、手工时段系数 T、城市车型调整 A、车辆级别差额 V 与特殊替换价 R 构成逐日报价。聚美节假日只提供日期参考，人工日期标记及年度同步都不自动改价；覆盖缺失日期拒绝报价。后端报价、PC 配置及小程序展示联动。
- 验证：`daodao_dev` 已执行 `20261108000100_vehicle_price_strategy`，`prisma migrate status` 显示同步；Prisma Client 重新生成。根级 `npm.cmd run lint` 与 `npm.cmd run typecheck` 通过；PC `typecheck`、`build`、定向 API 测试 2/2，通过；小程序 H5 构建与报价单测 2/2 通过；后端价格纯单测 8/8、隔离临时库订单契约 21/21、价格策略 HTTP 契约 1/1 通过。聚美年度同步不改已发布价已纳入隔离 HTTP 契约。微信小程序真机及第三方节假日年度更新未验证。
- 兼容/回滚：项目未运营，旧租赁调价规则直接替换，不保留双套价格计算；回滚须同步恢复 schema、API、前端与开发库结构，既有订单冻结金额不重算。

## 2026-11-07 · v2026.11.07-brand-model-rental-base-price

- 变更文档：`跨端共享业务定义.md`、`docs/contract-sync.md`、本 CHANGELOG。
- 代码/schema/API：租赁日基础价改由品牌型号统一维护；车辆资料和新增车辆不再单独设置，同型号车辆共享当前基础价。订单创建冻结实际报价，续租继续沿用原订单基础单价。开发库旧车辆价格通过一次性结构迁移合并到品牌型号，删除车辆独立价格列；另一次迁移将车辆品牌、型号、车型对齐关联型号，后续编辑禁止错配。
- 验证：`daodao_dev` 20/20 迁移完成，旧车价列 0、未关联型号车辆 0、身份错配 0；后端 `/ready` 为 200。根级 lint/typecheck、PC 构建、PC 定向测试、后端报价单测 5/5 及车型隔离契约 3/3 通过。另一次车辆隔离契约 15/17，通过项包含品牌型号共享价；合作方删除接口 404 属独立失败，旧车型更新测试已按新契约修正并复跑通过。小程序真机未在本批验收。
- 兼容与回滚：此为未正式运营阶段的直接结构调整，不保留车辆价格写入旧接口；回滚需同步恢复 schema、读写路径和数据库结构。

## 2026-10-14 · v2026.10.14-vehicle-intake-time

- 变更文档：本 CHANGELOG。
- 代码/schema/API：车辆主档新增可为空的 `intakeAt` 入库时间；后端车辆新增、资料更新和详情返回同步支持；PC 车辆资料表单在“入库原因”下方新增“车辆入库时间”日期时间选择器。
- 验证：补充 PC 车辆表单计划的入库时间回填与提交回归测试；执行结果见交付回复。迁移已在 `daodao_dev` 应用并复核为 192 条迁移完成。
- 兼容与回滚：字段可空，既有车辆数据无需回填；回滚需先确认无数据依赖后删除该列并同步回退代码，不通过旧接口兼容层保留。

## 2026-10-14 · v2026.10.14-current-plan-vin-and-scan-terminology

- 文档：修正《后续开发目标与执行计划》的现行进度、统一履约验收字段和移动端工具链口径。
- 契约：当前托管核验以 `vehicleId`、门店、车牌和业务形态为车辆关联依据；不再把 VIN 作为输入、展示或存储字段。移动端现场扫码填入入口及 `scanCode`/`scanSource` 业务字段已从当前契约中移除，拍照、定位、签名、离线草稿和异常上报仍保留。
- 验证与边界：只修正文档中的现行段落，带明确历史日期的旧验收记录保留为历史证据；不修改代码、数据库或外部归档。索引刷新状态以交付前实时复核为准。

## 2026-10-14 · v2026.10.14-vin-plan-status-consolidation

- 文档：更新 VIN 全域清除实施计划的任务状态，并将跨端契约中的旧 VIN 保留表述明确标记为历史快照；当前规则以全域清除契约、190 条迁移和两处保留库核验结果为准。
- 验证与边界：代码、schema、`daodao_dev`、`daodao_test` 和隔离测试结果已有治理台账证据；微信开发者工具交互授权、真机/生产验收及最新 structural index 刷新仍未完成。

## 2026-10-14 · v2026.10.14-preserved-database-vin-migration

- 版本/日期：`2026.10.14-preserved-database-vin-migration-v1`，2026-10-14。
- 变更文档：本 CHANGELOG、`docs/contract-sync.md`、`docs/项目治理台账-2026-10-14.md`。
- 代码/schema/API：修正第 190 条迁移内 PL/pgSQL 变量命名歧义；在分别完成 custom-format 备份及独立恢复验证后，对 `daodao_dev` 与既有 `daodao_test` 应用第 189/190 条。两库 VIN 列已删除，原有车辆行数分别为 0、2；未清空其他业务表。
- 验证：两库各有 190 条已完成迁移，未完成且未回滚的迁移 0，`information_schema` 中 `vin` 列 0。备份位于 `artifacts/db-backups/vin-clearance-20261014/`，分别恢复到临时库验证后删除。开发库第一次执行第 190 条时发现 SQL 歧义，按 Prisma 失败迁移流程标记回滚、修正后成功重试；测试库一次通过。
- 兼容边界：旧候选后端镜像构建于迁移 SQL 修正前，不可用于后续 Compose 切换；合同冻结正文、PDF、OSS 和备份仍按已确认范围保留。实际 HBuilderX/真机和生产环境未验证。
- 回滚：需使用各库本次迁移前的独立备份恢复，不能靠旧代码或反向迁移找回已删除的 VIN 值；恢复前先核对备份文件与目标库身份。

## 2026-10-14 · v2026.10.14-vehicle-source-owner

- 版本/日期：`2026.10.14-vehicle-source-owner-v1`，2026-10-14。
- 代码/schema/API：车辆主档新增 `sourceOwnerId`；车辆新增和资料编辑按来源类型校验托管车主、代理商或合作商，并分别同步 `HostingVehicleBinding`、`CooperationResourceBinding(distributor)` 或 `CooperationResourceBinding(vehicle_source)`；PC 表单增加来源主体选择；来源主体查询接口支持 `type`、`keyword`、`page`、`pageSize`，单类查询最多 2000 条。
- 验证：后端全量测试 168 个文件/859 个测试通过；来源主体专项测试、根 lint、根 typecheck、迁移状态检查和 `git diff --check` 通过；代码索引刷新受已有索引进程占用，现有分支目录仍报告 ready。两条迁移已应用到 `daodao_dev`。
- 数据回填：在 `daodao_dev` 事务内按唯一有效托管/合作方绑定执行安全回填；实时盘点显示 `Vehicle`、`Account`、合作方和来源绑定均为 0，因此实际回填 0 条、无冲突清单。此结果只代表当前开发库为空，不能替代其他数据库的历史数据盘点。
- 兼容与回滚：既有自有车辆允许为空；既有托管/合作车辆仅在来源关系唯一、主体有效且来源类型一致时自动回填，歧义或冲突不猜测；迁移执行后需按备份和数据库恢复流程回滚。
- 回滚：迁移执行前可删除迁移并回退代码；执行后先备份并核对车辆来源关系，再按数据库回滚流程处理。

## 2026-10-14 · v2026.10.14-vin-json-migration-coverage

- 版本/日期：`2026.10.14-vin-json-migration-coverage-v1`，2026-10-14。
- 变更文档：本 CHANGELOG、`docs/contract-sync.md`、`docs/项目治理台账-2026-10-14.md`。
- 代码/schema/API：尚未应用到保留库的第 190 条迁移扩展 JSON 清理范围：除 `vin` 外删除 `vehicleVin`、`vehicle_vin` 键，并覆盖现场任务 `metrics/checklist/issueReports` 及销售 `feeSnapshot`。三张业务表删列范围不变；业务 API 不变。
- 验证：从既有 `daodao_test` 只读克隆到专用临时库，在克隆库上连续应用第 189/190 条迁移成功；完成迁移 190 条、VIN 列 0、原有车辆 2 行仍在。临时克隆库已删除，`daodao_dev` 与既有 `daodao_test` 未迁移。此复核未在含目标 JSON 键的存量行上验证键清理效果。
- 兼容边界：此迁移只清理列举业务表的 JSON 键，不能声称任意自由文本、签署 PDF、OSS 归档或备份中的 VIN 已清除。另需阻止运行时重新写入。
- 回滚：在保留库执行前可恢复迁移文件；执行后删列和值清理不能靠回退代码复原，必须使用经验证的迁移前备份。

## 2026-10-14 · v2026.10.14-vehicle-plan-consolidation

- 文档治理：将历史车辆主数据与车辆级定价实施计划的 Task 1–6、预定文件/模块路径、任务顺序和验收意图承接到 `docs/superpowers/specs/2026-09-24-vehicle-master-data-pricing-design.md` 第 12 节；历史勾选状态和旧路径不再作为当前实现事实。
- 文档边界：原实施计划无仓内引用，独有内容已承接后删除；车辆当前实现、未完成项和验证结果仍以现行源码、测试、`docs/项目现状总览.md`、`docs/contract-sync.md` 和本 CHANGELOG 为准。
- 索引与验证：复核项目根动态解析、结构化 codebase index 状态、原计划精确引用和 Git 工作树；删除后须再次刷新索引并检查文档引用。
- 兼容与回滚：仅删除一份已承接的历史计划文档，不修改代码、数据库、接口或运行资源；如需恢复，可从 Git 恢复该文档，设计规格中的承接记录保留不变。
## 2026-10-13 · v2026.10.13-vehicle-spec-check-windows-line-endings

- 变更文档：本模块 CHANGELOG。代码只调整 `scripts/sync-vehicle-spec.mjs` 的检查模式，并移除 PC 生成目标多出的一个末尾空行；车辆规格字段、API、数据库 schema 和生成内容不变。
- 原因：Windows 检出的 CRLF 与同步脚本生成的 LF 逐字节比较会误报未同步。检查模式现在仅统一换行符后比较，仍会识别字段或其他正文差异。
- 验证：`npm run check:vehicle-spec` 通过；`git diff --check` 无错误。后端手写格式化器与移动任务页规格展示的数据流尚未并入本次修复，需在后续车辆规格清理中单独核对。
- 兼容与回滚：仅影响本地同步检查和 PC 生成文件末尾空白，不影响线上请求或数据；回滚脚本比较逻辑会恢复 Windows 误报，未执行数据库操作。

## 2026-10-11 · v2026.10.11-vehicle-detail-session-quota

- **代码/API**：按用户确认将 `vehicles`、`vehicle-models` 的 `detail` 草稿会话从 9 张提高到 50 张；上传入口和保存晋升读取统一 `media-session-quota` 策略，超量返回中文 413。每会话累计大小仍为 100 MiB（界面称 100 MB），上传时在写入 OSS/数据库前检查实际文件大小，保存时再次检查。没有 schema、migration 或响应字段变更。
- **影响范围**：新建品牌型号和新建车辆共用草稿流程；已有实体直接上传接口、独立视频会话及其他业务草稿仍沿用既有契约，主轮播最多 5 张。没有修改前端上传回调或清空用户草稿。
- **文档**：更新 `docs/contract-sync.md`、媒体模块和本模块 CHANGELOG；脱敏验收记录为 `outputs/vehicle-detail-quota-acceptance-20261011.json`。
- **验证**：后端 5 文件 60/60（额度、车辆详情媒体保存、媒体资产、会话权限、媒体契约）；PC 4 文件 23/23。真实路由内存注入验证两个车辆域第 50 张成功、第 51 张拒绝且不调用持久化；其他用途第 9 个成功、第 10 个拒绝；累计 100 MiB 恰好通过、加 1 字节拒绝；两个业务实体保存 50 张图片与独立视频完整保留。根 lint 833 文件零阻断/零存量警告，根 typecheck 通过；本地 `/ready` 和管理端页面 HTTP 200，浏览器现有登录正常。
- **协作**：Backend Architect `media_session_backend_audit` 主责统一额度和上传前大小校验；Frontend Developer `media_editor_frontend_audit` 确认共同上传流程没有重复请求；Code Reviewer `media_contract_security_audit` 独立审查领域边界，指出路由 50/51 和总大小测试缺口，已采纳。Codex 补齐路由边界测试并独立验收。并发串行化建议超出本轮额度调整，记录为既有边界。
- **边界与回滚**：测试使用内存 Prisma/OSS fixture，没有创建测试数据库，也未向 `daodao_dev` 写入、seed/reset 或迁移。本轮没有真实 OSS 50 张批量上传/数据库持久化或并发请求验收；并发上传计数及累计大小竞态未在本轮改造。回退共享额度、路由、晋升服务及本批测试/文档即可；不删除已有媒体或业务资料。

## 2026-10-10 · v2026.10.10-brand-library-images-delete

- 品牌库列表增加车型主图缩略图、全部图片预览以及空图/加载失败中文占位；编辑轮播图提供“设为主图”、主图标记和指定图片预览，移除由上传顺序推断拍摄角度的旧标签。
- 主图沿用 `images[0]`；保存完整图片次序，上传追加图片保留所选顺序。上传/保存期间锁定排序、移除和离开；后端 `gallery` 满 5 张拒绝继续追加，`cover` 明确指定新图为主图、放在首位并最多保留 5 张。
- 新增 `DELETE /api/admin/v1/brand-models/:id`：PC 管理员及 `vehicles.manage` 门禁、中文 404/409；任一车辆、商城车源或销售订单引用均阻止删除。只删除模板及该模板的 `brand_model_profile` / `vehicle_model` 媒体引用，保留媒体资产、OSS 对象和其他业务主体。
- 商城车源与销售订单在事务内对引用模板加共享行锁，删除模板加互斥行锁；销售订单所有传入 `brandModelProfileId` 的分支统一验证存在，避免绕过预售分支保护。无数据库 schema、migration 或跨端字段变更。
- PC 删除确认取消不发请求，409 保留列表并显示原因，删除末页最后一条后返回有效页。新建车辆复制模板当前图片顺序；已录入车辆保持独立资料。
- 文档：更新 `docs/contract-sync.md`、`跨端共享业务定义.md`、`docs/项目现状总览.md` 及本版本记录。
- 验证证据：PC 全量 106 文件、732 项通过，新增品牌库运行时 9 项；后端专项 4 文件、21 项通过（品牌库、事务回滚、导入解析、详情媒体）。根 lint 832 文件零阻断/零存量警告，根 typecheck 与 PC build 通过；浏览器验证真实图片缩略图、图库翻页、主图重排及取消删除，页面无 console error/warn。完整验收与最终索引复核记录见 `outputs/brand-library-acceptance-20261010.json`。
- Agent：Backend Architect `brand_model_contract` 负责删除、上传及引用锁；Frontend Developer `brand_library_frontend` 负责页面与运行时测试；Code Reviewer `brand_library_review` 独立审查并指出非预售订单也需统一引用锁，已采纳；Codex 整合、文档及独立验收。没有未采纳的阻断建议。
- 边界：按当前单开发库政策未运行根 `npm test`、未创建测试数据库，也未对 `daodao_dev` 执行保存/删除验收；后端目标测试使用内存 Prisma fixture。真实 PostgreSQL 并发锁与生产发布不在本批已验证范围。
- 回滚：回退本批品牌库页面、新增测试、删除/图库路由、商城/销售订单引用锁及上述文档。无数据库回滚步骤；不恢复用户实际执行的删除记录，不删除既有媒体对象。

## 2026-10-10 · v2026.10.10-rich-content-media-upload

- 修复车辆详情公众号式编辑器点击图片/视频后提示“请先保存当前内容，再上传媒体”的问题；品牌型号、新增车辆和已有车辆资料三处入口均接入实时媒体上传回调。
- 新建品牌型号/车辆使用管理员草稿媒体会话，保存时将 `detail/video` 媒体晋升到稳定实体目录，并同步改写 `richContent.assets[].url` 及正文 HTML 中的草稿地址；已有实体直接使用车辆/品牌型号媒体接口。
- `detail`、`video` 媒体只建立 `FileAssetReference`，不再污染车辆主轮播 `images/image`；主图 `cover/gallery` 行为保持不变。运营归档说明继续禁用公开内嵌媒体，附件保持私有。
- API：车辆创建/资料更新及品牌型号新增/更新透传 `richContent` 和 `mediaUploadSessionIds`；新增草稿会话上传与车辆/品牌型号详情媒体上传 helper。无新增数据库迁移。
- 保存与媒体绑定共用一个数据库事务，失败时逆序补偿全部 OSS 移动；原资料保持完整，草稿可以重试。拒绝未携带上传会话的草稿媒体，包含无引号、HTML 实体及 URL 编码地址。三处编辑器在保存期间锁定编辑和追加上传；清空选填品牌关联不再误清理当前草稿会话。
- 文档：同步 `docs/contract-sync.md`、`docs/modules/media/CHANGELOG.md`，真实验收记录见 `outputs/vehicle-rich-content-acceptance-20261010.json`，截图见 `outputs/vehicle-rich-content-saved-20261010.jpg`。
- 验证：PC 专项 6 组 51 项、PC 全量 105 文件 723 项通过；backend 纯单元 4 文件 51 项通过；根 lint/typecheck 和 PC build 通过。浏览器真实验证新增品牌型号图片/视频上传→保存→重新编辑、新增车辆上传图片→保存→重新编辑、已有车辆上传视频→更新→重新编辑，排版与正式地址保留，主图未被详情媒体污染，控制台错误 0；图片加载及视频解码成功。本次临时品牌型号、下线车辆、4 个媒体对象、资产与会话已清理。数据库复核只保留 `daodao_dev`；未运行会重建测试库的根测试脚本。
- 协作：前端 Agent `rich_text_frontend` 完成上传接线；后端 Agent `rich_text_backend` 完成媒体路由；审查 Agent `rich_content_save_review` 定位跨会话回滚及先写资料缺口；Code Reviewer `rich_media_verification` 修复保存期间编辑竞态与清空品牌关联误重置，并审查草稿 HTML 校验。采纳上述结论；Codex 整合事务保存、OSS 补偿并执行独立测试与浏览器验收。没有未采纳的阻断建议。
- 兼容边界：真实 OSS 验收已完成；移动管理端/小程序真机渲染未在本批验收。新建 POST 已成功但响应丢失后，重复提交不提供请求级幂等恢复，应先查询资料；已有实体 PATCH 重试已覆盖。回滚：回退本批前端上传接线/保存锁定、媒体 helper、车辆/品牌型号媒体路由和文档记录即可，无数据库回滚步骤，不删除既有业务媒体。

## 2026-10-10 · v2026.10.10-recursive-form-update-fix

- 修复车辆结构化资料录入时触发 `Maximum recursive updates exceeded`，根因是子组件与品牌型号/车辆新增/车辆编辑父表单的深度监听回写循环，以及字段键顺序变化导致的无穷差异判断。
- 使用递归排序快照比较父子草稿，父草稿替换时完整删除缺失字段；自定义选项按编辑会话保留，取消勾选后仍可重新选择，切换资料时清理候选项和未提交输入。
- 三个入口传入真实编辑会话键：品牌型号编辑序号、新增车辆品牌资料 ID、车辆实体 ID；Element Plus 选项改用 `value`，消除已弃用 API 警告。
- 页面错误边界保留递归更新的可读提示并记录完整错误，便于后续定位。
- 验证：admin-console typecheck、build、根 lint 通过；结构化资料运行时挂载测试及车辆相关流程测试共 24 项通过；浏览器品牌型号和车辆库新增车辆均可添加自定义布局且无错误页。
- 回滚：恢复 `VehicleStructuredFields.vue` 的快照/会话同步、三个入口的会话键和 `AppShell.vue` 错误边界改动即可；无 API 或数据库迁移。

## 2026-10-10 · v2026.10.10-custom-option-rendering

- 修复自定义上装布局、拓展形式、燃料类型、变速箱和标准设备添加后未出现在上方选项列表的问题。
- 结构化资料控件现在统一渲染预设选项与当前自定义值，三处车辆资料入口同步生效。
- 验证：admin-console typecheck 通过；相关布局与车辆编辑流程测试 23 项通过；无 API 或数据库变更。
- 回滚：恢复 `VehicleStructuredFields.vue` 的选项渲染和对应测试即可。

## 2026-10-10 · v2026.10.10-custom-structured-field-sync

- 修复车辆结构化资料中“自定义上装布局/标准设备”等自定义项添加后被父级同步覆盖的问题。
- 统一数组型自定义项的 trim、空值过滤和顺序去重；品牌型号、车辆新增、车辆编辑三处入口共享修复。
- 保持 `parameters`、`fuelType`、`transmission` API 与数据库契约不变，无数据库迁移。
- 验证：admin-console typecheck、build，以及品牌型号布局和车辆编辑流程测试 22 项通过。
- 回滚：恢复 `VehicleStructuredFields.vue` 的同步与自定义项处理逻辑即可。

## 2026-10-10 · v2026.10.10-structured-fuel-transmission-single-entry

- PC 品牌型号、新增车辆和车辆编辑表单删除基础资料区重复的“燃料类型/变速箱”输入。
- `VehicleStructuredFields` 保留为三处车辆资料入口中这两个字段的唯一编辑来源，现有同步逻辑继续回写 `fuelType`、`transmission`。
- 后端 API、数据库字段及小程序/移动管理端契约保留不变；本批无数据库迁移，历史数据无需转换。
- 验证：admin-console 相关布局与流程测试通过；typecheck、build、根 lint 按本批验证结果记录。
- 回滚：恢复上述三个 PC 页面/组件中的重复输入及对应测试即可，不涉及数据库或接口回滚。

## 2026-10-08 · v2026.10.08-vehicle-operation-private-media

- PC 车辆运营/退役附件上传使用稳定车辆 ID 的私有 OSS 目录，业务保存只接收 `assetIds` 并建立 `vehicle_operation_record` 引用；读取按 `vehicles.manage` 和车辆门店/城市数据范围授权。
- 后端车辆运营、车辆退役契约与 PC API/页面测试通过（后端相关 13 项、PC 26 项）；backend/admin-console typecheck 通过。
- 旧 `attachments` URL 只作为历史记录读模型，不接受新写入；不迁移历史文件或 OSS 对象。真实桶和浏览器上传仍需外部验收。
- 回滚：回退车辆附件上传、保存与私有读取授权代码；不自动删除已生成对象。


## V0.66 — 2026-10-07

- 新增车辆实体媒体上传入口 `POST /api/admin/v1/vehicles/:id/assets/upload`，按 `public/vehicles/{vehicleId}/{purpose}` 写入 OSS。
- 新增品牌车型实体媒体上传入口 `POST /api/admin/v1/brand-models/:id/assets/upload`，按 `public/vehicle-models/{modelId}/{purpose}` 写入 OSS。
- 图片用途支持 `cover/gallery/detail`，视频用途支持 `video`；服务端校验 MIME、媒体魔数和 PC 管理员门店数据范围。
- 上传成功后写入 `FileAssetReference`，车辆图片同步更新 `images/image`；业务事务失败时补偿删除 OSS 对象和资产记录。
- PC API 新增 `uploadAdminVehicleEntityAsset`；旧资源不迁移、不兼容。
- 验证：backend 与 admin-console `typecheck` 通过。
- 回滚：回退本批路由/API/文档改动即可，无数据库迁移。

## V0.63-vehicle-description-contract-rework4 — 2026-10-03

- **问题**: `dimensions` 仅存在于 `BrandModelProfile`，`Vehicle` 表缺失，选择品牌档案时尺寸数据丢失
- **整改**:
  - **Prisma schema**: Vehicle 新增 `dimensions Json? @default("{}")`
  - **数据库迁移**: `20261003090000_add_vehicle_dimensions/migration.sql`
  - **后端 admin-vehicles.ts**: schema 校验（`z.object` dimensions）、create/update 数据构建、`toVehicleListItem` API 响应序列化（同时补齐此前缺失的 `parameters`/`configurations`）、`resolveBrandModel` 调用接入 dimensions
  - **前端类型**: `AdminVehicleRecord`、`UpdateAdminVehicleProfileParams`、`AdminVehicleCreateForm`（required）、`AdminVehicleProfileForm` 均添加 dimensions
  - **前端 API**: `appendOptionalBodyObject(body, 'dimensions', ...)` 接入 create 和 update body
  - **前端 plan builders**: `buildVehicleCreatePlan`、`buildVehicleProfileUpdatePlan` payload 接入
  - **前端 UI**: `VehicleCreateDrawer.vue` 三输入框（车长/车宽/车高 mm）、`AdminVehiclesPage.vue` IntakeProfile/applyIntakeProfile/form init 接入
  - **行为测试**: `includes dimensions in create payload when provided`、`includes dimensions in profile update payload` 两个新测试
  - **既有测试修复**: 3 个后端测试 destructure dimensions from template（Prisma JsonValue → InputJsonValue 类型兼容）
- **验证**: 后端 135 files / 654 tests 全通过；admin-console 96 files / 678 tests 全通过；两端 typecheck 0 errors
- **回滚**: 回退 schema/migration + 全链路代码改动即可

## V0.63-vehicle-description-contract — 2026-10-02

- **Issue**: #11 统一车辆资源字段契约并修复新增车辆详情富文本缺失
- **后端**：删除 `backend/src/routes/v1/vehicles.ts` 中的 `buildVehicleDetailHtml` 函数及其对 `detailHtml` 的输出；`GET /api/v1/vehicles/:id` 响应只返回 `description`（富文本 HTML），不再返回 `detailHtml`。
- **小程序**：`miniprogram/pages/vehicle/detail.vue` 将 `detailHtml` 消费改为 `description`；`safeDetailHtml` 计算属性更名为 `safeDescriptionHtml`，消费 `vehicle.description`；`<rich-text>` 增加 `v-if` 空态兜底；修复空详情时保留旧缓存的问题。
- **PC 管理端（三次返工）**：
  - 提取 `composables/use-rich-text-editor.ts` composable，VehicleCreateDrawer、BrandModelLibraryPage、AdminVehiclesPage 编辑模式三处共用同一套富文本逻辑。
  - composable 内置 session guard：异步上传结果通过 sessionId 校验，关闭/切换草稿时旧上传不再写入新草稿。
  - 并发上传计数器：`uploadCount` 替代布尔 `uploading`，支持多批同时上传，全部完成后才解除保存禁用。
  - VehicleCreateDrawer.vue 和 BrandModelLibraryPage.vue 新增 `parameters` 和 `configurations` 编辑入口。
  - AdminVehiclesPage.vue 编辑模式接入 composable，新增 `parametersText`（JSON）和 `configurationsText` 编辑字段。
  - `buildVehicleCreatePlan` 和 `buildVehicleProfileUpdatePlan` 贯通 `parameters`/`configurations` 到 API payload。
  - 前端 API 层 `createAdminVehicle`/`updateAdminVehicleProfile` 增加 `parameters`/`configurations` body 构建。
- **Schema**：无变更。`Vehicle.description`（String, non-null）和 `BrandModelProfile.description`（String, default ""）字段已存在。
- **测试**：
  - `vehicles.contract.test.ts`：恢复 `code`/`message`/`images` 断言，增加 `description` 断言和 `detailHtml` 缺失断言。
  - `admin-vehicle-intake.contract.test.ts` +3：description 持久化与回显、空描述不缓存、品牌修改隔离（PATCH 断言品牌确实被改写）。
  - `admin-vehicles-page-flow.spec.ts` +4：description payload、normalizeRichTextHtml、parameters/configurations payload、默认值。
  - seed 数据车辆 description 改为富文本 HTML 格式。
- **文档**：`docs/contract-sync.md`、`docs/项目现状总览.md`、`miniprogram/docs/小程序端API.md`（标注 description 为 rich-text HTML）。
- **验证**：三端 typecheck ✅；后端 11/11 测试通过（vehicles 3, admin-vehicles 4, intake 4）；admin-console 18/18 测试通过（page-flow 11, api 7）。共 29/29。
- **兼容边界**：项目未正式运营，无线上 `detailHtml` 消费方；删除 `detailHtml` 不保留兼容层。`description` 直接存储富文本 HTML，小程序通过 `<rich-text>` 渲染。
- **回滚**：回退后端删除和前端消费改动即可恢复 `detailHtml`；不涉及数据库迁移。

## V0.63-vehicle-description-contract-rework3 — 2026-10-02

- **Issue**: #11 第三轮返工 — 参数类型保留、清空修复、上传会话隔离补强、字段边界文档
- **变更文件**：
  - `admin-console/src/modules/vehicles/admin-vehicles-page-logic.ts`：`parseParametersText` 改为判别联合返回 `{ ok: true; value } | { ok: false; error }`；`AdminVehicleCreateForm.parameters` 替换为 `parametersText: string`；两个 plan builder 增加解析失败阻断。
  - `admin-console/src/api/vehicles.ts`：`appendOptionalBodyObject` 修改为始终写入有效对象（含 `{}`），区分"清空参数"与"不修改参数"。
  - `admin-console/src/modules/vehicles/composables/use-rich-text-editor.ts`：`startSession` 增加 `uploadCount` 清零（draftKey 变更时旧上传计数不再残留）；`finally` 块增加 `currentSession === sessionId` 守卫（旧会话 finally 不抹掉新会话计数）；新增 `draftKey` 选项和 `onScopeDispose` 清理。
  - `admin-console/src/modules/vehicles/components/VehicleCreateDrawer.vue`：键值参数编辑器替换为 JSON 文本域；composable 接入 `draftKey`。
  - `admin-console/src/modules/vehicles/pages/BrandModelLibraryPage.vue`：键值编辑器替换为 JSON 文本域 + 解析错误展示；composable 接入 `draftKey`。
  - `admin-console/src/modules/vehicles/pages/AdminVehiclesPage.vue`：创建表单初始化补齐 `parametersText`/`configurations`；profile 应用设置 `parametersText`；编辑模式 composable 接入 `draftKey`。
- **字段边界**：`dimensions` 为品牌级字段（BrandModelProfile），Vehicle 表无 `dimensions` 列；`resolveBrandModel` 首次创建时拷贝品牌字段到车辆，后续品牌修改不覆盖已有车辆字段。
- **测试**：
  - `admin-vehicles-page-flow.spec.ts` +4：参数复杂类型 JSON 往返保留（嵌套对象/数组/布尔/字符串数字"001"）；非法 JSON 阻断返回中文错误；数组参数阻断返回中文错误；空对象 `{}` 不被清除（区分清空与省略）。现有测试全部迁移到 `parametersText`。
  - `use-rich-text-editor.spec.ts` +3（新文件）：A/B 上传跨会话隔离（旧会话 finally 不影响新会话 uploadCount）；同会话并发上传计数正确递减；关闭抽屉重置计数并使挂起上传失效。
- **验证**：admin-console typecheck ✅；96 文件 676 测试全通过；后端 vehicles.contract.test.ts 3/3 通过。lint 0 error。
- **兼容边界**：参数编辑从键值对（String/Number 强转）改为 JSON 文本域，所有类型原样保留；空对象 `{}` 现在会发送到后端（可清空参数字段），旧行为是省略不发。
- **回滚**：回退上述文件改动即可；不涉及数据库迁移或后端改动。

## V0.64 - 2026-10-06
- 统一品牌型号与实车规格契约：新增结构化水电、排量、拓展、驾驶要求、铺位尺寸等参数校验与四端同步字典。
- 修正车辆创建时模板规格继承：明确传入的空数组、空对象和零值保留，实车保存独立快照。
- 公共车辆列表、微信详情和移动管理现场任务补齐参数、配置、选装包、尺寸展示；导入字段拆分配置与选装包。
- 验证：backend vehicle-spec 单元测试、backend/admin-console typecheck、check:vehicle-spec。
- 回滚：恢复本批新增规格同步文件及路由改动；不涉及数据库迁移。

## V0.65 - 2026-10-06
- PC 管理端品牌型号新增/编辑、车辆库新增车辆、原有车辆编辑统一接入结构化车辆资料编辑器。
- 新增上装布局、拓展、排量、驾驶资质、水电容量、设备配置、铺位尺寸、配置和选装包的勾选与自定义录入。
- 三个入口写入同一 parameters/configurations/features 结构，保留历史自定义参数。
- 验证：admin-console vue-tsc 类型检查通过。
- 回滚：移除 VehicleStructuredFields 组件及三个入口的接入即可恢复原界面。

## V0.65.1 - 2026-10-06
- 修复 VehicleStructuredFields.vue 在 script setup 内导出常量导致的 Vite 编译失败；选项改为组件内部常量，录入字段与 API 不变。
- 文档：本模块 CHANGELOG.md。
- 验证：npm --prefix admin-console run build 成功（包含 vue-tsc 与 Vite 编译）；本地 5175 页面刷新后错误遮罩消失。
- 兼容边界：不涉及数据库 schema、迁移或 API 变更。
- 回滚：仅本组件声明改动；恢复旧 export 声明会重新触发编译失败。

## V0.65.2 - 2026-10-06
- 修复结构化录入组件复选框、单选框、铺位尺寸无法回写的问题：改用组件内可写响应式草稿并深度同步父表单。
- 增加布局、拓展、燃料、变速箱、设备、配置和选装包的自定义录入框。
- 验证：PC 管理端 build/typecheck、根 lint；浏览器实际勾选“单排卡座”状态变为选中，点击“添加铺位”出现长度、宽度和移除控件。
- 回滚：恢复 VehicleStructuredFields.vue 上一版本即可。

## V0.65.3 - 2026-10-06
- 按行业化录入方式重整设备配置：标准配置仅保留设备名称，容量、类型和尺寸改为独立字段。
- 新增冰箱容量（L）、坐便器类型、滚筒洗衣机重量（kg）、电视尺寸（英寸）、空调类型字段及后端校验。
- 小程序与四端规格格式化器使用独立字段显示单位，避免把容量和规格拼接在配置名称中。
- 验证：车辆规格测试 4 项通过，PC 管理端类型检查通过，浏览器品牌型号录入窗口已显示新字段。
- 兼容边界：旧的自定义 equipment 文本仍保留；历史参数不会自动猜测迁移。
- 回滚：恢复本次组件、规格格式化器和校验改动即可。

## V0.65.4 - 2026-10-06
- 驾驶资质改为汽车驾驶证准驾车型勾选：C1、C2、C6、A1、A2、B1、B2；移除蓝牌/黄牌和自由文本录入。
- 监控标准配置改为“监控”，不再使用“四路监控”等数量描述。
- 车辆主图统一为最多 5 张主轮播图：全景、左前、右前、左后、右后；品牌型号和车辆库入口均增加 5 张限制与位置说明。
- 删除 PC 录入组件中的选装包入口；格式化器不再展示选装包。
- “说明”统一改名为“车辆详情”，编辑器提示改为面向小程序详情页的文字、标题、列表、图片、视频说明。
- 兼容边界：数据库旧 configurations 字段暂未执行迁移删除，避免直接丢弃既有数据；新录入不再写入和展示该字段，后续统一清理迁移。
## V0.65.5 - 2026-10-06
- 驾驶证类型统一为 C1、C2、C6、A1、A2、B1、B2，后端校验与四端车辆规格字典同步。
- 监控标准配置统一显示为“监控”，移除“有监控”文案。
- 验证：vehicle-spec 同步检查与车辆规格专项测试。
- 回滚：恢复车辆规格字典和后端枚举即可。
## 2026.10.06-rich-content-and-vehicle-spec-final

- 车辆与品牌型号详情统一使用 `richContent` JSON；旧 `description`、`configurations` 运行时字段和接口已删除。
- 驾驶证类型固定为 C1、C2、C6、A1、A2、B1、B2，监控统一为“监控”，选装包录入项已删除。
- 数据库迁移：`20261006090000_replace_rich_text_content`，并新增 `20261006120000_drop_campsite_description_html` 清理营地历史 HTML 字段。
- 验证：后端 678 项、PC 67 项专项、移动管理端和小程序契约测试通过。
- 回滚：需按迁移顺序回退代码和数据库迁移，不提供旧接口双写。

## 2026.10.06-brand-model-editor-layout
- 版本：2026.10.06-brand-model-editor-layout。
- 代码/API：品牌型号资料录入从弹窗改为全页面卡片布局；基础资料、车辆结构化资料、车辆详情、车辆主轮播图分区展示；移除重复的“配置/自定义配置”入口；详情编辑器统一提供正文、标题、颜色、对齐、列表、引用、分隔线、链接、媒体、撤销重做等工具，并在提交边界转换为 `RichContentDocument` JSON。
- 交付物：`outputs/vehicle-detail-wireframe.svg`、`outputs/vehicle-detail-wireframe.png`，描述小程序车辆详情页主图、核心参数、结构化配置、车辆详情和底部预订栏布局。
- 验证：`brand-model-library-layout.spec.ts`、`admin-vehicles-page-flow.spec.ts`、`use-rich-text-editor.spec.ts` 共 24 项通过；admin-console typecheck、build、lint 通过。
- 兼容边界：不新增旧 HTML 双写；数据库字段和四端统一 JSON 契约沿用本批次既定迁移边界。
- 回滚：回退品牌型号页面、结构化字段组件和富文本命令签名，并移除本次线稿交付物。

## 2026.10.06-vehicle-full-page-and-rich-editor
- 版本：2026.10.06-vehicle-full-page-and-rich-editor。
- PC 车辆库的新增车辆、车辆资料、车辆详情和运营处置入口统一改为全屏页面容器，表单按基础资料、车辆档案、结构化资料、车辆详情和操作区分组，宽屏三列、窄屏响应式收缩。
- 新增共享 `RichContentEditor`，品牌型号、新增车辆、车辆资料、归档车辆详情、帮助文章和租车须知统一使用同一套正文/标题/颜色/对齐/列表/引用/分隔线/链接/图片/视频/撤销重做工具。
- 富文本编辑边界统一转换为 `RichContentDocument` JSON；普通段落保持可读文本，标题、列表和媒体保留结构。
- 新增一次性迁移，将车辆资产归属旧文案“道道房车自营”改为“叨叨房车自营”；新建车辆默认使用新文案。
- 验证：PC 专项 42 项通过，PC typecheck/build 通过；后端数据库迁移文件已生成，未在生产环境执行。
- 兼容边界：未保留旧的分散编辑器入口；营地普通描述仍按现有普通描述字段保存，未改动其独立契约。
- 回滚：回退共享编辑器、车辆全屏容器、内容逻辑和资产归属迁移；数据库回滚需按迁移顺序执行。
## 2026-10-11 · v2026.10.11-vehicle-master-fields-cleanup

- PC 车辆新增与车辆资料编辑删除 VIN 和“资产归属”输入，仅保留“来源”；车辆列表/详情摘要也不再展示 VIN。
- 车辆主档前端请求构建和后端 `/api/admin/v1/vehicles` 创建、资料更新契约不再接收或写入 `vin`、`assetOwner`。
- 数据库中的 `Vehicle.vin`、`Vehicle.assetOwner` 暂不删除：托管核验、静态停放、历史迁移和部分销售/合同流程仍把 VIN 作为独立运营识别信息使用；这些字段不属于车辆主档录入契约。
- 验证：admin-console/backend typecheck；车辆主档页面与 API 契约专项测试；根 lint/typecheck 按交付前基线复核。
- 兼容边界：旧测试夹具中的 VIN 仅作为历史输入数据保留，新的车辆主档请求会被前端忽略且后端严格拒绝未知字段；不执行数据库字段删除或历史数据清理。
- 回滚：恢复车辆主档页面字段、前端请求字段和后端 schema/写入映射即可；无数据库回滚步骤。

## 2026-10-11 · v2026.10.11-store-vehicle-vin-cleanup

- PC 门店车辆列表和编辑抽屉删除 VIN 展示、输入和提交参数，避免调用不接收 VIN 的车辆主档更新接口并造成静默丢弃。
- 数据库 `Vehicle.vin`、其他运营域读取和车辆主档 API 契约不变；托管、验收、销售和历史数据核验继续单独处理。
- 验证：待本批 admin-console typecheck、门店相关页面测试和索引刷新完成后补录结果。
- 回滚：恢复 `StoreListPage.vue` 的展示、表单和提交字段即可，不涉及数据库回滚。

## 2026-10-14 · v2026.10.14-business-vin-removal

- 决议：按用户最终确认删除所有业务 VIN 字段与历史数据；车辆身份改由车辆 ID、车辆名称、门店和车牌组成。
- 代码/schema：删除 `Vehicle.vin`、`HostingOwnerCarApplication.vin`、`StaticParkingVehicle.vin` 及索引；销售快照、托管返回、后台搜索和电子合同车辆标识不再读写 VIN。
- 迁移：新增 `20261014100000_remove_business_vin_fields`，先递归清理已知业务 JSON 中的 `vin` 键，再删除列；历史 migration 不改写。合同冻结正文、签署归档和备份副本另按留存策略处理。
- 验证：静态停放 3/3、销售订单 12/12、电子合同 6/6、托管 8/8；后端 typecheck、PC typecheck、移动端相关单元测试 200/200 通过，均使用新建 `daodao_test_run_*` 临时库或本地测试环境。
- 边界：尚未迁移 `daodao_dev`/既有 `daodao_test`，尚未执行 Docker 切换、HBuilderX/真机和生产合同/归档清理；小程序本轮没有发现 VIN 运行时调用。

# 2026-10-14 VIN 历史备份清除与单库收口

- 版本：vehicles-2026.10.14-vin-retention-closure
- 文档：更新车辆现状、治理台账和数据库环境说明，明确业务库仅保留 `daodao_dev`。
- 代码/schema/API：沿用第 190 条迁移后的无 VIN 业务 schema；未改写历史 migration。
- 验证：`daodao_dev` 190/190 migration，业务 `vin` 列 0；旧 `daodao_test` 已删除；迁移前含 VIN 的仓库/已知安全转储已清理；迁移后开发库 dump 可用。
- 兼容边界：历史 migration、changelog、合同模板保留；外部 OSS 或第三方签署归档不在本机可验证范围。
- 回滚：仅可使用迁移后开发库恢复点或重新构建前向环境；旧 VIN 备份已按用户确认删除。

