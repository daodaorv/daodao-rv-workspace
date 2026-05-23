# GitNexus 代码图谱使用指南

更新时间：2026-05-22

## 1. 当前部署结论

本机 GitNexus 源码部署目录：

```powershell
E:\github-xm\gitnexus
```

本机 CLI 入口：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js
```

当前 `E:\daodaorv` 已完成索引，注册名为 `daodaorv`：

- 文件、节点、关系、集群、执行流、Embeddings、索引提交和索引时间以 `status` / `list` 实时输出为准。
- 最近一次人工核对：2026-05-22，`status` 已验证为 up-to-date。

本次没有让 GitNexus 改写 `AGENTS.md` / `CLAUDE.md`，以保留当前仓库已有协作规则。GitNexus 标准技能与项目技能已写入：

```powershell
E:\daodaorv\.claude\skills\gitnexus
E:\daodaorv\.claude\skills\generated
```

`.gitnexus/` 是本地索引数据库目录，已由 `.gitnexus/.gitignore` 设为不跟踪。

## 2. 本轮图谱核对结论

2026-05-22 已先发现旧索引落后于当前代码，`status` 显示 stale。已按本指南的稳定命令重建图谱，重建后 `status` 显示 up-to-date。后续提交后应再次运行 `analyze` 和 `status`，不要沿用本段的历史提交号判断新鲜度。

本轮按“GitNexus 查询 -> `context` / `impact` -> `rg` 与真实文件复核”的方式核对了关键跨端链路：

| 链路 | GitNexus 结果 | 真实代码核对 |
| --- | --- | --- |
| PC 订单确认 -> 取车现场记录 | `reviewAdminOrderDecision` 上游为 `OrderDetailPage.vue:handleOrderDecision`；后端 `registerAdminOrderRoutes` 下游调用 `createOrReusePickupTaskForOrder` / `cancelOpenPickupTasksForOrder` | 与 `admin-console/src/api/order.ts`、`admin-console/src/modules/orders/pages/OrderDetailPage.vue`、`backend/src/routes/admin-orders.ts`、`backend/src/services/order-fulfillment-service.ts` 和相关合同/E2E 测试一致 |
| 页面装修 -> 小程序公开读取 | `getContentPage` 上游覆盖 `getBanners`、`getNotices`、会员、社区、托管、推广中心页面与 `miniprogram/tests/unit/content.test.ts` | 与 `miniprogram/api/content.ts`、相关小程序页面、`backend/src/routes/v1/content.ts`、`backend/src/routes/admin-content.ts`、`admin-console/src/modules/content/page-decoration-page-logic.ts` 一致 |
| 自有车托管 -> 核验任务 | `reviewHostingOwnerCarApplication` 指向 `createOwnerCarVerificationTask` 和 `hosting_verify` 任务；PC 页面调用 `reviewHostingOwnerCarApplication` | 与 `backend/src/routes/hosting-owner-car-applications.ts`、`backend/src/services/hosting-service.ts`、`backend/src/routes/fulfillment.ts`、`admin-console/src/modules/hosting/pages/HostingOwnerCarReviewPage.vue`、`mobile-admin/utils/hosting-logic.mjs` 一致 |
| 营地、旅游、众筹、认证请求边界 | `query` 能定位到对应后端路由、服务、管理端 API、真实 API smoke 与合同测试 | 关键词查询偶尔会混入相邻领域，因此只能作为入口；结论必须继续用 UID、真实代码和测试确认 |

当前未发现上述关键链路的图谱关系与真实代码相反或断裂。已修正的实际问题是：原指南记录的索引提交、索引时间和统计数据已过期，可能误导后续修改范围判断。

## 3. 常用命令

检查索引是否新鲜：

```powershell
cd E:\daodaorv
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js status
```

列出已索引仓库：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js list
```

搜索业务或代码概念：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js query "订单确认 现场执行记录 fulfillment order decision" --repo daodaorv
```

查看某个符号的上下游：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js context "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision" --repo daodaorv
```

修改前做影响面分析：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js impact "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision" --direction upstream --repo daodaorv
```

需要把测试文件也纳入影响面时：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js impact "Function:miniprogram/api/content.ts:getContentPage" --direction upstream --include-tests --depth 4 --repo daodaorv
```

