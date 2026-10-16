这是一份面向中阶开发者的工程测试地图，用于说明「测试分层、测试数据隔离、CI 握手、覆盖率门禁、四端验收证据」之间的关系。它不重复业务功能说明，只回答一个核心问题：**一次代码变更要经过哪些可验证的关卡，才被认为可以合入或发布**。

## 1. 测试体系的第一性原理

测试体系的设计起点，是仓库同时存在 `backend`、`admin-console`、`mobile-admin`、`miniprogram` 四个工程，且共享同一套 Prisma 数据库模型与业务接口契约。单纯依靠「后端单测」或「前端页面快照」都无法证明一次改动在跨端契约和真实数据流上仍然成立，所以这里把验证拆成四条彼此咬合的链路：

- **静态与构建链**：`lint`、`typecheck`、H5 build，用于在运行前拦截类型、模板、脚手架和未登记的页面注册问题。
- **逻辑与契约链**：后端 Vitest、管理端 Vitest、移动端 Node test、小程序契约测试，用于验证服务规则、权限动作、响应归一化和真实 API 请求。
- **隔离运行链**：每次执行自动创建一个 `daodao_test_run_*` 临时数据库，迁移、seed、HTTP 测试和清理全部在临时库上完成。
- **真实 HTTP 与浏览器链**：小程序契约测试和小程序/移动端真实 API smoke 通过独立后端端口执行，PC 管理端通过 Playwright 启动真实管理端页面并登录真实 seed 账号。

这些链路不是可选的并行脚本，而是由根目录 `npm test`、`npm run check:full` 和 GitHub Actions 顺序串联的「逐层放行」过程。换句话说，**测试不是验收的附属物，测试本身构成了验收门禁的执行体**。

