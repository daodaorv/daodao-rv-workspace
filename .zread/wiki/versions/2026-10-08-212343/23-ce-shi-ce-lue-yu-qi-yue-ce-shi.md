本页说明叨叨房车仓库的测试体系如何组织：四端分别用什么测试框架、后端"契约测试"到底在测什么、测试数据库如何隔离与自保护、覆盖率门禁怎么卡、以及这些检查如何在 CI 中分层触发。阅读本页前，建议先建立对 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji) 与 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 的认知，因为本页所有断言都指向那两层契约。

本页只讲测试的实现事实与运行方式。生产发布流水线的部署细节归 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)，Docker 与本地可复现性归 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing)。

## 测试分层与全景架构

这套仓库的测试不是单一金字塔，而是**按端分层的四条独立链路 + 一条贯穿所有端的结构护栏**。后端承担核心业务逻辑，因此重量级测试（真实数据库 + HTTP 注入）集中在这里；三端前端各自验证自己的渲染、请求封装与页面流逻辑；最外层用真实 API 冒烟测试确认"跑起来的整套服务"仍然可用。四层的职责与工具链差异如下。

| 层级 | 位置 | 框架/运行器 | 依赖 | 验证对象 |
|---|---|---|---|---|
| 后端契约测试 | `backend/tests/*.contract.test.ts` | Vitest + `app.inject()` | 播种后的真实 PostgreSQL | 路由、权限、状态机、响应包裹格式 |
| 前端单元/页面流 | `admin-console/tests/*.spec.ts` | Vitest + jsdom | `fetch` 打桩 | 请求参数拼装、响应归一化、页面流决策函数 |
| PC 端端到端 | `admin-console/tests/e2e/*.spec.ts` | Playwright | 真实后端 + Vite dev | 浏览器交互、真实 API 贯通 |
| 跨端真实 API 契约 | `miniprogram/tests/contract/*.mjs`、`mobile-admin` smoke | Node 内置 `node:test` / 自研脚本 | 运行中的后端 `/ready` | 四端与后端联调边界 |

分层之外，还有一类**源码结构断言**（读取 `.ts`/`.vue` 源文件文本做正则断言），它不运行服务，只保证"约定没有被悄悄改掉"，分布在 `backend/tests/rate-limit-route-matrix.test.ts`、`backend/tests/console-contract-inventory.test.ts` 与 `admin-console/tests/ui-standards.spec.ts`。这类测试是防止契约腐化的护栏。

```mermaid
graph TD
  A[开发改动] --> B{改动落在哪一端}
  B -->|后端路由/服务| C[后端契约测试<br/>真实 DB + app.inject]
  B -->|PC 前端| D[Vitest jsdom<br/>单元 + 页面流]
  B -->|小程序/移动端| E[node:test 单测<br/>剥离 UI 的纯逻辑]
  C --> F[Playwright E2E<br/>真实后端贯通]
  D --> F
  C --> G[真实 API 冒烟<br/>miniprogram / mobile-admin]
  E --> G
  F --> H[覆盖率门禁<br/>check-admin-coverage]
  G --> H
```

Sources: [vitest.config.ts](backend/vitest.config.ts#L1-L19), [vitest.config.ts](admin-console/vitest.config.ts#L1-L25), [playwright.config.ts](admin-console/playwright.config.ts#L1-L54), [run-contract-tests.mjs](miniprogram/scripts/run-contract-tests.mjs#L1-L155)

## 后端契约测试基础设施

后端测试的核心约束是**串行、共享一个有种子数据的数据库**。这一点直接写死在运行器配置里：`fileParallelism: false` 且 `pool: 'forks'` 配合 `singleFork: true`，让所有测试文件在同一个进程里顺序执行，因为契约测试会读写同一批种子记录（例如 `vehicle_001`、`13800000000` 这些固定账户），并行会互相踩。

Sources: [vitest.config.ts](backend/vitest.config.ts#L1-L19)

测试不会自己去连库——真正的启动编排在 `scripts/run-backend-tests.mjs`。它是一个三段式流水线：先 `prisma migrate deploy` 让测试库结构就绪，再跑 `prisma/seed.ts` 播种，最后才调用 `vitest run --no-file-parallelism` 执行测试。数据库连接串也不是随手取的：`deriveTestDatabaseUrl` 要求 `DATABASE_URL` 指向本地主机（localhost/127.0.0.1/[::1]）且库名以 `_dev`/`_development` 结尾，然后把库名后缀替换成 `_test`；如果不满足，直接抛出"需要显式 TEST_DATABASE_URL 或本地开发库"的错误。

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L12-L31), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L86-L121), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L123-L147)

