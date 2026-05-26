# 跨端契约现状

更新日期：2026-05-26

本文件不再保留滚动过程记录，只保留当前仍然生效的跨端事实、验证基线和已知边界。

## 1. 当前权威文档

当前仓库内保留的结果文档如下：

1. `README.md`
2. `docs/项目现状总览.md`
3. `docs/development-environment.md`
4. `docs/测试数据初始化与验收清单.md`
5. `docs/小程序图片资产清单与提示词.md`
6. `docs/四端用户培训FAQ.md`
7. `跨端共享业务定义.md`
8. `miniprogram/docs/小程序端API.md`
9. `docs/GitNexus代码图谱使用指南.md`
10. 本文件

若这些文档之间出现冲突，以小程序真实页面、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和当前通过验证的代码实现为准。`docs/GitNexus代码图谱使用指南.md` 只用于修改范围和关系图谱维护，不替代业务契约事实源。

## 2. 当前跨端规则

### 2.1 业务锚点

- 小程序端是当前真实业务锚点
- PC 管理端负责审核、配置、调度、财务、运营，也必须具备取车、还车、自有车托管核验等履约节点的桌面兜底执行能力
- 移动管理端负责现场移动执行，发挥拍照、扫码、定位、签名和现场快速提交优势，但不是唯一履约执行入口
- 后端负责统一状态机、接口、上传、seed 和合同测试

### 2.2 接口边界

- `/api/v1/*`：用户侧和小程序端
- `/api/admin/v1/*`：PC 管理端
- `/api/ops/v1/*`：移动管理端
- PC 与移动管理端推进同一履约任务时必须复用同一后端状态机；PC 正式入口优先使用 `/api/admin/v1/fulfillment/*`，移动端入口使用 `/api/ops/v1/*`

### 2.3 共享状态口径

#### 订单状态

`pending`、`paid`、`confirmed`、`ready`、`in_use`、`completed`、`cancelled`、`refunded`

#### 现场执行记录状态

`pending`、`accepted`、`in_progress`、`completed`、`cancelled`

#### 托管申请状态

`pending`、`approved`、`verify_pending`、`verified`、`rejected`

#### 车辆来源类型

`self_operated`、`hosting`、`agency`、`partner`

#### 门店类型

`direct`、`agency`、`partner`

#### 营地/旅游供应商类型

`direct`、`agency`、`partner`、`other`

### 2.4 金额口径

- 数据库存储以“分”为内部单位
- 对外接口统一返回“元”

### 2.5 历史快照边界

- 用户主页现行路径是 `GET /api/v1/community/users/{id}/profile`，不是旧文档中的 `GET /api/v1/community/users/{id}`。
- 社区图片上传现行路径是 `POST /api/v1/community/upload/image`，不是旧文档中的 `POST /api/v1/community/upload-image`。
- 社区图片上传现行请求体是 `multipart/form-data` + `file`，不再接受 JSON `{ filePath }` 假上传。
- 首页社区精选直接复用 `GET /api/v1/community/posts?featured=true&page=1&pageSize=4`，不再单造首页精选接口。
- 众筹统计现行路径是 `GET /api/v1/crowdfunding/statistics`，不是旧草案中的 `GET /api/v1/crowdfunding/stats`。
- 2026-05-10 历史快照曾标注众筹份额市场、收益提现、自用预约仍是 400 占位；当前 2026-05-20 基线已由 `backend/src/routes/v1/crowdfunding.ts`、`backend/tests/crowdfunding.contract.test.ts` 和 `miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs` 覆盖为真实闭环。当前有效路径包括 `GET /api/v1/crowdfunding/shares/{id}`、`GET /api/v1/crowdfunding/share-market`、`POST /api/v1/crowdfunding/shares/sell`、`POST /api/v1/crowdfunding/shares/:id/buy`、`POST /api/v1/crowdfunding/shares/:id/cancel`、`GET /api/v1/crowdfunding/income-records`、`POST /api/v1/crowdfunding/withdraw`、`GET /api/v1/crowdfunding/self-use/available-dates`、`POST /api/v1/crowdfunding/self-use/book`。
- `GET /api/v1/users/crowdfunding/assets` 不存在；不要按旧草案补这个入口。

