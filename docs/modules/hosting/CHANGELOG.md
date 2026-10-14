# 托管模块变更记录

## 2026-10-14 · v2026.10.14-final-gate

- 版本/日期：`2026.10.14-owner-car-final-gate-v1`，2026-10-14。
- 验证：修复清理脚本和 PC smoke 后，根级 `npm test` 最终退出 0；隔离浏览器 22/22，小程序真实 API 合同通过，`npm run lint`、`npm run typecheck` 通过。两个保留库已完成第 189/190 条迁移。
- 兼容边界：完整 PC 真实外部 smoke、HBuilderX/微信开发者工具真机和生产君子签仍未验收。

## 2026-10-14 · v2026.10.14-owner-car-smoke-vehicle-id

- 版本/日期：`2026.10.14-owner-car-smoke-vehicle-id-v1`，2026-10-14。
- 变更文档：本 CHANGELOG、`docs/项目治理台账-2026-10-14.md`。
- 代码/schema/API：PC 真实 API smoke 在提交托管核验前按申请门店、托管业务形态、车牌、状态和车主绑定关系选择车辆，提交 `vehicleId` 与车辆库车牌，移除旧 VIN 核验项。生产 API/schema 不变。
- 验证：车辆选择回归测试与根 lint/typecheck 通过；完整 PC 真实 API smoke 尚未在隔离后端上复测，不据此宣称全链路通过。
- 兼容/回滚：如果没有合格车辆，smoke 会明确失败；不能回退到伪造 VIN 绕过业务校验。既有保留库未改写。

## 2026-10-14 · v2026.10.14-owner-car-test-cleanup-no-vin

- 版本/日期：`2026.10.14-owner-car-test-cleanup-no-vin-v1`，2026-10-14。
- 变更文档：本 CHANGELOG；业务 API 和数据库 schema 未变。
- 代码/schema/API：隔离验收的自有车托管清理脚本不再以已删除的申请/车辆 VIN 列检索或删除测试数据，保留测试电话、合同号、车牌和明确的测试车辆 ID 范围。
- 验证证据：根级测试中后端 841/841 通过、隔离浏览器 20/22；两项托管浏览器测试均因该脚本查询不存在的 `vin` 列失败，形成修复前复现。修复后使用另一新建 `daodao_test_run_*` 库复跑隔离 HTTP，浏览器 22/22 与小程序真实 API 合同均通过，命令退出 0；根级全量门槛尚未重新整轮执行。
- 兼容边界：清理脚本只允许对本轮新建的 `daodao_test_run_*` 库写入；不运行于 `daodao_dev` 或既有 `daodao_test`。不能以此证明 VIN 全域运行代码与历史数据已经清除。
- 回滚：恢复脚本前须核对 Prisma 已无 VIN 列；不回滚数据库，也不清理保留库。

## 2026-10-14 · v2026.10.14-owner-car-no-vin-contract-gate

- 变更文档：`docs/contract-sync.md`、`docs/项目分域盘点-2026-10-11.md`、本 CHANGELOG。
- 代码/API：自有车托管电子合同不再把车辆库 VIN 作为签约前置条件；合同车辆标识改用绑定车辆名称与绑定车牌。移动管理端托管核验完成结果不再携带 VIN，任务通用页面也不再向 `hosting_verify` 显示 VIN 输入框；后端完成核验时也不再把车辆库 VIN 新写入托管申请或资产快照。车辆关联仍以 `vehicleId` 为准，静态停放入场和普通租赁取还车的 VIN 流程不在本次范围。
- 验证：后端电子合同定向测试 6/6 通过，使用新建 `daodao_test_run_*` 临时库；移动管理端完整单元、工具链和隔离 smoke 通过，包含托管完成结果不带 VIN 的回归测试。微信/HBuilderX 真机及生产君子签真实签署仍未验证。
- 兼容/回滚：不修改数据库 schema、不删除历史申请 VIN 或车辆库 VIN；回滚代码前应先核对无 VIN 托管车辆是否已经创建合同，不能只恢复合同 VIN 门槛而不处理已创建合同。

## 2026-10-13 · v2026.10.13-owner-car-vin-residual-audit

- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本 CHANGELOG；代码、schema、API 和运行数据未改。
- 审计事实：申请和专用核验输入已不要求 VIN，`assetIntake.vehicleId` 为车辆关联依据；后端仍把车辆库已有 VIN 复制到申请列/快照，PC 列表只读展示。托管电子合同目前又要求绑定车辆有 VIN，因此“现场核验无需 VIN”尚不等于无 VIN 新车可完成签约。通用租赁任务、静态停放和销售的 VIN 路径是独立范围。
- 验证与边界：跨端 API/移动端 Agent 核对请求 schema、后端写入/读取、PC/移动页面、共享类型、seed 和测试；Codex 只读核对开发库自有车申请 0 条、既有保留测试库 3 条且 `vin`、`vehicleId` 均为空。本批未执行写库测试或真机。申请列与快照清理、托管电子合同替代车辆标识须在产品边界确认后另行实施；回滚仅恢复盘点文字，不恢复核验 VIN 输入。

## 2026-10-13 · v2026.10.13-owner-car-task-vehicle-candidates

