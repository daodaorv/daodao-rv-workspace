本页面向中级开发者，说明在这个四端仓库里"一次改动到底要过哪些关、每个关卡的阈值从哪里来、失败时看什么证据"。范围收拢在**验证基线与门禁机制**这一面：本地三命令基线、PR 质量门禁、生产发布前的复验门禁，以及支撑它们的隔离库策略与测试数据基线。测试用例本身如何分层、契约测试怎么组织，属于 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)；完整签发与部署流水线属于 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)。本页只讲"门禁如何阻断、基线如何冻结"。

Sources: [AGENTS.md](AGENTS.md#L44-L54)，[README.md](README.md#L29-L36)

## 一、三层验证体系总览

这个仓库的验证不是单一命令，而是三层依次收紧的门禁：开发者在本地先用三条命令自证，推 PR 后由 GitHub Actions 的四端质量门禁复验，合并进 `main` 后再由生产发布工作流做最后一次发布前复验。三层共享同一套命令入口（`lint` / `typecheck` / `test`），差别在于运行环境、覆盖率证据和归档方式。

Sources: [AGENTS.md](AGENTS.md#L44-L54)，[.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L1-L6)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L1-L15)

```mermaid
flowchart TB
    subgraph L1["第一层 · 本地基线（开发者自证）"]
        A1["npm run lint<br/>车辆类型同步 + 真实 ESLint + 移动端结构检查"]
        A2["npm run typecheck<br/>backend / admin-console / mobile-admin"]
        A3["npm test<br/>四端串行测试"]
    end
    subgraph L2["第二层 · PR 质量门禁（pull_request）"]
        B1["quality-gate.yml<br/>四端测试 + 覆盖率 + 构建 + 依赖审计"]
        B2["unified-reception-test.yml<br/>按路径触发的统一接待快速门禁"]
    end
    subgraph L3["第三层 · 生产发布门禁（push main）"]
        C1["deploy-production.yml<br/>复验 + 打包 + 部署 + 回滚脚本"]
    end
    DEV([开发者改动]) --> L1
    L1 -->|推送 / 开 PR| L2
    L2 -->|合并到 main| L3
    L3 --> PROD([生产环境])
```

三层的职责边界可以用一张对比表锁定。理解这张表的关键是：**PR 门禁用隔离的 CI 数据库，绝不复用本地业务库**；生产门禁则额外承担打包与部署，验证只是它的前置步骤之一。

| 层级 | 触发时机 | 命令入口 | 核心作用 | 证据归档 |
|---|---|---|---|---|
| 本地基线 | 开发者提交前手动执行 | `npm run lint` / `typecheck` / `test` | 快速自证，失败即改 | 本地终端 / 日志文件 |
| PR 门禁 | `pull_request` 与 `push main` | `quality-gate.yml` 内串联四端命令 | 阻断不合规改动合并 | `quality-evidence-<sha>` 制品 |
| 快速门禁 | 命中统一接待相关路径时 | `npm run check:reception` | 对高频改动域做窄而快的验证 | 该 workflow 的运行日志 |
| 生产门禁 | `push main` 或手动 `workflow_dispatch` | `deploy-production.yml` | 发布前复验并部署 | 发布包 + `SHA256SUMS` |

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L3-L6)，[.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L4-L27)，[.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L79-L80)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L3-L13)

## 二、本地验证基线：三条命令

仓库在 `AGENTS.md` 与 `README.md` 中把默认验证固定为三条命令，这是所有门禁的共同入口。三条命令分别对应**代码质量、类型正确性、行为正确性**三个正交维度，彼此不替代：lint 不是类型检查，typecheck 不跑行为，测试不检查代码风格。