### 2.6 UI 约束

- PC 管理端桌面宽度必须保持左右布局，不允许在桌面场景回退成上下堆叠主布局
- 支付审核归入“财务资金”语义，不再与单一订单页概念混淆
- 订单列表中的托管自用单不再进入通用履约台，统一回到托管中心链路处理

### 2.7 页面装修口径

- 小程序页面装修统一由 PC 管理端 `/content/home` 的“页面装修”承载，不再拆成多个分散内容入口
- 用户侧页面装修统一读取 `GET /api/v1/content/pages/{key}`，当前有效 `pageKey` 为 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`
- 首页 Banner/公告、优惠券商城轮播、会员视觉图、社区业务入口卡、托管公告与空状态、推广海报模板均纳入同一装修域
- 旧 `GET /api/v1/miniprogram/banners` 与 `GET /api/v1/miniprogram/notices` 可继续保留兼容，但当前页面主读取口径以 `content/pages` 为准

## 3. 当前已闭环业务域

以下业务域已经具备“真实 backend + 相关前端接入 + 自动化验证”闭环：

| 业务域 | 当前结论 |
| --- | --- |
| 认证与用户资料 | 已闭环 |
| 城市、门店、地址解析 | 已闭环 |
| 车辆列表、详情、收藏、库存锁 | 已闭环 |
| 订单创建、详情、取消、删除、状态回流 | 已闭环 |
| 余额/渠道支付、线下转账凭证上传与审核 | 已闭环 |
| 现场执行记录、移动端接单/完成、订单联动 | 已闭环 |
| 钱包与提现审核 | 已闭环 |
| 托管购车、自有车托管、车主自用 | 已闭环 |
| 众筹项目、认购、份额交易、收益提现、自用预约 | 已闭环 |
| 营地与旅游预订工作台 | 已闭环 |
| 页面装修（首页、优惠券商城、会员、社区、托管、推广中心）、租车须知、社区、帮助、评价、分享推广 | 已闭环 |
| 会员、优惠券、特惠、通知模板、系统账号/角色/设置 | 已闭环 |

## 4. 2026-05-18 基线收口

本轮围绕“是否还有未完成任务”和“各端是否还存在交互断裂”做了完整复核，新增收口如下：

### 4.1 自有车托管联调污染清理

- 新增 `scripts/hosting-owner-car-test-cleanup.mjs`
- PC 管理端 `tests/e2e/hosting-owner-car-review.spec.ts` 接入共享清理
- 移动管理端 `scripts/real-api-smoke.mjs` 接入共享清理
- 目的：防止真实联调创建的自有车申请、绑定和车辆资产污染后续四端测试

### 4.2 小程序 P0 车辆契约健壮性修复

- `miniprogram/tests/contract/p0-api-contract.test.mjs` 新增分页扫描逻辑
- 不再假定 `vehicle_001` 永远位于第一页
- 目的：避免真实托管联调数据增加后把种子车辆挤出第一页，导致小程序 P0 契约误报

### 4.3 仓库级闸门已通过

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
```

当前结论：截至 2026-05-18，本仓库没有新的跨端阻断性失败留在主验证闸门内。

### 4.4 本地测试库与 `[TEST]` 验收数据基线

- 新增根命令：`npm run db:reset:test-data`
- 新增重置脚本：`scripts/reset-test-database.mjs`
- 新增人工验收 seed：`backend/prisma/manual-verification-seed.ts`
- 当前本地重置链路采用“基础 seed + 人工验收 seed”双层策略：
  1. `backend/prisma/seed.ts` 保持自动化测试所需基线
  2. `backend/prisma/manual-verification-seed.ts` 只负责四端手工验收数据
- 所有人工验收数据统一使用 `[TEST]`、`TEST-`、`test_` 标记，避免与正式业务概念混淆
- PC 管理端系统配置页新增测试数据管理入口：
  - `POST /api/admin/v1/system/test-data/seed` 一键补齐人工验收测试数据
  - `POST /api/admin/v1/system/test-data/clear` 只按 `[TEST]`、`TEST-`、`test_`、`manual_verification_seed` 标记清除人工验收数据
  - 两个动作均要求 `system.settings.manage` 权限，并写入 `system.test_data.seed` / `system.test_data.clear` 审计日志