- 变更文档：docs/contract-sync.md、docs/项目现状总览.md、本记录。
- 代码/schema/API：新增任务范围 GET /api/ops/v1/tasks/:id/hosting-vehicles，仅向当前指派的移动管理员返回选择所需车辆字段，不暴露 VIN。移动端按任务加载并选择，完成提交仍使用 assetIntake.vehicleId 与车辆库车牌。无 schema 或迁移变更。
- 验证：候选查询单元测试 1/1、后端托管合同测试 8/8（新建 daodao_test_run_* 临时库）、移动端单元测试 199/199、三端类型检查与根 lint 通过。修正两处 PC E2E 组件定位及过期的托管测试清理模型调用后，隔离 PC 浏览器 22/22、小程序真实 API 合同 14/14 通过；根 `npm test` 后续也退出 0。每轮均使用新建临时库，结束后确认无 daodao_test_run_* 残留。移动管理端 smoke 已改为隔离环境的就绪/身份探针，不覆盖现场任务；HBuilderX/微信/支付宝产物及真机尚未复验。
- 兼容/回滚：既有 PC 车辆选择及提交路径不变；旧 VIN 核验请求继续拒绝。回滚前核对已完成任务，不回滚或清空保留库。

## 2026-10-13 · v2026.10.13-owner-car-vehicle-id-verification

- 变更文档：`docs/contract-sync.md`、`docs/文档索引.md`、本记录；历史描述以本版本的核验契约为准。
- 代码/schema/API：自有车托管核验改为提交已选车辆的 `vehicleId`，不再录入 VIN；后端核对门店、车牌、托管业务形态、状态及绑定。数据库 schema 暂无迁移，车辆库原有 VIN 资料不删除。PC 与移动管理端及各自测试同步调整中。
- 验证：后端契约定向 30/30、后端完整套件 839/839（临时测试库）；PC 托管页面定向 20/20、PC 类型检查通过。隔离 HTTP、真实附件和跨端联调尚未完成，不能据此宣称全链路通过。
- 兼容/回滚：旧 `assetIntake.vin` 请求拒绝；历史 VIN 只读保留，不提供双写兼容。回滚代码前应核对尚未运营数据与已产生的车辆绑定，不能直接回退保留库。

## 2026-10-13 · v2026.10.13-mobile-owner-car-no-vin

- 代码/API：移动管理端自有车现场核验不再显示或提交 VIN，改为使用任务已选 `vehicleId`；静态停放现场入场的 VIN 契约不变。
- 验证：移动管理端完整单元测试 197/197、根级 lint 和 typecheck 通过；Docker 未启动，后端 HTTP/数据库联调尚未复验。
- 兼容/回滚：移动端旧 VIN 字段不再进入托管核验 `assetIntake`；普通租赁取还车的 VIN 扫码证据和静态停放 VIN 业务不在本次变更范围。

## 2026-10-14 · v2026.10.14-hosting-vin-removal

- 自有车托管、静态停放现场验车和托管电子合同全流程不再接受或展示 VIN；车辆 ID 是唯一车辆关联键，车牌仅作现场一致性校验。
- `GET /api/ops/v1/hosting/static-parking/workbench/vehicles` 按指派人员门店返回可选车辆的 ID、名称和车牌，移动端不再要求人工录入 VIN。
- 迁移与验证边界同车辆模块 2026-10-14 记录；历史签署材料、归档文件和备份不在本批静默改写。
## 2026-10-14 · v2026.10.14-remove-orphan-static-parking-client-export

- 范围：删除小程序 `miniprogram/api/hosting.ts` 中无页面、无测试、无动态导入调用的 `submitStaticParkingApplication` 客户端封装及默认导出成员。
- 事实与边界：后端 `POST /api/v1/hosting/static-parking/apply` 仍被静态停放契约测试和现行 API 文档使用，未删除后端路由、schema、数据库结构或小程序现行套餐/申请查询及续费链路。
- 验证：删除前后对客户端源码、页面、测试和动态导入执行精确符号检索；小程序静态停放续费单元测试 7/7 通过，根级 `npm run typecheck` 通过。索引服务刷新当前受其内部解析错误阻断，已单独记录，不以旧索引状态冒充最新刷新。
- 回滚：恢复本文件中删除的函数和默认导出成员即可；不涉及数据库、Docker、保留测试库或外部渠道。

## 2026-10-14 · v2026.10.14-mobile-onsite-no-vin-scan

- 版本/日期：`2026.10.14-mobile-onsite-no-vin-scan-v1`，2026-10-14。
- 代码/schema/API：移动管理端现场任务删除“扫码填入”入口、`scanCode`/`scanSource` 现场结果字段和扫码工具导出；托管核验继续使用 `vehicleId`、车牌、门店和业务形态，不再保留 VIN 输入或 VIN 测试 fixture。拍照、定位、签名、离线草稿、检查项和异常记录不变。
- 验证：`npm.cmd --prefix mobile-admin run test:unit`，200/200 通过；运行代码、移动端测试和商城只读审计测试不再生成业务 VIN 数据。
- 兼容/回滚：这是未正式运营阶段的直接契约收口；不提供旧扫码/VIN 字段兼容。回滚前必须重新获得产品确认并恢复对应四端契约、测试和权限边界。