提交或交付前检查当前改动影响：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js detect-changes --repo daodaorv
```

重建当前项目图谱：

```powershell
cd E:\daodaorv
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js analyze --force --skills --skip-agents-md --workers 0 --worker-timeout 180 --name daodaorv E:\daodaorv
```

说明：本机 Windows + Node 24 下 worker 池曾出现解析批次空闲超时，当前推荐用 `--workers 0` 顺序解析；会慢一些，但更稳定。

## 4. Web 可视化入口

启动本地 HTTP bridge：

```powershell
node E:\github-xm\gitnexus\gitnexus\dist\cli\index.js serve --host 127.0.0.1 --port 4747
```

浏览器打开：

```text
http://127.0.0.1:4747
```

常用 API 快速验证：

```powershell
Invoke-RestMethod http://127.0.0.1:4747/api/health
Invoke-RestMethod http://127.0.0.1:4747/api/repos
```

## 5. 开发中的正确使用方式

GitNexus 是“修改范围和相关性确认工具”，不是权威事实源。权威事实仍按 `AGENTS.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`、真实代码和测试结果判断。

开始改动前：

1. 先跑 `status`，若显示 stale，先 `analyze --force --skills --skip-agents-md --workers 0` 重建图谱。
2. 先读当前仓库真实入口：`AGENTS.md`、`README.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`。
3. 用 `query` 找相关流程和跨端入口，不要只按文件名猜。
4. 对准备修改的函数、类或方法跑 `context` 与 `impact --direction upstream --include-tests`。
5. 如果 `context` 或 `impact` 返回同名候选，改用完整 UID 消歧。
6. 用 `rg` 或直接读文件复核 GitNexus 的结果，明确“要改哪些文件、不改哪些文件、需要跑哪些验证”后再开始修改。

修改过程中：

1. 先修共享边界和真实合同，再修页面表现。
2. 对支付、订单、履约、托管、营地、旅游、众筹等跨端链路，至少查一次后端路由、管理端 API、小程序 API 和对应测试。
3. 发现 GitNexus 关系与真实代码不一致时，以真实代码和测试为准；先修实现或文档，再重建图谱。
4. 不要因为 GitNexus 给出低风险就跳过项目测试；GitNexus 只说明图谱影响面，不替代类型检查、合同测试和真实联调。

交付前：

1. 跑 `detect-changes --repo daodaorv`，确认受影响符号和执行流符合预期。
2. 跑受影响端的 targeted tests；重要链路继续跑 `npm run lint`、`npm run typecheck`、`npm test`。
3. 如果改动过任何业务代码、API、路由、共享类型、测试或长期文档，交付前重新 `analyze`，避免 `.gitnexus` 继续指导旧关系。
4. 重建后再跑一次 `status` 和必要的 `query` / `impact` 抽查，确认图谱已经反映本次改动。

## 6. 高频跨端修改路径索引

以下路径用于减少绕路和重复搜索。实际动手前仍需用 GitNexus 和真实代码二次确认。

| 业务改动 | 先查入口 | 代码路径 | 验证路径 |
| --- | --- | --- | --- |
| 订单确认、支付审核、现场记录 | `query "订单确认 现场执行记录 fulfillment order decision"`；`context "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision"` | `admin-console/src/api/order.ts`、`admin-console/src/modules/orders/*`、`backend/src/routes/admin-orders.ts`、`backend/src/routes/payment-review.ts`、`backend/src/services/order-fulfillment-service.ts`、`backend/src/routes/fulfillment.ts` | `backend/tests/payments.contract.test.ts`、`backend/tests/orders.contract.test.ts`、`backend/tests/fulfillment.contract.test.ts`、`admin-console/tests/order-*.spec.ts`、`admin-console/tests/e2e/payment-review-*.spec.ts` |
| 页面装修和小程序内容位 | `query "页面装修 content pages page decoration"`；`impact "Function:miniprogram/api/content.ts:getContentPage" --include-tests --depth 4` | `backend/src/routes/v1/content.ts`、`backend/src/routes/admin-content.ts`、`admin-console/src/api/content.ts`、`admin-console/src/modules/content/page-decoration-page-logic.ts`、`admin-console/src/modules/content/pages/HomeContentPage.vue`、`miniprogram/api/content.ts`、相关小程序页面 | `backend/tests/admin-content-operations.contract.test.ts`、`admin-console/tests/content.api.spec.ts`、`admin-console/tests/home-content-page-flow.spec.ts`、`admin-console/tests/page-decoration-page-logic.spec.ts`、`miniprogram/tests/unit/content.test.ts` |
| 自有车托管和现场核验 | `query "托管 自有车 hosting owner car verify task"`；`context "Function:backend/src/routes/hosting-owner-car-applications.ts:registerAdminHostingOwnerCarApplicationRoutes"` | `miniprogram/api/hosting.ts`、`miniprogram/pages/hosting-sub/old-car/index.vue`、`backend/src/routes/v1/hosting.ts`、`backend/src/routes/hosting-owner-car-applications.ts`、`backend/src/services/hosting-service.ts`、`backend/src/routes/fulfillment.ts`、`admin-console/src/api/hosting.ts`、`admin-console/src/modules/hosting/*`、`mobile-admin/pages/hosting/index.vue`、`mobile-admin/utils/hosting-logic.mjs` | `backend/tests/hosting*.test.ts`、`backend/tests/fulfillment.contract.test.ts`、`miniprogram/tests/unit/hosting.test.ts`、`miniprogram/tests/contract/p2-hosting-contract.test.mjs`、`admin-console/tests/hosting*.spec.ts`、`admin-console/tests/e2e/hosting-owner-car-review.spec.ts`、`mobile-admin/tests/unit/hosting*.test.mjs` |
| 营地预订与后台工作台 | `query "营地 campsite booking payment admin miniprogram"` | `miniprogram/api/campsite.ts`、`miniprogram/pages/business/campsite/*`、`backend/src/routes/v1/campsites.ts`、`backend/src/routes/campsites.ts`、`backend/src/services/campsite-service.ts`、`admin-console/src/api/campsite.ts`、`admin-console/src/modules/campsite/*` | `backend/tests/campsite.contract.test.ts`、`backend/tests/admin-campsites.contract.test.ts`、`miniprogram/tests/contract/p2-campsite-contract.test.mjs`、`miniprogram/tests/unit/campsite.test.ts`、`admin-console/tests/campsite*.spec.ts`、`admin-console/tests/e2e/campsite-bookings.spec.ts` |
| 旅游报名与后台工作台 | `query "旅游 tour booking payment admin miniprogram"` | `miniprogram/api/tour.ts`、`miniprogram/pages/business/tour/*`、`backend/src/routes/v1/tours.ts`、`backend/src/routes/tours.ts`、`backend/src/services/tour-service.ts`、`admin-console/src/api/tour.ts`、`admin-console/src/modules/tour/*` | `backend/tests/tour.contract.test.ts`、`backend/tests/admin-tours.contract.test.ts`、`miniprogram/tests/contract/p2-tourism-contract.test.mjs`、`miniprogram/tests/unit/tour.test.ts`、`admin-console/tests/tour*.spec.ts`、`admin-console/tests/e2e/tour-bookings.spec.ts` |
| 众筹份额、收益提现、自用预约 | `query "crowdfunding shares withdraw self-use"`，必要时改用具体接口名而不是中文泛词 | `miniprogram/api/crowdfunding.ts`、`miniprogram/pages/hosting-sub/crowdfunding/*`、`backend/src/routes/v1/crowdfunding.ts`、`backend/src/services/crowdfunding-service.ts`、`backend/src/routes/crowdfunding-projects.ts`、`admin-console/src/api/crowdfunding.ts`、`admin-console/src/modules/crowdfunding/*` | `backend/tests/crowdfunding.contract.test.ts`、`backend/tests/admin-crowdfunding-operations.contract.test.ts`、`miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs`、`miniprogram/tests/unit/crowdfunding.test.ts`、`admin-console/tests/crowdfunding*.spec.ts`、`admin-console/tests/e2e/crowdfunding-project-review.spec.ts` |
| 认证、请求边界、401 会话清理 | `query "认证 request auth token 401 AUTH_EXPIRED_EVENT"`；具体端再查 `request` / `auth-session` / `http` | `miniprogram/utils/request.ts`、`miniprogram/utils/auth-session.ts`、`miniprogram/api/auth.ts`、`miniprogram/App.vue`、`backend/src/routes/v1/auth.ts`、`backend/src/modules/auth/*`、`admin-console/src/api/http.ts`、`admin-console/src/stores/auth.ts`、`mobile-admin/utils/request.js`、`mobile-admin/utils/request-core.mjs` | `backend/tests/auth*.test.ts`、`admin-console/tests/http.spec.ts`、`admin-console/tests/auth*.spec.ts`、`mobile-admin/tests/unit/request-core.test.mjs`、`miniprogram/tests/unit/request-data.test.ts`、相关真实 API smoke |

## 7. 本机部署注意事项

- 本次 GitNexus 源码部署对 `tree-sitter-kotlin` 做了一个小兼容补丁：Kotlin native binding 在 Node 24 / Windows 下不可用时，不再阻断非 Kotlin 项目的语言注册表加载。
- LadybugDB FTS 扩展首次安装时自动下载超时，已手动下载到：

```powershell
C:\Users\Administrator\.lbdb\extension\0.16.0\win_amd64\fts\libfts.lbug_extension
```

- 当前 Windows 上 VECTOR index 不可用，GitNexus 会以 exact-scan 语义降级；本次未生成 embeddings。
- 如后续升级 GitNexus 或 Node，优先重新运行 `doctor`、`build`、`status`、`query` 验证，再重建 daodaorv 图谱。
