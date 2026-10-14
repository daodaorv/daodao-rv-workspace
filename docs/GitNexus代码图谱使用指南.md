# GitNexus 代码图谱使用指南

更新时间：2026-05-26

本指南记录当前工作站上 GitNexus 的配置约定，以及当前仓库应如何稳定调用它。GitNexus 只用于辅助确认修改范围、调用关系和影响面；权威事实仍以项目文档、真实代码和测试为准。

## 1. 当前部署结论

GitNexus 源码部署目录由环境变量提供：

```powershell
$env:GITNEXUS_HOME
```

CLI 入口可由环境变量组合得到：

```powershell
node (Join-Path $env:GITNEXUS_HOME 'gitnexus\dist\cli\index.js')
```

当前项目已提供包装脚本，日常优先使用：

```powershell
$repoRoot = git rev-parse --show-toplevel
Set-Location -LiteralPath $repoRoot
npm run gitnexus:status
npm run gitnexus:analyze
npm run gitnexus:changes
npm run gitnexus -- query "订单确认 现场执行记录 fulfillment order decision" --limit 5
```

包装脚本会默认使用：

- GitNexus CLI：由 `GITNEXUS_HOME` 解析为 `gitnexus\dist\cli\index.js`
- 仓库名：`daodaorv`
- 重建命令参数：`analyze --index-only --workers 0 --worker-timeout 180 --name <当前仓库名> <当前仓库根目录>`
- `detect-changes` 默认范围：`--scope all`

如本机路径不同，可通过环境变量覆盖：

```powershell
$repoRoot = git rev-parse --show-toplevel
$env:GITNEXUS_HOME = '<本机 GitNexus 源码目录>'
$env:GITNEXUS_CLI = Join-Path $env:GITNEXUS_HOME 'gitnexus\dist\cli\index.js'
$env:GITNEXUS_REPO = Split-Path -Leaf $repoRoot
```

## 2. 2026-05-27 实测状态

当前配置的 GitNexus 源码目录本地情况：

- GitNexus CLI 版本：`1.6.5`
- Node：`v24.14.0`
- Graph store：可用
- Full-text search：可用
- VECTOR index：Windows 当前不可用，语义能力降级；本项目当前 embeddings 为 `0`
- HTTP bridge：默认未运行，`127.0.0.1:4747` 当前没有监听
- MCP：本仓库未提交共享 MCP 配置；需要时应在个人本地配置中指向本地 CLI，不使用 `npx`

当前仓库已注册为对应的仓库名。2026-05-27 复核时，包装脚本可正常读取状态并完成增量重建；提交号、文件数和图谱统计会随提交变化，后续以实时命令输出为准：

- `npm run gitnexus:status`
- `npm run gitnexus:analyze`
- `npm run gitnexus:changes`

本轮实测 `npm run gitnexus:analyze` 可在 Windows/Node 24 下完成增量重建；如果改动较多，运行时间可能达到数分钟。

GitNexus 源码树当前存在未提交的本地改动，集中在 Kotlin 语言解析兼容：

- `gitnexus/src/core/ingestion/languages/kotlin/query.ts`
- `gitnexus/test/unit/language-skip.test.ts`

该改动已体现在 `dist` CLI 中：当 Node 24 / Windows 下 `tree-sitter-kotlin` native binding 不可用时，Kotlin 解析会被跳过，但不会阻断非 Kotlin 项目的图谱构建。本项目不是 Kotlin 项目，因此当前可正常使用。

## 3. 不使用 npx

本机曾出现 `npx gitnexus` / `npx gitnexus analyze` 失败，报错为：

```text
Cannot destructure property 'package' of 'node.target' as it is null.
```

因此当前项目不要使用：

```powershell
npx gitnexus ...
```

统一使用仓库脚本或本地 CLI 绝对路径。

## 4. 常用命令

检查索引是否新鲜：

```powershell
$repoRoot = git rev-parse --show-toplevel
Set-Location -LiteralPath $repoRoot
npm run gitnexus:status
```

重建当前项目图谱：

```powershell
npm run gitnexus:analyze
```

搜索业务或代码概念：

```powershell
npm run gitnexus -- query "车辆库存日历 inventory calendar admin vehicles" --limit 5
```

查看符号上下文：

```powershell
npm run gitnexus -- context fetchAdminVehicleInventoryCalendar
```

符号重名时使用完整 UID：

```powershell
npm run gitnexus -- context --uid "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision"
```

修改前做影响面分析：

```powershell
npm run gitnexus -- impact reviewAdminOrderDecision --direction upstream --include-tests --depth 4
```

提交或交付前检查当前改动影响：

```powershell
npm run gitnexus:changes
```

必要时直接查图：

```powershell
npm run gitnexus -- cypher "MATCH (n) WHERE n.name = 'fetchAdminVehicleInventoryCalendar' RETURN n.id,n.filePath LIMIT 5"
```

