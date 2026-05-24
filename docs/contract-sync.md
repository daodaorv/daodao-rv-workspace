# 跨端契约现状

更新日期：2026-05-20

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
- PC 管理端负责审核、配置、调度、财务和运营
- 移动管理端负责现场执行
- 后端负责统一状态机、接口、上传、seed 和合同测试

### 2.2 接口边界

- `/api/v1/*`：用户侧和小程序端
- `/api/admin/v1/*`：PC 管理端
- `/api/ops/v1/*`：移动管理端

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
- 自有车托管审核通过后，PC 管理端留在托管中心页面内完成“生成核验任务 -> 指派现场核验人”，不跳普通租赁现场执行记录页
- 托管中心列表已回写核验任务执行人字段 `fulfillmentAssigneeId`、`fulfillmentAssigneeName`、`fulfillmentAssigneePhone`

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

## 5. 当前已知边界

以下事项不是仓库代码基线失败，但仍需要单独认识：

1. 真机、小程序 IDE、HBuilderX 行为仍需人工复核
2. 真实支付、短信、微信订阅消息、客服、电子合同、地图等第三方渠道仍需按环境继续联调
3. 生产数据、费率、审批策略、渠道配置属于环境与运营层问题，不由当前仓库基线自动完成

## 6. 当前建议

如果继续推进，优先顺序建议为：

1. 真机与工具链复核
2. 第三方渠道真实联调
3. 运营规则与报表数据治理