Sources: [package.json](package.json#L6-L30)

## 2. 测试分层与工具映射

为了让中阶开发者快速判断「某个改动应该补哪一层测试」，可以从四个维度观察当前仓库的实际分层：

| 分层 | 载体 | 典型覆盖对象 | 关键特征 |
| --- | --- | --- | --- |
| 静态与脚手架 | ESLint、TS、uni-app validate | 类型、模板、注册页面、Uview 集成 | 阻断解析错误与新增警告超基线 |
| 单元层 | Vitest、Node test | 价格计算、权限动作、表单归一化、状态工具 | 无副作用或仅内存状态 |
| 契约层 | Fastify inject、真实 HTTP fetch、Playwright | 响应结构、路由权限、跨端业务流程、登录态页面流 | 使用 seed 账号和真实返回体 |
| 验收/冒烟层 | Playwright、real-api-smoke、readiness 脚本 | 登录进入工作台、支付审核、提现审核、媒体/合同展示 | 必须以隔离后端身份探针为前提 |

后端实现的粒度倾向于把「可独立测试的纯逻辑」从路由中剥离，而管理端页面则重点测试 `page-logic` 中的权限决策与载荷归一化。例如财务页面测试会先验证「仅有查看权限时，退款创建、退款审核、保证金释放、奖励结算都必须返回 forbidden」，再验证重复加载、载荷归一化等独立行为，说明**页面测试并不依赖 Vue 渲染层，而是把业务动作计划抽成可单测模块**。

Sources: [scripts/check-code-quality.mjs](scripts/check-code-quality.mjs#L1-L42) | [admin-console/tests/admin-finance-page-flow.spec.ts](admin-console/tests/admin-finance-page-flow.spec.ts#L1-L80)

## 3. 数据库隔离与写入安全

这是整个测试体系中最容易被低估的部分。仓库明确废弃了「固定测试库一键重置」的模式，改为每次运行创建独立临时库，因为固定测试库会被并行任务污染，而开发库又绝不能成为自动化 seed、reset 或清理的目标。

从执行路径看，`backend/src/lib/test-data-mutation-guard.js` 是写入安全的最低防线：它要求 `NODE_ENV` 必须是 `test` 或 `development`、`ALLOW_TEST_DATA_MUTATION` 必须严格等于字符串 `true`、数据库名必须匹配 `*_test_run_*` 模式。`backend/tests/setup.ts` 在 Vitest 启动时调用该守卫，`scripts/run-backend-tests.mjs` 再通过 `buildTemporaryBackendTestEnvironment` 构造本次运行的临时库环境，并锁定本地主机与 `daodao_dev` 来源库。

临时库的生命周期由 `scripts/isolated-http-test.lib.mjs` 管理：先检查目标库不存在，再创建 `daodao_test_run_*` 数据库，执行迁移、seed 和测试，最后在 `finally` 中删除。库名本身受严格正则约束，清理前还会通过 `createCleanupGuard` 再次确认目标，避免脚本误伤保留库。

Sources: [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L28) | [backend/tests/setup.ts](backend/tests/setup.ts#L1-L15) | [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L21-L46) | [scripts/isolated-http-test.lib.mjs](scripts/isolated-http-test.lib.mjs#L1-L106)

## 4. CI 质量门禁与证据保留

GitHub Actions 是验收门禁的主入口。`quality-gate.yml` 的工作流覆盖 PR 和 main push，启动独立的 PostgreSQL 16 服务，并设置 `TEST_DATABASE_URL=空`、`ALLOW_TEST_DATA_MUTATION=true`，让受控 runner 从 `DATABASE_URL` 推导本次临时库。

按顺序执行的门禁步骤包括：安装依赖与 Prisma generate、静态检查、依赖审计基线、后端测试、管理端测试与覆盖门槛、移动端/小程序测试、隔离 HTTP 测试、H5 构建，最后归档 `coverage/`、`test-results/` 和所有日志作为验收证据。这种设计把「通过」和「可回溯」绑定在一起：即使后续排查回归，也能从 artifact 中重新读取当时的测试日志与覆盖报告。

对于改动面很小的模块，工作区还提供了快速门禁：`unified-reception-test.yml` 只在统一接待相关路径变更时触发，而不是每次全量重跑。它同样使用临时库，只执行后端类型检查、管理端类型检查和统一接待相关测试，用于缩短高频模块的反馈周期。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L15-L122) | [.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L1-L81) | [package.json](package.json#L6-L30)

## 5. 管理端覆盖率门禁

管理端不是只要求「跑过测试」，而是对高风险逻辑设置了明确门槛。`admin-console/vitest.config.ts` 使用 v8 覆盖率并输出 `json-summary`；`scripts/check-admin-coverage.mjs` 读取汇总后按业务域计算覆盖范围，阈值是**核心逻辑行覆盖率 60%、分支覆盖率 40%**，并把 `.d.ts` 和 Vue 组件排除在计数外。

覆盖面被拆成财务、售后、订单、车辆、会话、合同/系统六个业务域。这个设计很关键：它承认「单页整体覆盖」没有意义，只对容易产生权限绕过、金额计算错误或状态机分支错误的模块设置硬门槛。覆盖率报告会写入 `core-logic-summary.json`，并作为 CI artifact 保留。

Sources: [admin-console/vitest.config.ts](admin-console/vitest.config.ts#L12-L22) | [scripts/check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L1-L18) | [scripts/lib/coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L1-L33)

## 6. 真实 HTTP 与浏览器验收

管理端真正的浏览器验收并非由普通 Vitest 执行，而是通过 Playwright 和隔离 runner 联合完成。`playwright.config.ts` 会先调用 `resolveAdminE2ETarget`，该函数强制要求 `ADMIN_CONSOLE_E2E_ISOLATED=1`、目标 API 不以 `3001` 开发后端为准、数据库必须以 `daodao_test_run_` 开头，并且必须提供隔离令牌。这样即使本地有人误配 `.env`，Playwright 也不会对开发库发起登录或写操作。

隔离 runner 完成数据库创建、迁移、seed、启动隔离后端和内存 OSS 服务后，先通过 `/ready/identity` 校验后端连接到的数据库名与本次临时库一致，再启动管理端页面测试。以 `e2e/smoke.spec.ts` 为例，它使用 `13900000000` 和 `Passw0rd!` 登录，验证 URL 回到根路径、侧边栏、工作台和待办网格都真实渲染，属于「最小可验收用户体验」的入口证据。

Sources: [scripts/admin-e2e-target.mjs](scripts/admin-e2e-target.mjs#L13-L50) | [admin-console/playwright.config.ts](admin-console/playwright.config.ts#L10-L41) | [scripts/run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L258-L277) | [admin-console/tests/e2e/smoke.spec.ts](admin-console/tests/e2e/smoke.spec.ts#L1-L15)

## 7. 小程序契约断言

小程序端不是靠「能编译」当作验收，而是由 `run-contract-tests.mjs` 指定一组真实 API 契约测试文件，并在每个契约文件前重新 seed，避免上一组用例的状态残留污染下一组。这些契约默认跳过，只有 `MINIPROGRAM_REQUIRE_REAL_API=1` 时才真正执行；隔离 runner 会显式设置该变量，因此 CI 中不会出现「契约测试被静默跳过」的假通过。

契约测试文件按优先级命名：`p0-api-contract`、`p1-community/support`、`p2-hosting/crowdfunding/campsite/tourism`。执行前会先检查 `/ready`，再用 `ISOLATED_TEST_TOKEN` 验证后端身份，说明小程序契约测试的证据意义是「当前真实后端 + 当前临时库」的端到端契约，而不是只对着 mock 数据做类型检查。

Sources: [miniprogram/scripts/run-contract-tests.mjs](miniprogram/scripts/run-contract-tests.mjs#L80-L169) | [scripts/run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L28-L57)

## 8. README 与补充说明

在对真实工程文件完成代码考古后，还需要知道哪些内容是「已验证代码行为」，哪些是「历史口述或待办约定」。仓库中的 `docs/测试数据初始化与验收清单.md` 既记录了 2026 年 5 月历史验收口径，也明确标注了「当前数据库政策」「历史一键清零已停用」「临时库身份探针」等边界。它给出一个非常实用的检索入口：人工验收数据统一使用 `test_`、`TEST-`、`[TEST]` 前缀，基础 seed 则保持固定 ID 承担自动化基线。

因此，当你在阅读任何测试日志或验收结果时，正确的解释方式是：**凡涉及写库的测试，先看它是否落在 `daodao_test_run_*`，再看它是否通过隔离身份探针连接到独立后端，最后才去看用例断言本身**。这种三层验证顺序能避免把「测试通过」误读成「开发库可写」。

Sources: [docs/测试数据初始化与验收清单.md](docs/测试数据初始化与验收清单.md#L5-L81) | [docs/测试数据初始化与验收清单.md](docs/测试数据初始化与验收清单.md#L83-L143)

## 9. 验收门禁的整体闭环

```mermaid
flowchart TB
    A[PR / main push] --> B[GitHub Actions quality gate]
    B --> C[Postgres 16 service]
    C --> D[创建 daodao_test_run_* 临时库]
    D --> E[Prisma migrate deploy + seed]
    E --> F[isolated backend on loopback port]
    F --> G{Identity probe matches?}
    G -- No --> X[Fail: do not mutate target]
    G -- Yes --> H[Playwright PC E2E]
    G -- Yes --> I[Miniprogram contract tests]
    G -- Yes --> J[Mobile real-api smoke]
    F --> K[Backend Vitest contract tests]
    K --> L[Admin console Vitest + coverage gates]
    L --> M[Static checks + dependency audit]
    M --> N[Coverage artifact and logs]
```

这个流程最关键的地方不是“跑了多少测试”，而是**每一步都建立在同一个可删除的临时数据库之上**。数据库身份探针、临时库命名守卫、清理守卫和 CI artifact 四者共同把“测试通过”从代码逻辑证明扩展成“数据库安全 + 契约兼容 + 页面真实可用 + 结果可回溯”的复合证明。

Sources: [scripts/run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L242-L285) | [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L28)

## 10. 下一步阅读路径

至此，测试体系与验收门禁的代码事实已经完整闭环。如果你希望继续了解发布阶段如何复用这些门禁，可以阅读 [部署、运维与备份恢复](25-bu-shu-yun-wei-yu-bei-fen-hui-fu)；如果你更关心测试数据背后的数据库边界，可以阅读 [数据库与测试隔离](4-shu-ju-ku-yu-ce-shi-ge-chi)；如果你需要了解跨端契约为什么会成为测试重点，可以结合 [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan) 一起阅读。