## 5. Web 和 MCP

启动本地 HTTP bridge：

```powershell
npm run gitnexus -- serve --host 127.0.0.1 --port 4747
```

验证：

```powershell
Invoke-RestMethod http://127.0.0.1:4747/api/health
Invoke-RestMethod http://127.0.0.1:4747/api/repos
```

如需要在 Codex 或其它 MCP 客户端中本地接入，使用个人本地配置，不提交到仓库：

```toml
[mcp_servers.gitnexus]
command = "node"
# 将 <GITNEXUS_CLI> 替换为本机环境变量 GITNEXUS_CLI 的实际值，不提交个人绝对路径
args = ["<GITNEXUS_CLI>", "mcp"]
```

不要配置成 `npx -y gitnexus@latest mcp`。

## 6. 开发中的正确使用方式

开始改动前：

1. 先跑 `npm run gitnexus:status`，若显示 stale，先跑 `npm run gitnexus:analyze`。
2. 先读当前仓库真实入口：`AGENTS.md`、`README.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`。
3. 用 `query` 找相关流程和跨端入口，不只按文件名猜。
4. 对准备修改的函数、类或方法跑 `context` 与 `impact --direction upstream --include-tests`。
5. 如果结果出现同名候选，改用完整 UID 消歧。
6. 用 `rg` 和直接读文件复核 GitNexus 的结果，再决定改哪些文件、不改哪些文件、跑哪些验证。

修改过程中：

1. 先修共享边界和真实合同，再修页面表现。
2. 对支付、订单、履约、托管、营地、旅游、众筹等跨端链路，至少查一次后端路由、管理端 API、小程序 API 和对应测试。
3. 发现 GitNexus 关系与真实代码不一致时，以真实代码和测试为准。
4. 不因为 GitNexus 给出低风险就跳过项目测试；它不替代类型检查、合同测试和真实联调。

交付前：

1. 跑 `npm run gitnexus:changes`，确认受影响符号和执行流符合预期。
2. 跑受影响端的 targeted tests；重要链路继续跑 `npm run lint`、`npm run typecheck`、`npm test`。
3. 如果改动过业务代码、API、路由、共享类型、测试或长期文档，交付前重新 `npm run gitnexus:analyze`。
4. 重建后再跑一次 `npm run gitnexus:status` 和必要的 `query` / `impact` 抽查。

## 7. 已知边界

- GitNexus 不是权威事实源。权威事实按 `AGENTS.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`、真实代码和测试结果判断。
- Vue SFC `script setup` 的调用边可能漏报。实测 `fetchAdminVehicleInventoryCalendar` 能被定位到 API 文件，但 `impact` 未完整列出 `AdminVehiclesPage.vue` 和相关测试调用，因此必须再用 `rg` 复核。
- 关键词查询可能混入 `miniprogram/uni_modules/uview-plus` 等第三方或相邻业务结果。优先用具体接口、函数、字段、路由和完整 UID 缩小范围。
- 当前没有 embeddings，Windows 上 VECTOR index 不可用；不要把语义搜索结果当作完整召回。
- 只有一个注册仓库时也建议保留 `--repo daodaorv`，避免后续注册更多仓库后命中不确定。包装脚本已自动补上。
- `.gitnexus/lbug` 同一时间只应由一个 GitNexus 进程写入。遇到锁或 busy 错误时，先停止 `serve` / MCP，再重新 `analyze`。

## 8. 高频跨端修改路径索引

以下路径用于减少绕路和重复搜索。实际动手前仍需用 GitNexus 和真实代码二次确认。