### 4.5 小程序页面装修统一收口

- 后端新增用户侧读取接口：`GET /api/v1/content/pages/{key}`
- PC 管理端 `/content/home` 已升级为统一“页面装修”入口，集中管理 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`
- 后端新增装修图片上传接口：`POST /api/admin/v1/content/assets/upload`
- 小程序已切换到真实装修配置的页面包括：
  - `pages/index/index.vue`
  - `pages/business/coupon-mall/index.vue`
  - `pages/business/membership/index.vue`
  - `pages/community/index.vue`
  - `pages/hosting/index.vue`
  - `pages/profile-sub/promotion-center.vue`
- 小程序页面仍保留本地静态兜底资源，避免后台未发布、配置不完整或图片为空时页面直接留白
- 自动化证据：
  - `miniprogram/tests/unit/content.test.ts`
  - `miniprogram/tests/unit/source-hygiene.test.ts`
  - `admin-console/tests/content.api.spec.ts`
  - `backend/tests/admin-content-operations.contract.test.ts`

### 4.6 订单流转与托管分流补强

本仓库的订单主流程口径统一改为“业务节点完成后自动触发下一步工作”。PC 管理端可以回看、补录人员和处理异常兜底，但不把普通订单主链路设计成先人工指派任务再推进状态。

2026-05-21 已登录真实后台只读核验：订单管理菜单按“全部订单、待付款、已付款、待取车、待还车、已完成、售后订单”分状态页；列表动作模板以“确认付款、确认取车、确认还车”等业务节点推进订单，不存在普通租赁订单先进入人工指派任务再推进状态的主链路。

- `admin-console` 的订单列表、订单详情与现场执行记录已经区分普通租赁订单和托管自用订单
- 普通租赁订单主流程：
  - 用户下单后进入 `pending`，完成余额/渠道支付或线下转账审核通过后进入 `paid`
  - 线下转账审核只确认资金，不替代订单确认；订单仍保持 `paid`，PC 管理端跳转订单详情等待确认或拒单
  - PC 管理端调用 `/api/admin/v1/orders/{orderNo}/decision` 确认订单后推进到 `confirmed`
  - 后端在订单确认事务内自动创建或复用 `pickup` 取车交付记录；该记录是现场执行记录，不是普通订单主流程的人工派单前置条件
  - 取车交付记录进入 `accepted` 或 `in_progress` 时，订单可联动到 `ready`；取车完成后订单进入 `in_use`
  - 还车回收记录完成后订单进入 `completed`，车辆锁定释放；维修、清洁、巡检、异常跟进只作为现场或售后补充记录，不直接污染订单状态
  - `PUT /api/v1/orders/{orderNo}/status` 与 PC 管理端旧状态直改路由均只保留为废弃兼容保护，固定返回 410；订单状态必须由支付、订单确认、现场节点完成或售后单据产生
  - `/fulfillment/tasks` 更名为“现场执行记录”，保留为自动生成记录回看、人员补录和异常兜底入口，不再表达为普通订单唯一调度主流程
- 营地预订主流程：
  - `pending_payment` 用户提交预订并待支付
  - `paid` 支付完成，等待运营确认预订
  - `confirmed` 完成确认预订，等待现场入住
  - `checked_in` 办理入住完成
  - `checked_out` 办理离营完成
  - `completed` 完成归档；退款走退款单审核，不通过“状态推进”替代业务节点
- 旅游订单主流程：
  - `pending_payment` 用户报名并待支付
  - `paid` 支付完成，等待确认成团订单
  - `confirmed` 完成成团确认
  - `departed` 登记出发完成
  - `completed` 完成行程归档；退款走退款单审核
- 托管自用订单在 PC 管理端统一回到托管中心审核与处理，不再与日常租赁混排
- 自有车托管审核通过后，PC 管理端留在托管中心页面内完成“生成核验任务 -> 指派现场核验人 -> 必要时 PC 录入核验结果并入库”，不跳普通租赁现场执行记录页
- 托管中心列表已回写核验任务执行人字段 `fulfillmentAssigneeId`、`fulfillmentAssigneeName`、`fulfillmentAssigneePhone`
- 2026-05-25 起，PC 管理端可通过 `PUT /api/admin/v1/fulfillment/tasks/:id/status` 完成自有车托管核验，提交 `assetIntake` 后仍由后端统一完成车辆资产、托管绑定和申请状态回写；移动端继续使用 `/api/ops/v1/tasks/:id/status` 处理现场核验。
- 2026-05-26 起，PC 自有车托管核验的浏览器 E2E 已覆盖真实页面点击“PC 录入核验”、提交关键 assetIntake 字段、完成入库回写；移动端账号访问 `/api/admin/v1/fulfillment/tasks/:id/status` 会被 403 拦截，后端合同测试同步固定该权限边界。
- 2026-05-25 起，PC 管理端现场执行记录可提交结构化取车/还车 `completionResult`：取车支持里程、油/电/水、设备、照片/签收 URL、费用和异常说明；还车额外支持损伤、超时和清洁状态。后端仍通过同一履约任务状态入口落库 `metrics`、`checklist`、`attachments` 和 `issueReports`，并保持订单状态联动。
- 2026-05-25 起，PC 管理端和移动管理端推进同一履约任务时，状态流转审计统一写入 `FulfillmentTaskLog.operatorSource`、`previousStatus`、`nextStatus`、`completionSummary`、`attachmentCount`、`sensitiveOverride` 和 `metadata`；状态校验与审计构造集中在 `backend/src/services/fulfillment-service.ts`。

### 4.7 2026-05-20 针对性验证

以下验证基于 2026-05-20 当前代码与重建后的本地 Docker 后端完成：

```powershell
cd E:\daodaorv
npm --prefix admin-console run typecheck
npm --prefix admin-console test -- order-detail-page-flow.spec.ts order-review-flow.spec.ts order-list-page-flow.spec.ts fulfillment-page-flow.spec.ts hosting-owner-car-page-flow.spec.ts fulfillment.api.spec.ts fulfillment-task-focus.spec.ts
npm --prefix backend test -- fulfillment.contract.test.ts hosting.contract.test.ts hosting-owner-car-guards.contract.test.ts
npm --prefix admin-console run test:e2e -- payment-review-handoff.spec.ts hosting-owner-car-review.spec.ts
```

当前结论：

- 支付审核 -> 订单详情待确认 -> 订单确认 -> 自动生成或衔接取车交付记录：已通过 E2E
- 自有车托管审核 -> 托管中心内指派核验人 -> 移动端可见：已通过 E2E
- 后端列表接口与前端页面状态已在 Docker 重建后对齐，托管列表会正确回写核验执行人信息

### 4.8 2026-05-20 小程序运行时错误处理补强

本轮针对微信开发者工具日志中的小程序端运行时错误完成以下收口：

- `GET /api/v1/content/pages/hosting` 不应因为默认装修数据处于缺失或未发布状态导致页面崩溃；小程序 `getHostingDecoration()` 对 404 返回空装修并继续使用本地托管公告/空状态兜底。
- 当前本地 Docker 后端已按最新代码重建，`/api/v1/content/pages/hosting` 返回 200；默认托管装修 block 由后端统一初始化。
- 页面装修、社区、众筹、营地、旅游、门店和托管车辆等用户可见图片若来自 `example.com` 占位域名，小程序 API/数据归一化边界统一替换为本地静态图，避免渲染层 404 图片噪声。
- 社区、众筹、营地、旅游、门店等列表/详情数据在进入页面渲染前统一把 `null` 或非数组列表归一化为空数组，避免 `object null is not iterable` 从 `v-for`、列表追加或展开语法处冒出。
- 优惠券用户侧列表遵守后端分页上限，`/api/v1/coupons/my` 的 `pageSize` 最大为 50；小程序“我的优惠券”不再发送 `pageSize=100`，旧客户端超限请求由后端返回 400 而不是 500。
- `closeSocket:fail ... code must be 1000 or between 3000 and 4999` 属于开发模式日志通道 WebSocket 连接失败噪声；业务处理优先关注真实 `/api/v1/*` 接口错误、空值归一化和本地后端状态。
- HBuilderX 重新生成 `miniprogram/unpackage/dist/dev/mp-weixin` 后，需执行 `npm --prefix miniprogram run patch:mp-weixin`。该脚本会禁用 8090 开发日志 socket、修正旧产物里的 `1006` close code，并把旧 `api/content.js` 中的 `example.com` 装修图片透传恢复为本地静态图兜底；当前自动化覆盖在 `miniprogram/tests/unit/patch-mp-weixin-runtime.test.mjs`。

### 4.9 2026-05-25 PC 履约结构化执行验证

本轮围绕调研报告修正后的“PC 管理端也必须完整执行履约与托管核验”完成第一批代码和验证：

- PC 管理端现场执行记录补齐取车/还车结构化完成表单，并通过 `PUT /api/admin/v1/fulfillment/tasks/:id/status` 提交。
- 后端履约合同覆盖 PC 取车结构化 `completionResult` 的 `metrics`、`checklist`、`attachments` 和 `issueReports` 回显，订单状态仍由后端统一联动。
- 后端新增履约服务 helper，admin/ops 两端状态推进共享同一状态流转校验和审计日志构造；合同断言覆盖移动端 `mobile_admin` 与 PC 端 `admin_console` 的审计来源、前后状态、完成摘要和附件计数。
- PC 管理端真实 API smoke 已覆盖自有车托管从申请审核、核验任务生成到 PC 直接完成核验，验证 `assetIntake` 入库、托管绑定、申请状态回写为 `verified/onboarded`，并复用 `scripts/hosting-owner-car-test-cleanup.mjs` 清理验证资产。
- PC 管理端 Playwright E2E 已从真实页面完成“通过并生成核验任务 -> 指派核验人 -> PC 录入核验 -> verified/onboarded 回写”链路，并断言移动端账号不能绕过 `/api/admin/v1/*` 权限边界。
- 2026-05-26 起，`backend/src/services/fulfillment-service.ts` 继续承接 `completionResult` 写入、托管 `assetIntake` 入库、订单状态联动和还车车辆锁释放；`backend/src/routes/fulfillment.ts` 保留鉴权、请求解析、事务入口和响应转换。
- 当前已通过验证：
  - `npm --prefix admin-console test -- fulfillment-page-flow.spec.ts fulfillment-task-page-flow.spec.ts fulfillment.api.spec.ts`
  - `npm --prefix admin-console run typecheck`
  - `npm run docker:up`
  - `npm --prefix admin-console run test:smoke`
  - `npm --prefix backend run prisma:generate`
  - `npm --prefix backend run prisma:deploy`
  - `npm --prefix backend run typecheck`
  - `npm --prefix backend test -- fulfillment-service.test.ts`
  - `npm --prefix backend test -- fulfillment.contract.test.ts hosting.contract.test.ts`
  - `npm --prefix admin-console run typecheck`
  - `npm --prefix admin-console test -- hosting-owner-car-page-flow.spec.ts hosting.api.spec.ts fulfillment.api.spec.ts`
  - `npm --prefix admin-console run test:e2e -- tests/e2e/hosting-owner-car-review.spec.ts --grep "approval creates"`
  - `npm --prefix backend test -- hosting-owner-car-guards.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.10 2026-05-26 移动端验车证据链第一版

本轮继续围绕移动管理端现场执行职责收口，先补齐可自动验证的证据结构和后端合同边界：

- 移动端取车、还车和托管核验任务在完成时统一构造 `mobile_onsite_inspection` 类型 `completionResult`，将照片、签名、定位、扫码、离线草稿和现场异常上报归入同一 payload。
- `mobile-admin/utils/task-action-logic.mjs` 负责从页面输入归一化 `attachments`、`metrics.signature`、`metrics.location`、`metrics.scan`、`metrics.offlineDraft` 和 `issueReports`，并对照片 URL 做去重。
- `mobile-admin/utils/api-logic.mjs` 在提交 `/api/ops/v1/tasks/:id/status` 前保留并清洗 `metrics` 与 `issueReports`，避免端侧证据在 API 边界被丢弃。
- `mobile-admin/pages/tasks/index.vue` 已补现场完成表单字段，可录入签收人、签名图、定位、扫码来源、离线草稿和异常照片 URL；后续真机阶段再接入原生拍照水印、扫码、定位和离线队列能力。
- 后端合同测试已固定移动端账号通过 `/api/ops/v1/tasks/:id/status` 完成取车时，`metrics`、`attachments`、`issueReports` 会写入 `FulfillmentTaskCompletionResult`，并在 `FulfillmentTaskLog` 中记录 `operatorSource=mobile_admin`、完成摘要和附件计数。
- 当前已通过验证：
  - `node --test mobile-admin\tests\unit\task-action-logic.test.mjs mobile-admin\tests\unit\api-logic.test.mjs`
  - `npm --prefix mobile-admin run test:unit`
  - `npm --prefix mobile-admin run lint`
  - `npm --prefix mobile-admin run typecheck`
  - `npm --prefix backend test -- fulfillment.contract.test.ts -t "persists mobile onsite inspection evidence"`
  - `npm --prefix backend test -- fulfillment.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.11 2026-05-26 移动端真机工具链代码侧准备

本轮在 4.10 的结构化验车结果基础上，补齐移动端调用真机能力前必须具备的真实后端和端侧工具边界：

- 后端新增 `POST /api/ops/v1/tasks/:id/evidence/upload`，现场执行员只能为自己可访问且仍处于开放状态的履约任务上传证据文件；文件通过既有 `persistMultipartUpload` 落入 `FileAsset`，kind 为 `fulfillment-evidence`，返回后端 URL。
- 移动端新增 `mobile-admin/utils/onsite-tooling.mjs`，封装 `uni.chooseImage`、`uni.uploadFile`、`uni.scanCode`、`uni.getLocation` 和本地离线草稿存取，确保照片先上传成后端 URL，再写入 `completionResult.attachments`。
- 移动端任务页已接入“拍照上传、扫码填入、读取定位、保存草稿、读取草稿”动作，仍复用 `/api/ops/v1/tasks/:id/status` 完成任务。
- 照片水印当前先以 `metrics.photoWatermark.text` 保存水印文案元数据，便于审计追溯；把水印真正写入图片像素需要在 HBuilderX/真机环境下继续实现和验证。
- 当前已通过验证：
  - `node --test mobile-admin\tests\unit\onsite-tooling.test.mjs mobile-admin\tests\unit\task-action-logic.test.mjs mobile-admin\tests\unit\api-logic.test.mjs`
  - `npm --prefix backend test -- fulfillment.contract.test.ts -t "lets assigned mobile admin upload onsite evidence"`
  - `npm --prefix mobile-admin run test:unit`
  - `npm --prefix mobile-admin run lint`
  - `npm --prefix mobile-admin run typecheck`
  - `npm --prefix backend test -- fulfillment.contract.test.ts`
  - `git diff --check`
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`

### 4.12 2026-05-26 支付真实联调 readiness 体检

本轮将“真实支付联调计划落地”先收口为仓库内可自动验证的 readiness 体检入口，避免把缺商户参数的开发环境误判为已完成真实渠道联调：

- 新增 `scripts/payment-integration-readiness.lib.mjs` 和 `scripts/payment-integration-readiness.mjs`，并在根 `package.json` 暴露 `npm run payment:readiness`。
- readiness 覆盖线下转账与财务审核、微信支付商户参数、支付宝应用签名、回调签名与重放、退款审核与资金流水、押金/预授权、支付/退款/钱包对账。
- 工具将结果分为 `ready`、`manual`、`blocked`：代码与合同已覆盖的退款/对账可以 ready，押金/预授权因需要真实第三方环境标为 manual，缺微信/支付宝商户参数或 HTTPS notifyUrl 时标为 blocked。
- 当前开发环境执行 `npm run payment:readiness` 会因真实商户参数缺失返回 blocked，这是预期体检结果；预发/生产联调时应传入真实系统配置和环境变量后再以该脚本作为入口复核。
- 当前已通过验证：
  - `node --test scripts\payment-integration-readiness.test.mjs`

### 4.13 2026-05-26 车辆库存日历与利用率第一版/调拨在途增强

本轮继续推进第二阶段“车辆库存日历上线”，先完成 PC 管理端可用、后端合同可验证的库存日历闭环：

- 新增 PC 管理端接口 `GET /api/admin/v1/vehicles/inventory-calendar`，仍属于 `/api/admin/v1/*` 边界，并复用 PC 管理端数据权限。
- 查询参数为 `startDate`、`endDate`、`cityId?`、`storeId?`；日期范围按自然日返回，单次最多 62 天。
- 后端逐车逐日计算库存状态：真实订单占用优先，其次按 `VehicleTransferRecord.scheduledAt`/`transferredAt` 计入 `in_transit` 调拨在途，再按车辆锁定记录计入维修整备或运营锁定，最后回落到车辆当前运营状态。
- 响应包含 `summary`、`days` 和 `vehicles`：可统计车辆数、车日数、可租车日、订单占用、调拨在途、维修整备、运营锁定、不可用、使用中和利用率；车日明细返回 `transferIds`、`transferRouteLabels` 和调拨原因，便于 PC 端定位跨店调拨。
- PC 管理端车辆中心新增“车辆库存日历”区域，展示门店/日期筛选、汇总指标和逐车日历格；当前摘要已显示“调拨在途”，前端 API 与页面逻辑已补归一化测试。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-vehicle-inventory-calendar.contract.test.ts`
  - `npm --prefix admin-console test -- admin-vehicles.api.spec.ts admin-vehicles-page-flow.spec.ts`
  - `npm --prefix backend run typecheck`
  - `npm --prefix admin-console run typecheck`

### 4.14 2026-05-26 财务经营报表第一版

本轮继续推进第二阶段“生产财务与风险闭环”，先完成 PC 财务中心可用、后端合同可验证的经营报表闭环：

- 新增 PC 管理端接口 `GET /api/admin/v1/finance/operating-report`，仍属于 `/api/admin/v1/*` 边界。
- 查询参数为 `from`、`to`、`cityId?`、`storeId?`；账期按支付成功时间和退款审核时间归集。
- 后端基于真实 `Payment`、`PaymentRefund`、`Order`、`Store` 与 `HostingVehicleBinding.revenueSharePercent` 聚合，不新增假账期或模拟分账数据。
- 响应包含 `summary`、`stores` 和 `ownerIncomeRecords`：可统计门店数、订单数、支付收入、退款金额、净收入、车主收益估算、平台毛利和毛利率。
- 车主收益第一版按托管车辆绑定的分成比例，对账期内支付收入扣除同账期退款后的净额估算；正式分账付款、渠道账期和税务口径仍留给后续增强。
- PC 财务中心新增“经营报表”页签，展示账期筛选、汇总指标、门店账期表和车主收益明细；前端 API 与页面逻辑已补归一化测试。
- 当前已通过验证：
  - `npm --prefix backend test -- admin-finance.contract.test.ts -t "store accounting"`
  - `npm --prefix admin-console test -- admin-finance.api.spec.ts admin-finance-page-flow.spec.ts`

## 5. 当前已知边界

以下事项不是仓库代码基线失败，但仍需要单独认识：

1. 真机、小程序 IDE、HBuilderX 行为仍需人工复核
2. 真实支付、短信、微信订阅消息、客服、电子合同、地图等第三方渠道仍需按环境继续联调；支付侧已具备 readiness 体检脚本，但不替代真实商户渠道验证
3. 生产数据、费率、审批策略、渠道配置属于环境与运营层问题，不由当前仓库基线自动完成

## 6. 当前建议

如果继续推进，优先顺序建议为：

1. 移动端真机工具链复核：拍照权限、图片像素水印、扫码、定位和离线队列在 HBuilderX/真机环境下冒烟
2. 第三方渠道真实联调：优先用 `npm run payment:readiness` 补齐支付商户参数、HTTPS 回调和对账样例，再推进短信、电子合同、地图
3. 运营规则与报表数据治理：库存日历和经营报表第一版已上线，后续继续接入渠道账期、正式分账付款、税务口径和更细粒度利用率分析
4. 履约服务继续按复杂度拆分更细领域服务