Sources: [AGENTS.md](AGENTS.md#L44-L54)，[README.md](README.md#L29-L36)

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
npm test
```

这三条是在 Windows 工作副本下的默认入口；由于 `package.json` 把子命令前缀到四端目录，根目录执行即可覆盖全部工程。下表给出每条命令在 `package.json` 里的展开关系，这是排查"为什么本地过了 CI 却挂"时的第一手依据。

Sources: [package.json](package.json#L21-L25)

| 命令 | 展开内容 | 覆盖范围 |
|---|---|---|
| `npm run lint` | `check:vehicle-types` → `lint:code` → `mobile-admin lint` | 四端 + 脚本目录 |
| `npm run typecheck` | `backend` → `admin-console` → `mobile-admin` 各自 `typecheck` | 三端 TS 静态检查 |
| `npm test` | `backend` → `admin-console` → `mobile-admin` → `miniprogram` 测试 | 四端 |

Sources: [package.json](package.json#L21-L25)

仓库还提供一个更重的聚合入口 `npm run check:full`，它把 lint、typecheck、全量测试和 PC 管理端生产构建串在一起。这个入口适合在合并前或发布前完整跑一遍，不适合每次小改动都执行——生产构建会显著拉长时间。

Sources: [package.json](package.json#L6)

## 三、静态门禁：真实 ESLint 与存量警告基线

`lint` 的核心早已不是"跑一遍类型检查"，而是**真正的 ESLint 规则引擎**。根级的 `npm run lint:code` 指向 `scripts/check-code-quality.mjs`，它直接调用 `node_modules/eslint/bin/eslint.js`，对 `backend/src`、`admin-console/src`、`miniprogram`、`mobile-admin`、`scripts` 五个目录做全量静态分析，并以 JSON 格式读取结果。

Sources: [package.json](package.json#L21-L22)，[scripts/check-code-quality.mjs](scripts/check-code-quality.mjs#L4-L12)

规则集在 flat config `eslint.config.mjs` 中集中定义。它启用了 `@eslint/js` 推荐规则，并叠加了几条高价值规则：`no-debugger` 与 `no-eval` 为 `error`，`eqeqeq` 为 `warn`，而 `@typescript-eslint/no-unused-vars` 为 `warn`（`_` 前缀可豁免）。Vue 单文件组件额外启用 `vue/no-dupe-keys`、`vue/no-use-v-if-with-v-for`、`vue/no-parsing-error` 三条例外规则。

Sources: [eslint.config.mjs](eslint.config.mjs#L46-L90)

```mermaid
flowchart TD
    START([npm run lint:code]) --> RUN["eslint 扫描<br/>backend/src · admin-console/src<br/>miniprogram · mobile-admin · scripts"]
    RUN --> PARSE["解析 JSON 报告"]
    PARSE --> ERR{"存在 severity=2 的错误？"}
    ERR -->|是| BLOCK["打印错误并计入阻断项"]
    ERR -->|否| WARN{"某条警告数<br/>> 基线计数？"}
    WARN -->|是| BLOCK
    WARN -->|否| EXP{"今天 >= expires<br/>且仍有存量警告？"}
    EXP -->|是| BLOCK
    EXP -->|否| PASS([退出码 0])
    BLOCK --> FAIL([退出码 1])
```

**存量警告基线**是这套门禁最精巧的部分。`config/eslint-warning-baseline.json` 以"文件 + 规则 + 消息"三元组为键、以计数为值，冻结了历史上已存在的警告。基线文件的 `policy` 字段写得非常明确："既有警告只允许减少；新增同类或新增文件警告阻断。到期必须清理或逐项复核，不整体延期。"对应 `expires` 字段为 `2026-12-01`。

Sources: [config/eslint-warning-baseline.json](config/eslint-warning-baseline.json#L2-L6)

`check-code-quality.mjs` 据此执行三重判定：任何 `severity=2` 的错误直接阻断；某条警告的实际计数若超过基线计数，则视为"新增警告"并阻断；若当前日期已过 `expires` 且仍存在任何警告，同样阻断并要求逐项清理。这样既允许存量债务存在，又用"只减不增 + 到期归零"两条约束逼着团队偿还技术债。

Sources: [scripts/check-code-quality.mjs](scripts/check-code-quality.mjs#L20-L40)

需要区分的是：这套门禁并不追求"零警告"，而追求"警告集合不扩张"。因此修复存量警告是加分项而非必需项，但只要引入一条同类新警告——例如在新文件里多写一个未使用的导入——就会立刻让门禁变红。落地该机制的过程记录在评估附件的"整改执行验证记录"中，其中记录了根 lint 从 89 条存量警告逐批递减的过程。

Sources: [scripts/check-code-quality.mjs](scripts/check-code-quality.mjs#L29-L38)，[outputs/codebase-assessment-20261001/整改执行验证记录.md](outputs/codebase-assessment-20261001/整改执行验证记录.md#L142-L150)

## 四、类型门禁与跨端类型同步

`npm run typecheck` 在三个端各自执行 TS 静态检查：`backend` 用 `tsc --noEmit`，`admin-console` 用 `vue-tsc --noEmit`，`mobile-admin` 走 `validate-scaffold.mjs typecheck`。三条彼此独立，任何一端失败都会让根命令失败。

Sources: [package.json](package.json#L24)，[backend/package.json](backend/package.json#L10)，[admin-console/package.json](admin-console/package.json#L10)

类型门禁里还嵌着一条**跨端一致性检查**，它挂在 `lint` 而非 `typecheck` 上：`check:vehicle-types` 执行 `sync-vehicle-types.mjs --check`。这个脚本以 `miniprogram/types/vehicle-types.ts` 为唯一事实源，要求 `backend`、`admin-console`、`mobile-admin` 三处派生产物与其逐字节一致，否则抛出"房车类型未同步"错误。换言之，车辆类型字典的跨端漂移会被门禁直接拦住，必须先运行 `npm run sync:vehicle-types` 重新同步。

Sources: [package.json](package.json#L21)，[scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L6-L27)

这个"`--check` 校验 + 独立 `sync` 命令"的模式值得记住：凡是跨端共享、必须完全一致的常量或类型，都应当有一个事实源和一个校验入口，让漂移在 CI 里显形，而不是靠人工记得同步。

Sources: [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L14-L23)

## 五、覆盖率门禁：高风险逻辑

PC 管理端的覆盖率门禁是三层里唯一带百分比阈值的硬门禁。入口是 `npm --prefix admin-console run test:coverage`，它先执行 `vitest run --coverage`，再串一个 `check-admin-coverage.mjs` 做阈值判定。

Sources: [admin-console/package.json](admin-console/package.json#L11)，[scripts/check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L4-L9)

覆盖率报告本身由 `admin-console/vitest.config.ts` 定义：使用 v8 provider，输出 text / json-summary / html 三类报告到 `./coverage`，`include` 覆盖全部 `src/**/*.{ts,vue}`，仅排除 `.d.ts` 与 `generated` 目录。这意味着**未被测试导入的源文件也进分母**，不能靠缩小 `include` 来把百分比"做绿"。

Sources: [admin-console/vitest.config.ts](admin-console/vitest.config.ts#L16-L22)

门禁没有对"全源码"一刀切，而是把高风险域单列出来单独卡阈值。`coverage-summary.mjs` 用正则把覆盖报告切分成六组高风险域：`finance`、`aftersale`、`orders`、`vehicles`、`session`、`contractsAndSystem`；判定函数默认阈值为**行覆盖 60%、分支覆盖 40%**，并要求每一组都必须有可执行源码覆盖证据（即该组不能是空集）。

Sources: [scripts/lib/coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L11-L23)，[scripts/lib/coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L25-L33)

| 作用域名 | 匹配范围 | 阈值 |
|---|---|---|
| `finance` | `src/modules/finance/**` + `api/finance`、`api/cooperation-finance` | 行 60% / 分支 40% |
| `aftersale` | `src/modules/aftersale/**` + `api/aftersale` | 行 60% / 分支 40% |
| `orders` | `src/modules/orders/**` + `api/orders`、`api/sales-orders` | 行 60% / 分支 40% |
| `vehicles` | `src/modules/vehicles/**` + `api/vehicles` | 行 60% / 分支 40% |
| `session` | `api/http`、`api/auth`、`stores/auth`、`stores/session`、`router/permission` | 行 60% / 分支 40% |
| `contractsAndSystem` | `src/modules/system/**` + `api/system` | 行 60% / 分支 40% |

Sources: [scripts/lib/coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L11-L18)，[scripts/check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L10)

这里有一条**明确的边界声明**：门禁覆盖的是各高风险域的 TS 逻辑与 API 层，**不包含 Vue 页面组件**。页面必须另行通过组件测试与端到端验收，覆盖率逻辑门禁通过不等于页面正确。检查脚本会把结果写入 `admin-console/coverage/core-logic-summary.json`，同时打印每个作用域的行/分支覆盖与文件数，失败时逐条列出未达标的作用域。

Sources: [scripts/check-admin-coverage.mjs](scripts/check-admin-coverage.mjs#L10-L19)，[docs/development-environment.md](docs/development-environment.md#L18-L19)

```mermaid
flowchart LR
    SCOPE["高风险域切片<br/>finance / aftersale / orders<br/>vehicles / session / contractsAndSystem"] --> C1{"行覆盖 >= 60%？"}
    C1 -->|否| FAIL["记录失败并退出码 1"]
    C1 -->|是| C2{"分支覆盖 >= 40%？"}
    C2 -->|否| FAIL
    C2 -->|是| OK["该作用域通过"]
    OK --> ALL{"所有作用域都通过？"}
    ALL -->|是| PASS([门禁通过])
    ALL -->|否| FAIL
```

## 六、测试隔离与测试数据基线

后端测试是全仓库风险最高的门禁，因为它会写数据库。为此，后端测试入口 `backend` 的 `test` 脚本并不直接跑 vitest，而是走 `scripts/run-backend-tests.mjs` 这个包装器；它负责解析数据库地址、加互斥锁、确保测试库存在、迁移、seed、再执行测试。

Sources: [backend/package.json](backend/package.json#L11)，[scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L134-L158)

**测试库派生规则**是第一道保护。包装器要求显式提供 `TEST_DATABASE_URL`，否则从 `DATABASE_URL` 派生，但派生有两个硬条件：数据库主机必须是 `localhost` / `127.0.0.1` / `[::1]` 本地地址，且数据库名必须以 `_dev` 或 `_development` 结尾，派生时只把后缀替换为 `_test`。任何指向远程主机或非开发库名的情况都会直接抛错，避免误连业务库。

Sources: [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L14-L36)，[scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L38-L50)

**写入守卫**是第二道保护。`assertTestDataMutationAllowed` 在做任何写操作前三项同时校验：`NODE_ENV` 必须是 `development` 或 `test`；`ALLOW_TEST_DATA_MUTATION` 必须是字符串 `'true'`；`DATABASE_URL` 解析出的数据库名必须以 `_test` 结尾。这个守卫被包装器、测试库重建脚本和 `backend/tests/setup.ts` 共同调用，是"绝不在非测试库上写数据"的单点闸。

Sources: [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L30)，[backend/tests/setup.ts](backend/tests/setup.ts#L1-L14)

**并发互斥锁**是第三道保护。包装器在系统临时目录创建以测试库名命名的锁目录，同名锁已存在时直接报"database is already in use"并退出，测试结束时在 `finally` 中删除锁。这防止同一台机器上两个后端套件同时跑、互相污染 seed 与清理记录。

Sources: [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L145-L158)

后端 vitest 配置本身也强制串行：`fileParallelism: false` 且 `poolOptions.forks.singleFork: true`，因为契约测试共用一个已 seed 的数据库，文件并行会互相踩数据。配置里的注释直接写明了这一点。

Sources: [backend/vitest.config.ts](backend/vitest.config.ts#L9-L16)

```mermaid
flowchart TD
    START([npm --prefix backend test]) --> ENV["解析测试库地址<br/>TEST_DATABASE_URL 或 _dev→_test 派生"]
    ENV --> GUARD{"写入守卫通过？<br/>NODE_ENV + ALLOW_TEST_DATA_MUTATION + *_test"}
    GUARD -->|否| ABORT([拒绝执行])
    GUARD -->|是| LOCK{"获取测试库锁？"}
    LOCK -->|锁已存在| BUSY([报数据库占用并退出])
    LOCK -->|成功| ENSURE["确保测试库存在"]
    ENSURE --> MIG["prisma migrate deploy"]
    MIG --> SEED["执行 seed"]
    SEED --> TEST["vitest run（串行）"]
    TEST --> REL([释放锁])
```

测试**数据基线**分两层。`backend/prisma/seed.ts` 是基础 seed，承担自动化测试基线、最小业务闭环和固定 ID 资源（如 `store_hz_001`、`vehicle_001`）；`backend/prisma/manual-verification-seed.ts` 是人工验收 seed，为四端手工验收准备带标记的业务样例。两层数据都通过 `npm run db:reset:test-data` 一键重建，该命令按顺序执行启动 postgres、`prisma generate`、`migrate reset --force`、基础 seed、人工验收 seed。

Sources: [scripts/reset-test-database.mjs](scripts/reset-test-database.mjs#L16-L23)，[docs/测试数据初始化与验收清单.md](docs/测试数据初始化与验收清单.md#L47-L62)

人工验收数据有统一的**可识别标记规范**：主键或业务 ID 用 `test_` 前缀，编号用 `TEST-` 前缀，可见名称用 `[TEST] ` 前缀。筛查时可只检索这三类标记即可定位人工验收数据，而不会误触承担自动化基线职责的固定基础 seed。

Sources: [docs/测试数据初始化与验收清单.md](docs/测试数据初始化与验收清单.md#L63-L77)

数据正确性本身也有一条独立门禁：`npm run test-data:verify`（`scripts/test-data-verification.mjs`）会用三个真实账号登录（`13800000000` 客户、`13900000000` 管理员、`13700000000` 移动管理员），分别请求客户订单、财务经营报表、库存日历、运营工作台、现场任务接口，任何一处返回空数据即抛错。它检查的是**测试数据是否已正确装载到运行库**，而不是代码逻辑。

Sources: [scripts/test-data-verification.mjs](scripts/test-data-verification.mjs#L25-L58)，[package.json](package.json#L19)

## 七、PR 质量门禁工作流

PR 门禁的主工作流是 `.github/workflows/quality-gate.yml`，在 `pull_request` 和 `push main` 时触发，权限收紧为 `contents: read`，并通过 `concurrency` 对同一 ref 上的运行做 `cancel-in-progress`，避免旧提交的构建占用额度。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L3-L13)

工作流自带一个 `postgres:16-alpine` service 容器，凭据仅用于 CI 临时库（`ci_ephemeral_only` / `daodaorv_ci_test`），并通过 `--health-cmd` 健康检查确保数据库就绪后才开始。环境变量层面显式打开 `ALLOW_TEST_DATA_MUTATION=true` 与若干业务开关，让 CI 运行在真实功能开关组合下，而不是依赖开发默认值"变绿"。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L15-L43)

工作流的步骤按依赖顺序串联，每一步失败都会阻断后续：

| 步骤 | 命令 | 说明 |
|---|---|---|
| Install dependencies | 五个 `npm ci` + `prisma generate` | 安装根与四端依赖并生成 Prisma Client |
| Static checks | `npm run lint` + `npm run typecheck` | 与本地基线一致 |
| Dependency audit baseline | 四端 `npm audit --omit=dev --json` | 收集生产依赖审计报告（不阻断） |
| Backend tests | `prisma:deploy` + `prisma:seed` + backend test | 迁移、seed、测试，日志 `tee` 落盘 |
| Admin console tests and build | `test:coverage` + `build` | 覆盖率门禁 + 生产构建 |
| Start backend for real API checks | 启动后端并轮询 `/ready` | 为真实 API 测试准备活体后端 |
| Mobile and miniprogram tests | `MOBILE_ADMIN_REQUIRE_REAL_API=1` / `MINIPROGRAM_REQUIRE_REAL_API=1` | 强制真实 API 模式测试 |
| Build H5 clients | 两端 `build:h5` | H5 构建验证 |

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L56-L113)

这些步骤用 `set -o pipefail` 与 `tee` 组合，保证管道中任一命令失败都能被捕获，同时把日志留到 `/tmp`。启动后端时用 `nohup` 拉起 `tsx src/index.ts`，再以最多 30 次、每次 1 秒的循环轮询 `http://127.0.0.1:3001/ready`，超过则打印日志并失败。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L77-L101)

最关键的取证设计是最后一步"Archive verification evidence"，它带 `if: always()`，即无论前序步骤成败都会归档证据制品。归档范围覆盖 PC 覆盖率目录、测试结果目录，以及所有后端/四端测试与构建日志、四份依赖审计 JSON。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L114-L137)

除主工作流外，还有一个按路径触发的窄门禁 `unified-reception-test.yml`。它只在改动命中统一接待相关路径时触发（`admin-console/src/api/**`、`customer-service` 模块、后端路由、相关服务与测试文件、各级 `package-lock.json` 等），只安装 `backend` 与 `admin-console` 依赖，然后执行 `npm run check:reception`。

Sources: [.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L4-L27)，[.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L73-L80)

`check:reception` 是一条**针对单一业务域的高度定制命令**，它串起后端与 PC 的 typecheck，再精确指定后端五个契约测试文件与 PC 的五个统一接待测试文件。这体现了一种模式：对高频、跨端、易回归的业务域，用路径过滤 + 定向测试做一道又快又准的专用门禁，而不必每次都跑全量。

Sources: [package.json](package.json#L8)

PR 门禁的**人类可读契约**由 PR 模板承载。`.github/pull_request_template.md` 要求填写三组信息：变更内容（业务目标及涉及端、金额/权限/状态/快照影响、schema/migration 及数据转换）、验证证据（源码版本和命令、自动化及浏览器/真机结果、未验证事项及第三方边界）、文档与回滚（结果文档与模块 CHANGELOG 版本、历史依赖保留原因、回滚步骤与数据恢复边界）。

Sources: [.github/pull_request_template.md](.github/pull_request_template.md#L1-L18)

## 八、生产发布门禁

生产发布门禁是 `.github/workflows/deploy-production.yml`，只在 `push main` 或手动 `workflow_dispatch`（需输入 `deploy-production` 确认）时运行，并通过 `environment: production` 绑定生产环境。它比 PR 门禁多出三件事：在 CI 里验证回滚/恢复脚本、组装带校验和的发布包、实际部署。

Sources: [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L3-L13)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L23-L24)

发布前复验部分与 PR 门禁高度重叠：先跑 `deploy/test-server-release.py` 与 `node --test deploy/test-wechat-nginx-route.mjs` 验证发布失败恢复与 Nginx 路由逻辑（这步不需要生产访问权限），再安装依赖、执行 `npm run lint` / `npm run typecheck` / 四端测试与构建。完成后把 PC 产物、后端 tar 包、两端 H5 产物拼成 release，生成 `SHA256SUMS` 校验和。

Sources: [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L42-L46)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L84-L89)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L126-L140)

需要明确一条边界：**本地工作区通过三条命令，不等于生产验收完成**。评估附件里反复强调，真实的浏览器挂载、微信开发者工具、真机、第三方支付/君子签、远端 required checks 和生产 `/api/ready`，都需要单独验收，不能以本地绿当作生产绿。远端 required check 与 review 规则需要另行授权配置，YAML 落盘不代表门禁已强制生效。

Sources: [outputs/codebase-assessment-20261001/整改执行验证记录.md](outputs/codebase-assessment-20261001/整改执行验证记录.md#L158-L166)，[outputs/codebase-assessment-20261001/叨叨房车评估复核与整改实施方案.md](outputs/codebase-assessment-20261001/叨叨房车评估复核与整改实施方案.md#L120-L128)

发布门禁的完整流程、宝塔部署与回滚细节，见 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)。

Sources: [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L142-L153)

## 九、常见问题排查

门禁相关的坑集中在"环境不满足守卫条件、命令跑错目录、阈值误判"三类。下表给出症状、原因与处理，均可从脚本与配置直接验证。

| 症状 | 原因 | 处理 |
|---|---|---|
| 后端测试报"test data mutation requires…" | 未设 `NODE_ENV`/`ALLOW_TEST_DATA_MUTATION` 或库名不以 `_test` 结尾 | 用 `npm test` 入口，或补齐三个守卫条件 |
| 后端测试报"database is already in use" | 同库已有另一套后端测试在跑（锁目录未释放） | 等待或结束占用进程；锁在系统临时目录下 |
| `lint` 报"房车类型未同步" | 修改了 `miniprogram/types/vehicle-types.ts` 未同步派生文件 | 运行 `npm run sync:vehicle-types` |
| `lint` 报"新增警告 … (N > M)" | 引入的警告超过基线计数 | 消除新警告，或按规范逐项复核后更新基线 |
| 覆盖率门禁"缺少可执行源码覆盖证据" | 某高风险域切片为空或无测试导入 | 补该域测试，不要缩小 `include` |
| `typecheck` 全绿但 `lint` 变红 | 两者职责不同（ESLint 规则 vs 类型检查） | 单独跑 `npm run lint` 定位规则违规 |
| 想确认本地门禁与 CI 是否一致 | 需要对照工作流命令 | 用 `npm run check:full` 复现，见本页第二、七节 |

Sources: [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L30)，[scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L145-L146)，[scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L20-L23)，[scripts/check-code-quality.mjs](scripts/check-code-quality.mjs#L29-L33)，[scripts/lib/coverage-summary.mjs](scripts/lib/coverage-summary.mjs#L28)

环境前置工具本身还有一条就绪检查：`npm run toolchain:readiness` 会探测 Docker CLI、Docker Compose（Windows 下还包括 HBuilderX 与微信开发者工具 CLI 路径）是否就绪。门禁失败若源于工具链缺失，先跑这条命令排除环境因素。

Sources: [scripts/toolchain-readiness.mjs](scripts/toolchain-readiness.mjs#L24-L60)，[docs/development-environment.md](docs/development-environment.md#L7-L11)

## 十、下一步阅读

本页建立了"改完要过哪些关、阈值从哪来、证据怎么留"的操作基线。理解门禁之后，建议接着看 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie) 厘清各端职责，再进入 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi) 了解这些门禁背后测试的具体组织方式。若要回到验证前的准备，可回顾 [本地开发环境与四端启动](3-ben-di-kai-fa-huan-jing-yu-si-duan-qi-dong)；若要理解门禁的运行环境，看 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing)；若要理解发布链路，看 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)。