```mermaid
flowchart TD
  S[运行 npm --prefix backend test] --> R[run-backend-tests.mjs]
  R --> E[buildBackendTestEnvironment<br/>推导 _test 库 + 强制 NODE_ENV=test]
  E --> G[assertTestDataMutationAllowed<br/>三重护栏校验]
  G --> L[创建 tmp 锁文件<br/>防止并发跑同一测试库]
  L --> D[确保测试库存在<br/>连 postgres 库执行 CREATE DATABASE]
  D --> M[prisma migrate deploy]
  M --> SE[prisma seed]
  SE --> V[vitest run --no-file-parallelism]
  V --> U[释放锁文件]
```

`tests/setup.ts` 是每个测试文件的全局前置：它为所有测试填充确定的 JWT 密钥、上传目录、回调密钥等环境变量，并在最后调用 `assertTestDataMutationAllowed()`。这意味着**任何测试运行前，护栏已经先跑了一遍**——如果环境不对，测试文件根本不会被加载。

Sources: [setup.ts](backend/tests/setup.ts#L1-L13)

## 契约测试的编写范式

"契约测试"在这里是一个具体的技术动作：调 `createApp()` 拿到一个真实的 Fastify 实例，用 `app.inject()` 在进程内发 HTTP 请求（不占端口、不起网络），再断言响应。由于 [后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi) 中说明的响应包裹约定，几乎每个断言都在校验 `{ code, message, data }` 这个信封：成功是 `code: 0`，参数错误是 HTTP 400 且 `data: null`。

Sources: [contracts.spec.ts](backend/tests/contracts.spec.ts#L1-L28), [auth.contract.test.ts](backend/tests/auth.contract.test.ts#L1-L30)

基础设施层提供了两种构型入口：`createApp()`（读环境变量后 `buildApp(getConfig())`）与 `buildTestApp()`（`createApp()` + `await app.ready()`）。前者用于需要自定义 `AppConfig`（例如强制 `nodeEnv: 'production'`）的场景，后者用于常规用例。测试结束后必须 `await app.close()` 释放连接池。

Sources: [app.ts](backend/src/app.ts#L276-L278), [test-app.ts](backend/tests/helpers/test-app.ts#L1-L9)

一个完整的契约用例通常包含四段：**准备（fixture）→ 请求 → 断言 → 清理**。以 `admin-users.contract.test.ts` 为例，它在 `beforeAll` 里建应用并登录管理员，在 `beforeEach`/`afterEach` 里重置被测试账户的状态（钱包冻结流水、审计日志、分享记录、`referredById` 等），测试体内用 `app.inject()` 发请求并比对响应，最后由 `afterAll` 关闭应用。这种"每例自恢复"的写法是共享数据库能安全串行运行的前提。

Sources: [admin-users.contract.test.ts](backend/tests/admin-users.contract.test.ts#L1-L60), [admin-vehicles.contract.test.ts](backend/tests/admin-vehicles.contract.test.ts#L1-L60)

契约测试大体覆盖五类断言。下表归纳它们的模式与代表文件，便于按需查阅写法。

| 断言类别 | 验证意图 | 代表文件 |
|---|---|---|
| 路由 + 响应信封 | 路径别名（`/v1` 与 `/api/v1`）、`code/message/data` 结构 | [auth.contract.test.ts](backend/tests/auth.contract.test.ts) |
| 权限与数据范围 | RBAC 动作拦截、门店/组织级数据隔离、越权返回 403 | [admin-rbac-action-enforcement.contract.test.ts](backend/tests/admin-rbac-action-enforcement.contract.test.ts), [admin-data-scope.contract.test.ts](backend/tests/admin-data-scope.contract.test.ts) |
| 状态机与不可变性 | 订单/合同状态流转、外键删除动作与索引存在性 | [order-immutability.contract.test.ts](backend/tests/order-immutability.contract.test.ts) |
| 安全与配置 | CORS 预检、限流 429、生产弱配置拒绝 | [cors.contract.test.ts](backend/tests/cors.contract.test.ts), [security-config.test.ts](backend/tests/security-config.test.ts) |
| 私有媒体键 | 只接受精确的对象键描述符，拒绝越权/越目录路径 | [private-media-key-hardening.test.ts](backend/tests/private-media-key-hardening.test.ts) |

其中权限类测试值得单独注意：`admin-data-scope.contract.test.ts` 会先创建"杭州一店"的门店运营账号，再断言其**无法**访问杭州二店的车辆，并用审计日志兜底。这类测试把 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing) 里的规则变成可执行断言。

Sources: [admin-data-scope.contract.test.ts](backend/tests/admin-data-scope.contract.test.ts#L1-L70), [admin-rbac-action-enforcement.contract.test.ts](backend/tests/admin-rbac-action-enforcement.contract.test.ts#L1-L80)

## 源码契约与结构护栏

并非所有契约都能靠运行时验证。有些约定必须"照原文检查"，因为一旦被改掉，测试本身可能悄悄失效。这类测试直接 `readFileSync` 读源码文本再做断言。

`rate-limit-route-matrix.test.ts` 是典型：它把每个高风险接口（验证码、订单创建、支付、上传、品牌导入等）的路径与期望的 `max: N` 限额写进一张清单，然后用 `source.indexOf(path)` 定位后断言其后 260 字符里存在 `config: { rateLimit: { max: N`。它同时校验支付回调使用基于 IP 的独立桶（`callback-ip:${request.ip}`）与更高的 `max: 300` 重试额度。

Sources: [rate-limit-route-matrix.test.ts](backend/tests/rate-limit-route-matrix.test.ts#L1-L37)

`console-contract-inventory.test.ts` 用来确保"废弃契约被彻底清理"，而非只是隐藏入口。它断言导航、路由、权限清单、后端路由文件**都不再包含**已下线的 `/cooperation/directories` 与 `/cooperation/supplier-cost-rules`，并且对应的 Vue 页面文件已从磁盘删除（`existsSync(...).toBe(false)`）。前端侧 `ui-standards.spec.ts` 用同样手法锁定 [UI 设计标准](docs/ui-design-standards.md) 中的 8px 圆角体系与容器查询规则，防止样式漂移。

Sources: [console-contract-inventory.test.ts](backend/tests/console-contract-inventory.test.ts#L1-L33), [ui-standards.spec.ts](admin-console/tests/ui-standards.spec.ts#L1-L40)

这类测试的一个设计要点是：**断言"源码里不应出现什么"与断言"应该出现什么"同等重要**。前者防止复活已废弃的接口，后者防止关键配置被误删。

## 测试数据隔离与安全护栏

共享真实数据库的最大风险是"测试跑到生产库上把数据删了"。仓库用**三重护栏**在多个层面拦截这一类事故。护栏函数 `assertTestDataMutationAllowed` 要求同时满足：`NODE_ENV` 为 `development` 或 `test`、`ALLOW_TEST_DATA_MUTATION === 'true'`、且 `DATABASE_URL` 的库名以 `_test` 结尾——任一不满足即抛错。它被同时接入 `tests/setup.ts`、运行器入口，以及导出/清理类服务函数本身。

Sources: [test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L30), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L33-L46)

护栏的"位置"本身就是策略：它被放在**数据库第一次读写之前**。`test-data-mutation-guard.test.ts` 专门验证这一点——用 `vi.fn()` 监控 `findMany` / `$executeRawUnsafe` / `upsert`，断言在库名不是 `_test` 时，这些方法**一次都没被调用**就抛出了错误。

Sources: [test-data-mutation-guard.test.ts](backend/tests/test-data-mutation-guard.test.ts#L1-L72)

第二层隔离是**运行期锁**：运行器在系统临时目录创建 `daodaorv-backend-test-<库名>.lock` 目录，若已存在则直接报错"测试库正在被使用"。这防止两个人（或 CI 与本地）同时对同一个测试库做迁移/重置。

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L133-L147)

第三层是**外部依赖的可替换替身**。所有触碰 OSS 的测试用 `tests/fixtures/memory-oss.ts` 提供的进程内 `MemoryOssClient` 替代真实阿里云 OSS。它建模了测试所需的关键保证：私有/公共 ACL、禁止覆盖（`x-oss-forbid-overwrite`）、对象读、列举，以及**可注入的依赖失败**（`setFailure('put', ...)` 让你能模拟上传失败路径）。它从不读凭证或文件系统，因此完全确定、完全可复现，并配套 `oss-config-mock.ts` 与自测 `memory-oss.test.ts`。

Sources: [memory-oss.ts](backend/tests/fixtures/memory-oss.ts#L1-L129)

对于**不需要数据库**的纯计算逻辑（例如租赁优惠券计价），仓库提供了第二个 Vitest 配置 `vitest.daily-unit.config.ts`，它只 `include` 单个文件、不加载 `setup.ts`，因此既不连库也不校验护栏——这是"纯函数测试不应初始化数据库"这一原则的落地。

Sources: [vitest.daily-unit.config.ts](backend/vitest.daily-unit.config.ts#L1-L5)

## 前端测试策略：单元、页面流与覆盖率门禁

PC 管理端的测试在 jsdom 环境下用 Vitest 运行，并显式排除 `tests/e2e/**`（那部分交给 Playwright）。测试与源码通过 `@` → `src` 别名对齐，`fetch` 在用例内被 `vi.stubGlobal` 打桩，从而在**不发真实网络请求**的前提下验证请求封装层的行为。

Sources: [vitest.config.ts](admin-console/vitest.config.ts#L1-L25), [http.spec.ts](admin-console/tests/http.spec.ts#L1-L20)

管理端测试有两个稳定形态。其一是 **API 层测试**（`*.api.spec.ts`），它断言请求 URL 的查询参数拼接是否被清理（trim、丢弃 `all`/空值）、鉴权头是否正确附加。例如 `admin-users.api.spec.ts` 断言 `fetchAdminUsers` 最终请求的 URL 精确等于 `.../users?keyword=13800000000&userType=customer&page=2&pageSize=10`。

Sources: [admin-users.api.spec.ts](admin-console/tests/admin-users.api.spec.ts#L1-L80), [http.spec.ts](admin-console/tests/http.spec.ts#L1-L162)

其二是 **页面流逻辑测试**（`*-page-flow.spec.ts`）。这类测试不渲染组件，而是针对从组件中抽出的纯函数（如 `normalizeAdminUserListPayload`、`evaluateAdminUserLoad`、`buildAdminUserStatusPlan`）做输入输出断言，覆盖字段清理、去重、分页回退、二次确认文案等决策边界。把逻辑抽出页面、以纯函数测试，是本仓库前端可测性的主要手段。

Sources: [admin-users-page-flow.spec.ts](admin-console/tests/admin-users-page-flow.spec.ts#L1-L70)

覆盖率不是全仓库一刀切，而是**按高风险域设门禁**。`scripts/check-admin-coverage.mjs` 读取 V8 的 `coverage-summary.json`，交给 `coverage-summary.mjs` 按路径正则划分六个作用域：`finance`、`aftersale`、`orders`、`vehicles`、`session`、`contractsAndSystem`。每个作用域必须满足行覆盖率 ≥ 60% 且分支覆盖率 ≥ 40%，缺证据或未达标都会让命令以非零码退出。

Sources: [check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L1-L16), [coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L1-L34)

注意门禁的**作用域定义写明了"不包含 Vue 页面"**：覆盖率只衡量各域的 `.ts` 逻辑与 `api/*.ts`，页面本身仍依赖组件测试与端到端验收。这是有意的分工，避免用覆盖率数字假装页面已经被验证。

Sources: [check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L5-L14)

## PC 管理端端到端测试

管理端的 E2E 由 Playwright 驱动，配置里内置了两台 `webServer`：后端（`npm run build && node dist/src/index.js`）与前端 dev（Vite），并设置 `reuseExistingServer: true`，因此本地已有服务时可直接复用。测试目录为 `tests/e2e`，串行执行（`workers: 1`）、失败不重试、首次重试留 trace。

Sources: [playwright.config.ts](admin-console/playwright.config.ts#L1-L54)

E2E 用例按业务场景命名，覆盖约十四个关键流程：支付审核转交/驳回、钱包提现审核、合同托管审核、众筹项目评审、静态停放套餐、门店表单字段、系统账户操作、媒体库 OSS、售后回调、营地/旅游预订等。这些用例的价值在于把"后端契约正确 + 前端逻辑正确"提升为"两者在真实浏览器里串起来仍然正确"。

Sources: [e2e/](admin-console/tests/e2e)

## 跨端真实 API 契约测试

小程序端与移动管理端各自有一套**面向运行中后端的契约测试**，它们不 mock 后端，而是真的去打 HTTP 接口。小程序端的编排器 `miniprogram/scripts/run-contract-tests.mjs` 先探测 `url.origin/ready`：若后端没起来，且未设置 `MINIPROGRAM_REQUIRE_REAL_API=1`，则输出 `{skipped:true}` 并**以 0 退出**（本地友好）；若 CI 里显式要求真实 API，则直接报错。它还会在跑每个契约文件前重新播种后端，保证起点一致。

Sources: [run-contract-tests.mjs](miniprogram/scripts/run-contract-tests.mjs#L1-L155)

小程序契约测试用 Node 内置的 `node --test` 编写，文件名按优先级前缀标记（`p0-`、`p1-`、`p2-`）。它们通过 `requestJson` 封装请求，并携带 `x-contract-test` 命名空间头——这个头在非生产环境下会**替换限流分桶的 key**（见后端 `keyGenerator` 对 `request.headers['x-contract-test']` 的处理），从而让契约测试不受互相限流影响。测试内部还包含清理逻辑（取消/隐藏订单、驳回测试提现），保证可重复运行。

Sources: [p0-api-contract.test.mjs](miniprogram/tests/contract/p0-api-contract.test.mjs#L1-L200), [app.ts](backend/src/app.ts#L126-L145)

移动管理端的测试则分两条：一条是 `node --test` 的纯逻辑单测（`request-core`、`session-core`、`task-page-logic`、`workbench-page-logic` 等），另一条是 `validate-scaffold.mjs` 驱动的**脚手架完整性检查**（必需页面是否注册、是否存在页面级凭证泄露）与 `real-api-smoke` 冒烟。小程序的 UI 侧测试（`tests/ui/`）与移动端单测都用 `node --experimental-strip-types` 直接执行 TypeScript 测试文件。

Sources: [package.json](miniprogram/package.json#L7-L9), [package.json](mobile-admin/package.json#L8-L15), [validate-scaffold.mjs](mobile-admin/scripts/validate-scaffold.mjs#L1-L40), [real-api-smoke.mjs](miniprogram/scripts/real-api-smoke.mjs#L1-L29)

此外，仓库还有一组**手工验收/数据自检脚本**：`scripts/test-data-verification.mjs` 用三个固定账号（用户/管理员/移动端）登录后逐个访问关键接口并断言非空，`scripts/reset-test-database.mjs` 负责把本地库重置到"迁移 + 基础种子 + 手工验收数据"的干净态。两者都以护栏为先决条件。

Sources: [test-data-verification.mjs](scripts/test-data-verification.mjs#L1-L58), [reset-test-database.mjs](scripts/reset-test-database.mjs#L1-L24)

## CI 质量门禁与分层触发

CI 里共有三条与本页相关的流水线，触发粒度依次从宽到窄。`quality-gate.yml` 是主要的 PR/主干门禁：它在 Postgres 16 服务容器上跑 lint、typecheck、依赖审计基线、后端全量测试（含迁移+播种）、管理端测试+覆盖率门禁+构建，然后**把真实后端拉起来**再跑移动端/小程序真实 API 测试，最后构建 H5。所有日志与覆盖率作为 artifact 归档。

Sources: [quality-gate.yml](.github/workflows/quality-gate.yml#L1-L137)

`unified-reception-test.yml` 是**路径过滤的快速检查**：只有当改动碰到统一接待相关文件（`admin-console/src/modules/customer-service/**`、`backend/src/services/wecom-reception-notifier.ts`、`backend/tests/unified-reception*` 等）时才触发，且只跑 `npm run check:reception`——该脚本限定只跑几个相关契约测试而非全量，从而给局部改动提供秒级反馈。

Sources: [unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L1-L81)

| 流水线 | 触发条件 | 测试范围 | 关键环境变量 |
|---|---|---|---|
| `quality-gate.yml` | PR + `main` push | 全量：lint/typecheck/审计/四端测试/构建 | `TEST_DATABASE_URL`、`ALLOW_TEST_DATA_MUTATION=true` |
| `unified-reception-test.yml` | 接待相关路径改动 | 仅 `check:reception` 目标契约 | `ALLOW_TEST_DATA_MUTATION=true` |
| `deploy-production.yml` | `main` push / 手动确认 | 发布前重跑四端测试 + 部署脚本自检 | `UNIFIED_ACCEPTANCE_ENABLED=true` 等特性开关 |

Sources: [quality-gate.yml](.github/workflows/quality-gate.yml#L24-L53), [unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L3-L26), [deploy-production.yml](.github/workflows/deploy-production.yml#L1-L70)

`deploy-production.yml` 的原则是**测试先于发布**：它在组装发布包之前跑完整的 lint、typecheck、四端测试，并在无生产访问的前提下先验证发布与回滚脚本（`deploy/test-server-release.py`、`deploy/test-wechat-nginx-route.mjs`）。只有用户显式输入 `deploy-production` 确认字符串（或 `main` push）时，才真正执行 SSH 上传与部署。生产流水线还额外开启 `UNIFIED_ACCEPTANCE_ENABLED` / `COOPERATION_MANAGEMENT_ENABLED` / `COMMISSION_MANAGEMENT_ENABLED` 等特性开关，确保条件启用的代码路径也在发布前被测到。

Sources: [deploy-production.yml](.github/workflows/deploy-production.yml#L42-L101)

## 本地执行与调试

下表汇总常用测试命令，均从仓库根目录执行。后端测试会自动完成"迁移 → 播种 → 运行"，无需手动准备库；前端测试需要先 `npm ci` 安装依赖。

| 目的 | 命令 |
|---|---|
| 后端全部测试（含迁移+播种） | `npm --prefix backend test` |
| 后端单个契约文件 | `npm --prefix backend test -- admin-users.contract.test.ts` |
| PC 管理端单测 | `npm --prefix admin-console test` |
| PC 管理端覆盖率门禁 | `npm --prefix admin-console run test:coverage` |
| PC 端 E2E（自动起前后端） | `npm --prefix admin-console run test:e2e` |
| 小程序契约测试 | `npm --prefix miniprogram run test:contract` |
| 移动端单测+冒烟 | `npm --prefix mobile-admin test` |
| 重置本地测试库 | `npm run db:reset:test-data` |
| 测试数据自检 | `npm run test-data:verify` |
| 接待模块快速检查 | `npm run check:reception` |
| 完整质量门禁（本地） | `npm run check:full` |

Sources: [package.json](package.json#L6-L32), [package.json](backend/package.json#L6-L16), [package.json](admin-console/package.json#L7-L16), [package.json](miniprogram/package.json#L7-L9), [package.json](mobile-admin/package.json#L8-L15)

调试后端契约测试时的三点实用经验：一是断言 `app.inject()` 的响应前先断言 `statusCode`，能更早定位是网络层还是业务层问题；二是共享数据库意味着**fixture 必须在 `afterEach`/`afterAll` 里清理干净**，否则污染会以"随机失败"的形式在别处冒出来；三是若遇到"测试库正在被使用"，检查 `%TEMP%\daodaorv-backend-test-*.lock` 是否有上轮异常退出留下的残留目录。

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L133-L147), [admin-users.contract.test.ts](backend/tests/admin-users.contract.test.ts#L1-L60)

## 下一步

理解本页后，建议继续阅读 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing) 了解测试所依赖的 Postgres 容器如何装配，以及 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng) 了解本页门禁如何嵌入发布链路。若需要起草契约测试，可回到 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 与 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing) 对齐路由与权限语义。