| 业务改动 | 先查入口 | 代码路径 | 验证路径 |
| --- | --- | --- | --- |
| 订单确认、支付审核、现场记录 | `query "订单确认 现场执行记录 fulfillment order decision"`；`context "Function:admin-console/src/api/order.ts:reviewAdminOrderDecision"` | `admin-console/src/api/order.ts`、`admin-console/src/modules/orders/*`、`backend/src/routes/admin-orders.ts`、`backend/src/routes/payment-review.ts`、`backend/src/services/order-fulfillment-service.ts`、`backend/src/routes/fulfillment.ts` | `backend/tests/payments.contract.test.ts`、`backend/tests/orders.contract.test.ts`、`backend/tests/fulfillment.contract.test.ts`、`admin-console/tests/order-*.spec.ts`、`admin-console/tests/e2e/payment-review-*.spec.ts` |
| 页面装修和小程序内容位 | `query "页面装修 content pages page decoration"`；`impact "Function:miniprogram/api/content.ts:getContentPage" --include-tests --depth 4` | `backend/src/routes/v1/content.ts`、`backend/src/routes/admin-content.ts`、`admin-console/src/api/content.ts`、`admin-console/src/modules/content/page-decoration-page-logic.ts`、`admin-console/src/modules/content/pages/HomeContentPage.vue`、`miniprogram/api/content.ts`、相关小程序页面 | `backend/tests/admin-content-operations.contract.test.ts`、`admin-console/tests/content.api.spec.ts`、`admin-console/tests/home-content-page-flow.spec.ts`、`admin-console/tests/page-decoration-page-logic.spec.ts`、`miniprogram/tests/unit/content.test.ts` |
| 自有车托管和现场核验 | `query "托管 自有车 hosting owner car verify task"`；`context "Function:backend/src/routes/hosting-owner-car-applications.ts:registerAdminHostingOwnerCarApplicationRoutes"` | `miniprogram/api/hosting.ts`、`miniprogram/pages/hosting-sub/old-car/index.vue`、`backend/src/routes/v1/hosting.ts`、`backend/src/routes/hosting-owner-car-applications.ts`、`backend/src/services/hosting-service.ts`、`backend/src/routes/fulfillment.ts`、`admin-console/src/api/hosting.ts`、`admin-console/src/modules/hosting/*`、`mobile-admin/pages/hosting/index.vue`、`mobile-admin/utils/hosting-logic.mjs` | `backend/tests/hosting*.test.ts`、`backend/tests/fulfillment.contract.test.ts`、`miniprogram/tests/unit/hosting.test.ts`、`miniprogram/tests/contract/p2-hosting-contract.test.mjs`、`admin-console/tests/hosting*.spec.ts`、`admin-console/tests/e2e/hosting-owner-car-review.spec.ts`、`mobile-admin/tests/unit/hosting*.test.mjs` |
| 营地预订与后台工作台 | `query "营地 campsite booking payment admin miniprogram"` | `miniprogram/api/campsite.ts`、`miniprogram/pages/business/campsite/*`、`backend/src/routes/v1/campsites.ts`、`backend/src/routes/campsites.ts`、`backend/src/services/campsite-service.ts`、`admin-console/src/api/campsite.ts`、`admin-console/src/modules/campsite/*` | `backend/tests/campsite.contract.test.ts`、`backend/tests/admin-campsites.contract.test.ts`、`miniprogram/tests/contract/p2-campsite-contract.test.mjs`、`miniprogram/tests/unit/campsite.test.ts`、`admin-console/tests/campsite*.spec.ts`、`admin-console/tests/e2e/campsite-bookings.spec.ts` |
| 旅游报名与后台工作台 | `query "旅游 tour booking payment admin miniprogram"` | `miniprogram/api/tour.ts`、`miniprogram/pages/business/tour/*`、`backend/src/routes/v1/tours.ts`、`backend/src/routes/tours.ts`、`backend/src/services/tour-service.ts`、`admin-console/src/api/tour.ts`、`admin-console/src/modules/tour/*` | `backend/tests/tour.contract.test.ts`、`backend/tests/admin-tours.contract.test.ts`、`miniprogram/tests/contract/p2-tourism-contract.test.mjs`、`miniprogram/tests/unit/tour.test.ts`、`admin-console/tests/tour*.spec.ts`、`admin-console/tests/e2e/tour-bookings.spec.ts` |
| 众筹份额、收益提现、自用预约 | `query "crowdfunding shares withdraw self-use"`，必要时改用具体接口名 | `miniprogram/api/crowdfunding.ts`、`miniprogram/pages/hosting-sub/crowdfunding/*`、`backend/src/routes/v1/crowdfunding.ts`、`backend/src/services/crowdfunding-service.ts`、`backend/src/routes/crowdfunding-projects.ts`、`admin-console/src/api/crowdfunding.ts`、`admin-console/src/modules/crowdfunding/*` | `backend/tests/crowdfunding.contract.test.ts`、`backend/tests/admin-crowdfunding-operations.contract.test.ts`、`miniprogram/tests/contract/p2-crowdfunding-contract.test.mjs`、`miniprogram/tests/unit/crowdfunding.test.ts`、`admin-console/tests/crowdfunding*.spec.ts`、`admin-console/tests/e2e/crowdfunding-project-review.spec.ts` |
| 认证、请求边界、401 会话清理 | `query "认证 request auth token 401 AUTH_EXPIRED_EVENT"`；具体端再查 `request` / `auth-session` / `http` | `miniprogram/utils/request.ts`、`miniprogram/utils/auth-session.ts`、`miniprogram/api/auth.ts`、`miniprogram/App.vue`、`backend/src/routes/v1/auth.ts`、`backend/src/modules/auth/*`、`admin-console/src/api/http.ts`、`admin-console/src/stores/auth.ts`、`mobile-admin/utils/request.js`、`mobile-admin/utils/request-core.mjs` | `backend/tests/auth*.test.ts`、`admin-console/tests/http.spec.ts`、`admin-console/tests/auth*.spec.ts`、`mobile-admin/tests/unit/request-core.test.mjs`、`miniprogram/tests/unit/request-data.test.ts`、相关真实 API smoke |
