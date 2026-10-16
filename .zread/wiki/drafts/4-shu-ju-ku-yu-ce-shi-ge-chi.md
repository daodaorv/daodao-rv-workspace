本文位于“快速开始 > 开发环境与验证”，面向已经能启动本地服务的后端开发者。这里的核心结论是：后端写入型测试不依赖固定测试库，而是每次运行从本地开发库派生一个 `daodao_test_run_*` 临时数据库，完成迁移、种子和测试后自动删除；任何测试数据写入入口都必须通过数据库名守卫。

Sources: [backend/.env.example](backend/.env.example#L3-L5), [setup.ts](backend/tests/setup.ts#L10-L15), [test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29)

## 为什么需要隔离

固定测试库最大的问题是状态污染：一次测试留下的订单、账号或结算记录会影响下一次执行，多个测试任务并发时还会互相覆盖。旧方案 `reset-test-database.mjs` 已经退役，直接执行会主动抛错，避免再对“看起来像测试库”的数据库做危险清理。新方案把“清理”替换为“重建”，每次测试使用独立数据库，测试结束由 `finally` 删除。

Sources: [reset-test-database.mjs](scripts/reset-test-database.mjs#L1), [isolated-http-test.lib.mjs](scripts/isolated-http-test.lib.mjs#L86-L94), [run-backend-tests.test.mjs](scripts/run-backend-tests.test.mjs#L14-L24)

| 方案 | 固定测试库 | 本次运行临时库 |
|---|---|---|
| 生命周期 | 长驻，需手动 reset | 每次创建，结束即删除 |
| 并发隔离 | 多任务互相污染 | 独立库名 + 临时目录锁 |
| 状态一致性 | 依赖手工清理 | `migrate deploy` + seed 重建 |
| 误操作风险 | 可能清错库 | 只允许从本地 `*_dev` 派生 |

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L21-L46), [scripts/test-data-mutation-guard.test.mjs](scripts/test-data-mutation-guard.test.mjs#L97-L106)

## 关键文件与结构

与“数据库与测试隔离”直接相关的代码集中在后端、根目录编排脚本和 CI 工作流：

```text
docker-compose.yml
backend/
  .env.example
  prisma/schema.prisma
  prisma/seed.ts
  prisma/manual-verification-seed.ts
  tests/setup.ts
  src/lib/test-data-mutation-guard.js
scripts/
  run-backend-tests.mjs
  isolated-http-test.lib.mjs
  run-isolated-http-tests.mjs
.github/workflows/quality-gate.yml
```

Sources: [docker-compose.yml](docker-compose.yml#L1-L21), [backend/.env.example](backend/.env.example#L1-L6), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L137-L165), [quality-gate.yml](.github/workflows/quality-gate.yml#L19-L43)

## 环境拓扑

PostgreSQL 通过 `docker-compose.yml` 提供，默认数据库是 `daodao_dev`，Prisma datasource 从 `DATABASE_URL` 读取连接串。测试编排器不会直接清空 `daodao_dev`，而是把 URL 中的数据库名替换成 `daodao_test_run_<runId>`。CI 中 `TEST_DATABASE_URL` 被显式留空，因此仍然走“从 `DATABASE_URL` 派生临时库”的统一路径。

```mermaid
graph TD
  Compose["docker-compose: postgres:16-alpine"] --> Dev["daodao_dev"]
  Runner["run-backend-tests.mjs"]
  Guard["test-data-mutation-guard.js"]
  Runner -- "从 daodao_dev 派生 URL" --> Temp["daodao_test_run_&lt;runId&gt;"]
  Guard -- "只放行 *_test_run_*" --> Temp
  Runner -- "migrate deploy + seed + vitest" --> Temp
  Temp -- "finally DROP DATABASE" --> Runner
```

Sources: [docker-compose.yml](docker-compose.yml#L2-L21), [schema.prisma](backend/prisma/schema.prisma#L5-L8), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L48-L70), [quality-gate.yml](.github/workflows/quality-gate.yml#L34-L36)

| 环境变量 | 默认/示例 | 隔离作用 |
|---|---|---|
| `DATABASE_URL` | `postgresql://daodao:...@localhost:5432/daodao_dev` | 本地开发库，也是临时库派生源 |
| `TEST_DATABASE_URL` | 留空 | 直接运行 Vitest 时的显式覆盖；空值视为未设置 |
| `ALLOW_TEST_DATA_MUTATION` | `false` | 测试数据写入开关，测试编排时设为 `true` |
| `NODE_ENV` | `development` | `setup.ts` 默认补成 `test`，守卫只允许 `development/test` |
| `POSTGRES_DB/USER/PASSWORD` | `daodao_dev/daodao/...` | 决定本地 PostgreSQL 容器初始库 |

Sources: [backend/.env.example](backend/.env.example#L1-L5), [.env.example](.env.example#L1-L6), [setup.ts](backend/tests/setup.ts#L3-L13)

## 临时数据库生命周期

`run-backend-tests.mjs` 是后端测试的正式入口。主流程先读取 `backend/.env` 与当前进程环境，校验 `DATABASE_URL` 必须是本地 `localhost/127.0.0.1/[::1]` 且库名以 `_dev` 或 `_development` 结尾，然后生成 `runId`。随后在系统临时目录创建锁目录，防止同一个临时库被并发复用。数据库创建、迁移、种子、测试和删除都包在 `withTemporaryDatabase` 中。

```mermaid
sequenceDiagram
  participant R as run-backend-tests.mjs
  participant PG as PostgreSQL admin(/postgres)
  participant T as daodao_test_run_*
  participant V as Vitest/Seed
  R->>R: 校验 DATABASE_URL 为 local *_dev
  R->>R: 生成 runId 与 tmp lock
  R->>PG: CREATE DATABASE daodao_test_run_...
  R->>T: prisma migrate deploy
  R->>T: tsx prisma/seed.ts
  R->>T: vitest run --no-file-parallelism
  T-->>R: 测试结果
  R->>PG: DROP DATABASE（finally）
  R->>R: 删除 lock
```

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L21-L46), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L137-L165), [isolated-http-test.lib.mjs](scripts/isolated-http-test.lib.mjs#L69-L94)

临时库名统一由 `createIsolatedDatabaseName` 生成，正则限定为 `daodao_test_run_[a-z0-9][a-z0-9-]{2,63}`。创建数据库时先查 `pg_database`，确认不存在才执行 `CREATE DATABASE`；删除前会再次校验目标名，避免脚本被错误参数指向其他库。数据库名本身因此成为安全边界的一部分。

Sources: [isolated-http-test.lib.mjs](scripts/isolated-http-test.lib.mjs#L1-L16), [isolated-http-test.lib.mjs](scripts/isolated-http-test.lib.mjs#L58-L94)

## 数据变更守卫

种子脚本、手工验证种子和测试数据服务在第一次数据库读写前都会调用 `assertTestDataMutationAllowed`。守卫不信任“测试环境”标签本身，而是同时检查 `NODE_ENV`、`ALLOW_TEST_DATA_MUTATION` 和 `DATABASE_URL` 数据库名。例如 `production`、`TRUE`、`daodao_dev`、普通 `daodao_test` 都会在访问数据库前被拒绝。

```mermaid
flowchart TD
  A[测试数据写入入口] --> B{NODE_ENV 是 dev/test?}
  B -- 否 --> R1[拒绝]
  B -- 是 --> C{ALLOW_TEST_DATA_MUTATION 精确等于 true?}
  C -- 否 --> R2[拒绝]
  C -- 是 --> D{库名匹配 *_test_run_*?}
  D -- 否 --> R3[拒绝]
  D -- 是 --> E[允许写入临时测试库]
```

Sources: [test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29), [test-data-mutation-guard.test.ts](backend/tests/test-data-mutation-guard.test.ts#L23-L70)

| 检查项 | 合法值 | 典型拒绝原因 |
|---|---|---|
| `NODE_ENV` | `development` 或 `test` | 生产环境执行种子 |
| `ALLOW_TEST_DATA_MUTATION` | 精确字符串 `true` | `TRUE`、`false`、缺失 |
| `DATABASE_URL` 库名 | 匹配 `*_test_run_*` | 指向 `daodao_dev`、`daodao_test`、`production` |
| 编排源库 | 本地 `*_dev` / `*_development` | 远程开发库或非开发命名 |

Sources: [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L12-L14), [scripts/test-data-mutation-guard.test.mjs](scripts/test-data-mutation-guard.test.mjs#L65-L84), [scripts/test-data-mutation-guard.test.mjs](scripts/test-data-mutation-guard.test.mjs#L108-L117)

## 种子数据与串行执行

`prisma/seed.ts` 在创建 PrismaClient 前先执行守卫。种子过程会查询 `public` schema 下的表，跳过 `_prisma_migrations`，再对业务表执行 `TRUNCATE ... RESTART IDENTITY CASCADE`，之后通过 upsert 建立角色权限和账号。这保证临时库即使已经存在表结构，也会回到可预期的基线。`manual-verification-seed.ts` 同样在初始化 Prisma 前引用并执行守卫。

Sources: [seed.ts](backend/prisma/seed.ts#L8-L9), [seed.ts](backend/prisma/seed.ts#L31-L49), [manual-verification-seed.ts](backend/prisma/manual-verification-seed.ts#L5-L9)

合约测试共享同一个已 seed 数据库，因此 `vitest.config.ts` 将 `fileParallelism` 设为 `false`、使用单 fork；编排命令还会追加 `--no-file-parallelism`。这是数据库隔离之外的测试隔离：文件串行执行，避免多个测试文件在同一临时库中制造订单、库存或结算互相干扰。

Sources: [vitest.config.ts](backend/vitest.config.ts#L6-L16), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L120-L134)

## 如何运行

日常写入型后端测试只需要一个本地开发数据库和正确的 `.env`，无需手动维护测试库。根目录脚本负责创建、迁移、种子、测试和清理。

| 命令 | 行为 |
|---|---|
| `npm --prefix backend test` | 后端标准入口：临时库 + `migrate deploy` + seed + Vitest |
| `npm --prefix backend test:watch` | 同一个隔离编排器进入 watch 模式 |
| `npm run test:isolated-http` | 临时库 + 隔离后端 + 隔离 OSS + 跨端真实 API 测试 |
| `npm test` | 聚合后端、admin、mobile、miniprogram 和 isolated HTTP 测试 |
| `npm run db:reset:test-data` | 旧式手动重置入口，已退役并主动报错 |

Sources: [backend/package.json](backend/package.json#L12-L14), [package.json](package.json#L18-L20), [package.json](package.json#L29-L30), [reset-test-database.mjs](scripts/reset-test-database.mjs#L1)

## CI 与跨端验证

`quality-gate.yml` 启动一个 `postgres:16-alpine` 服务，初始库为 `daodao_dev`，然后把 `TEST_DATABASE_URL` 显式设为空字符串。后端测试通过 `npm --prefix backend test` 执行，因此 CI 和本地走同一个临时库派生逻辑。`TEST_DATABASE_URL` 为空时，`setup.ts` 不会用空字符串覆盖派生出的 `DATABASE_URL`。

Sources: [quality-gate.yml](.github/workflows/quality-gate.yml#L19-L43), [quality-gate.yml](.github/workflows/quality-gate.yml#L78-L82), [setup.ts](backend/tests/setup.ts#L10-L13)

隔离 HTTP 测试在 `withTemporaryDatabase` 内启动真实后端，使用非 3001 的随机端口，并通过 `ready/identity` 校验后端当前连接的库名与临时库一致。它还会启动内存 OSS stub，再按需运行 admin E2E、miniprogram contract 和 mobile real API smoke。这样跨端测试不仅验证 HTTP 行为，也验证“端到端请求确实落在本次隔离数据库”这一前提。

Sources: [run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L28-L58), [run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L219-L240), [run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L258-L285)

## 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `test data mutation requires a uniquely named *_test_run_* database` | 种子脚本或测试服务指向非临时库 | 使用 `npm --prefix backend test`，不要直跑 seed 到 `daodao_dev` |
| `backend test database is already in use` | 同名临时库锁未释放或有并发测试 | 等待退出并检查系统临时目录；避免同时启动多个 backend test |
| `legacy reset command is retired` | 调用了旧 reset 脚本 | 改用临时库编排器；旧命令不会连接外部数据库 |
| `backend tests require an explicit TEST_DATABASE_URL or a local development DATABASE_URL` | 源库不是本地 `*_dev` | 先 `npm run docker:up`，再确认 `DATABASE_URL` 指向 `localhost` 的 `daodao_dev` |
| 纯计算单测误连数据库 | 单测进入默认 setup | 纯计算测试使用不加载数据库的独立配置，例如 daily unit config |

Sources: [scripts/test-data-mutation-guard.test.mjs](scripts/test-data-mutation-guard.test.mjs#L138-L142), [run-backend-tests.mjs](scripts/run-backend-tests.mjs#L150-L151), [backend/vitest.daily-unit.config.ts](backend/vitest.daily-unit.config.ts#L3-L4)

## 下一步

建议先按 [本地环境与工具链](3-ben-di-huan-jing-yu-gong-ju-lian) 确认 PostgreSQL 和 `.env`，再回本文用 `npm --prefix backend test` 验证隔离流程。常用验证组合见 [常用开发与验证命令](5-chang-yong-kai-fa-yu-yan-zheng-ming-ling)；完整测试分层、覆盖率和验收门禁见 [测试体系与验收门禁](24-ce-shi-ti-xi-yu-yan-shou-men-jin)。