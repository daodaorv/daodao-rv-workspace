本页聚焦叨叨房车工作区的**容器化边界**与**本地一键复现机制**：Docker 只承载后端与 PostgreSQL 两个有状态服务，四端前端（PC、小程序、移动管理端、H5）全部在宿主机运行；整套仓库通过根级 npm 脚本、环境变量约定与测试数据变更护栏，把「物理机、操作系统、开发者的私人凭证」这些不可控变量压缩到最低，从而让「本地能跑通」与「CI 能跑通」共享同一套确定性前提。理解本页后，建议继续阅读 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng) 了解同一套镜像如何进入宝塔生产环境，以及 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi) 了解复现基线如何被测试用例固化。

Sources: [docker-compose.yml](docker-compose.yml#L1-L78), [docs/development-environment.md](docs/development-environment.md#L1-L8)

## 容器化边界：为什么只有 postgres 与 backend

本项目的 Docker 化采取了**最小化容器化**策略。根 `docker-compose.yml` 只声明两个服务：`postgres`（`postgres:16-alpine` 官方镜像）与 `backend`（自建镜像）。前端三端与小程序之所以不进入容器，是因为它们依赖 HBuilderX 与微信开发者工具 CLI 这类**桌面工具链**，无法在无头容器中稳定复现编译产物，因此它们的产物生成被明确排除在本地服务状态判断之外。

`backend` 服务通过 `build.args.BASE_IMAGE` 引用一个**预构建的基础镜像**，而非直接从公共 `node:24-alpine` 拉取；这一间接层是为生产环境的离线/加速构建准备的。容器内的端口固定为 `3001`，并按 `depends_on` 的 `service_healthy` 条件等待 PostgreSQL 健康检查通过后才启动，从而消除了「数据库未就绪导致迁移失败」的经典竞态。

| 服务 | 镜像来源 | 容器内端口 | 进入容器的方式 | 持久化方式 |
|------|---------|-----------|---------------|-----------|
| postgres | `postgres:16-alpine` 官方 | 5432 | 官方镜像 | 命名卷 `daodao-postgres-data` |
| backend | 自建，基于 `daodao-backend-base:24-alpine` | 3001 | `Dockerfile` 多阶段构建 | 四个独立命名卷（见下节） |

Sources: [docker-compose.yml](docker-compose.yml#L1-L78), [backend/Dockerfile.base](backend/Dockerfile.base#L1-L5), [docs/development-environment.md](docs/development-environment.md#L4-L5)

## 后端镜像：分层构建与启动即迁移

后端镜像采用**两层构建**设计。`Dockerfile.base` 只做一件与环境无关的事：在 `node:24-alpine` 上安装 `openssl` 与 `libc6-compat`（Prisma 引擎的运行时依赖）。`Dockerfile` 则基于该基础镜像分层拷贝源码，并通过一组 `npm config set fetch-retry-*` 配置增强网络不稳定时的依赖安装韧性。

镜像的**启动契约**由 `docker-backend-entrypoint.mjs` 定义：容器启动时先执行 `prisma migrate deploy`，只有迁移成功后才 `node dist/src/index.js` 启动服务；任一环节失败即写出明确诊断并让进程以非零码退出，绝不在未完成迁移的情况下对外提供流量。这一「**启动即迁移**」模式保证了镜像与数据库 schema 的一致性，也是本地与生产共享的同一入口逻辑。

`backend/.dockerignore` 排除了 `node_modules`、`dist`、`coverage`、`.env` 与 `storage`，确保构建上下文最小且**凭证与上传文件绝不进入镜像层**。

Sources: [backend/Dockerfile](backend/Dockerfile#L1-L27), [backend/Dockerfile.base](backend/Dockerfile.base#L1-L5), [backend/docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L1-L22), [backend/.dockerignore](backend/.dockerignore#L1-L6)

## 持久化卷与私有介质的可复现性

本项目的持久化设计有一个关键约束：**私有证据与数据库必须同步备份**。`docker-compose.yml` 为后端声明了四个命名卷，分别挂载上传目录与三类私有存储（电子合同、车况验收、合作财务）。其中三个私有卷的设计意图在开发文档中被明确说明——若仅重建容器而不保留这些卷，已签署的合同 PDF、车况验收照片等业务证据将丢失，且无法从数据库恢复。

```mermaid
flowchart LR
  subgraph 数据库["PostgreSQL 容器"]
    PG[(daodao-postgres-data)]
  end
  subgraph 后端容器["backend 容器"]
    SRC["/app/storage/..."]
  end
  SRC --> V1[daodao-backend-uploads]
  SRC --> V2[daodao-contract-private]
  SRC --> V3[daodao-acceptance-private]
  SRC --> V4[daodao-cooperation-finance-private]
  PG -. 必须与私有卷同步备份 .-> V2
  PG -. 必须与私有卷同步备份 .-> V3
  PG -. 必须与私有卷同步备份 .-> V4
```

可选支付场景则通过**叠加 Compose** 实现，而非污染主配置：`docker-compose.payment.yml` 以 overlay 形式把宿主机密钥目录 `PAYMENT_KEYS_DIR` 只读挂载到 `/run/payment-keys`，并注入微信/支付宝的密钥路径环境变量。密钥本体永远留在宿主机，不进镜像也不进仓库——`.gitignore` 中专门列有 `backend/storage/payment-keys/` 一行以作兜底。

Sources: [docker-compose.yml](docker-compose.yml#L54-L78), [docker-compose.payment.yml](docker-compose.payment.yml#L1-L18), [docs/development-environment.md](docs/development-environment.md#L70-L72), [.gitignore](.gitignore#L1-L36)

## 本地一键启动链路

根 `package.json` 把 Docker 主机的**跨平台差异**封装在脚本层。`docker:up` 是一个复合命令：先用 `docker:prepare` 构建基础镜像（若已存在则跳过），再 `compose up -d --build postgres backend`，最后用 `wait-for-backend.mjs` 轮询 `/ready` 直到后端真正可服务，而不是简单地在 `up` 返回后就宣布完成。

`wait-for-backend.mjs` 轮询的是 `http://127.0.0.1:3001/ready`，而该路由在 `backend/src/routes/health.ts` 中定义为执行 `SELECT 1` 的**数据库存活探针**——只有数据库连通才返回 `status: ready`。这就是为什么「`/ready` 返回 200」在本仓库中被视为比进程存活更强的就绪信号。

```mermaid
flowchart TD
  A["npm run docker:up"] --> B["docker:prepare"]
  B --> C{基础镜像存在?}
  C -- 是 --> D["跳过构建"]
  C -- 否 --> E["构建 daodao-backend-base:24-alpine"]
  D --> F["compose up -d --build postgres backend"]
  E --> F
  F --> G["wait-for-backend.mjs 轮询 /ready"]
  G --> H{SELECT 1 成功?}
  H -- 否 --> G
  H -- 是 --> I["后端就绪 http://127.0.0.1:3001"]
```

除容器模式外，仓库还提供**混合模式**：`start-dev-all.mjs` 只在 Docker 中启动 `postgres`，随后在宿主机上以 `tsx watch` 运行后端源码、以 Vite 运行 PC 管理端。该脚本同样先等待数据库迁移完成（`migrate deploy`）再拉起后端，保持了「迁移先于服务」的不变量。两种模式的取舍见下表。

| 维度 | 容器模式（`docker:up`） | 混合模式（`dev:all`） |
|------|----------------------|---------------------|
| postgres | 容器 | 容器 |
| backend | 容器内运行编译产物 | 宿主机 `tsx watch` 热更新源码 |
| admin-console | 需另行启动 | 随脚本自动启动于 5175 |
| 热更新 | 不适用（需重建镜像） | 后端与 PC 均支持 |
| 适用场景 | 复现生产镜像行为、联调 | 日常后端/前端开发 |

Sources: [package.json](package.json#L1-L40), [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L21), [backend/src/routes/health.ts](backend/src/routes/health.ts#L1-L13), [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39)

## 环境变量：可复现性的配置契约

跨工程公共变量集中在根级 `.env.example`，各端只持有自己相关的子集。根级文件承载数据库、端口、基础镜像名、各端 API 基址与第三方凭证占位符；后端另有 `backend/.env.example` 承载运行时校验变量。这种**分层环境**模式使得「同一份代码 + 同一份 `.env` 模板」即可得到一致的运行时行为，而 `.gitignore` 通过 `.env`、`.env.local`、`.env.*.local` 三条规则确保真实凭证永不入库。

环境变量在进入应用前会经过**严格校验**。`backend/src/config/env.ts` 使用 zod 对 `NODE_ENV`、`PORT`、`DATABASE_URL` 等做类型与默认值约束；`backend/src/config/security.ts` 再叠加一层安全性校验：生产环境强制要求 `JWT_SECRET` 长度 ≥ 32 且不得为已知的开发默认值，同时禁止 `CORS_ALLOWED_ORIGINS` 出现通配符、路径或查询参数。这意味着「配错环境变量」会在**启动阶段而非运行期**以明确错误暴露出来。

| 变量类别 | 代表变量 | 定义位置 | 默认/策略 |
|---------|---------|---------|-----------|
| 数据库 | `POSTGRES_DB`/`DATABASE_URL`/`TEST_DATABASE_URL` | 根 `.env.example`、`backend/.env.example` | 本地默认 `daodao_dev`，测试库 `*_test` |
| 端口 | `BACKEND_PORT`/`POSTGRES_PORT` | 根 `.env.example` | 后端 3001、PG 5432 |
| 基础镜像 | `BACKEND_BASE_IMAGE`/`BACKEND_BASE_IMAGE_SOURCE` | 根 `.env.example` | `daodao-backend-base:24-alpine` ← `node:24-alpine` |
| 业务开关 | `UNIFIED_ACCEPTANCE_ENABLED`/`COOPERATION_MANAGEMENT_ENABLED`/`COMMISSION_MANAGEMENT_ENABLED` | 根 `.env.example` | 默认全部 `false` |
| 安全 | `JWT_SECRET`/`CORS_ALLOWED_ORIGINS` | 根与 backend `.env.example` | 生产被 `security.ts` 强校验 |

Sources: [.env.example](.env.example#L1-L49), [backend/.env.example](backend/.env.example#L1-L50), [backend/src/config/env.ts](backend/src/config/env.ts#L1-L27), [backend/src/config/security.ts](backend/src/config/security.ts#L1-L16)

## 测试数据护栏：让「可复现」不等于「可破坏」

本地可复现性最大的风险是**误伤真实数据**。本项目用一条统一的护栏函数 `assertTestDataMutationAllowed` 将风险封死。该函数要求同时满足三个条件才允许变更测试数据：`NODE_ENV` 为 `development` 或 `test`、`ALLOW_TEST_DATA_MUTATION=true`、且 `DATABASE_URL` 的数据库名以 `_test` 结尾。任一不满足即抛出错误。它同时被数据库重置、后端测试运行器等多处复用。

`reset-test-database.mjs` 是这条护栏的典型应用：它优先把 `DATABASE_URL` 指向 `TEST_DATABASE_URL`，然后执行 `prisma migrate reset --force`、基础 seed 与人工验收 seed。`reset-test-database-command.mjs` 作为命令入口，从根 `.env` 读取配置并显式设置 `ALLOW_TEST_DATA_MUTATION=true`，把「显式授权」这一步做成命令行的一部分。

后端测试运行器 `run-backend-tests.mjs` 进一步把护栏与数据库名推导结合：它从本地 `DATABASE_URL` 推导出 `*_test` 测试库（仅允许 `localhost`/`127.0.0.1` 主机与 `_dev`/`_development` 结尾的库名），并在运行前用**独占锁目录**（`os.tmpdir()` 下的锁）防止两个测试进程争用同一个测试库。测试完成后执行 `migrate deploy` → `seed` → `vitest` 的固定三步，且 `vitest.config.ts` 明确关闭文件级并行（`fileParallelism: false`），因为契约测试共享同一个已 seed 的数据库。

```mermaid
flowchart TD
  A["reset-test-database / run-backend-tests"] --> B["assertTestDataMutationAllowed"]
  B --> C{NODE_ENV ∈ dev/test?}
  C -- 否 --> X["抛错：拒绝变更"]
  C -- 是 --> D{ALLOW_TEST_DATA_MUTATION=true?}
  D -- 否 --> X
  D -- 是 --> E{DATABASE_URL 库名以 _test 结尾?}
  E -- 否 --> X
  E -- 是 --> F["允许：执行 migrate / seed / 测试"]
```

Sources: [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L30), [scripts/reset-test-database.mjs](scripts/reset-test-database.mjs#L1-L24), [scripts/reset-test-database-command.mjs](scripts/reset-test-database-command.mjs#L1-L19), [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L1-L171), [backend/vitest.config.ts](backend/vitest.config.ts#L1-L17)

## 配置复用的库化设计与镜像命名约定

为避免每个脚本重复解析 `.env` 或定位 Docker 可执行文件，仓库把这两件事抽成两个**共享库**。`docker-utils.mjs` 负责在 Windows/macOS 上定位 Docker CLI 与 Compose（先查 `PATH`，再回退到各平台已知安装路径），并统一注入 Docker 的 `bin` 目录到子进程 `PATH`；`docker-backend.lib.mjs` 则提供一个极简的 `.env` 解析器 `parseSimpleEnvSource`，支持引号剥离与行尾注释，供测试运行器、重置脚本与就绪检查共用。这种「**同一解析器服务于本地与 CI**」的做法，本身就是可复现性的一部分——本地读到的行为与流水线读到的行为源自同一段代码。

基础镜像的命名约定同样承载语义：`daodao-backend-base:24-alpine` 中的 `24-alpine` 精确锁定了 Node 版本与 libc 变体。开发文档明确要求**不要把后端默认基镜像改回公共 `node:24-alpine`**，因为该私有基础镜像才是被预构建、被缓存、也被生产 `server-release.sh` 所依赖的构建前置。`docker-prepare-backend-base.mjs` 会对镜像先 `image inspect`，存在即跳过、不存在才从 `BACKEND_BASE_IMAGE_SOURCE` 构建，从而让「首次搭建」与「二次启动」都走同一条幂等路径。

Sources: [scripts/docker-utils.mjs](scripts/docker-utils.mjs#L1-L94), [scripts/docker-backend.lib.mjs](scripts/docker-backend.lib.mjs#L1-L33), [scripts/docker-prepare-backend-base.mjs](scripts/docker-prepare-backend-base.mjs#L1-L26), [docs/development-environment.md](docs/development-environment.md#L118-L122)

## 本地状态自检与工具链就绪检查

「可复现」不仅要求能启动，还要求能**自证状态**。`dev:status`（`scripts/dev-status.mjs`）一次性输出工作区路径、Git 短 SHA、项目版本、后端与 PC 源码最新修改时间、两个服务的 HTTP 状态（访问 `/ready` 与 PC 首页）、数据库容器列表，以及 `prisma migrate status` 的迁移状态，并明确指出小程序/移动端的 HBuilderX 产物不在本检查范围内。这让开发者在任何时刻都能用一条命令判断「我现在跑的是不是我想跑的那份代码」。

`toolchain:readiness`（`scripts/toolchain-readiness.mjs`）则把环境前置项转为可机读的就绪报告：它检测 Docker CLI、Docker Compose 以及 Windows 下的 HBuilderX 与微信开发者工具 CLI 路径，逐项输出 `ready` 或 `blocked`。工具链路径同样支持通过 `HBUILDERX_PATH`/`WECHAT_DEVTOOLS_PATH` 环境变量覆盖，把「机器差异」收敛为「配置项差异」。

| 自检命令 | 脚本 | 检查对象 | 输出含义 |
|---------|------|---------|---------|
| `dev:status` | `dev-status.mjs` | Git SHA、服务 HTTP、迁移状态 | 当前运行代码与数据库状态 |
| `toolchain:readiness` | `toolchain-readiness.mjs` | Docker、Compose、HBuilderX、微信 CLI | 各工具 `ready`/`blocked` |
| `wait-for-backend` | `wait-for-backend.mjs` | `/ready` 探针 | 后端是否真正就绪 |

Sources: [scripts/dev-status.mjs](scripts/dev-status.mjs#L1-L54), [scripts/toolchain-readiness.mjs](scripts/toolchain-readiness.mjs#L1-L60)

## 从本地到 CI 的同构契约

本地可复现性的最终价值在于它与 CI、生产**共享同一套镜像与不变量**。质量门禁与生产发布流水线都使用 `postgres:16-alpine`，并通过与本地一致的 `ALLOW_TEST_DATA_MUTATION=true` + `*_test` 数据库组合来运行测试——护栏逻辑在 CI 中同样生效，防止流水线意外指向真实库。生产发布则复用同一私有基础镜像 `daodaorv-prod-backend:release`，并在 `server-release.sh` 中先对四个私有媒体卷逐一打快照、再执行 `migrate deploy`、最后通过 `/ready`（映射至 `127.0.0.1:3101`）确认 `data.status === 'ready'` 才切换流量。

```mermaid
flowchart LR
  L["本地 docker:up<br/>/ready + *_test 护栏"] --> CI["CI 质量门禁<br/>postgres:16-alpine + 同护栏"]
  CI --> P["生产发布<br/>同一基础镜像 + 卷快照 + /ready"]
```

值得注意的是，本地与生产在**端口映射上刻意不同**：本地后端暴露 `3001`，而生产后端仅映射 `127.0.0.1:3101` 到容器 `3001`，数据库无公网端口。这种「同一容器、不同暴露面」的设计让镜像行为保持一致的同时，把生产面收敛到反向代理之后（详见 `deploy/nginx-routes.conf` 的 `/api/*` 与 `/uploads/` 转发规则）。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L1-L75), [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L22-L45), [deploy/server-release.sh](deploy/server-release.sh#L1-L157), [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L1-L40)

## 小结与阅读路径

本页的核心结论可归纳为三点：其一，**容器化边界清晰**——只有后端与 PostgreSQL 进入容器，前端工具链留在宿主机，避免用容器去封装无法封装的东西；其二，**不变量被脚本固化**——「迁移先于服务」「测试库必须 `_test`」「私有卷必须与数据库同步备份」这些约束都不依赖人的自觉，而是由 entrypoint、护栏函数与发布脚本强制执行；其三，**本地、CI、生产同构**——三者共享基础镜像、就绪探针与数据护栏，使「本地可复现」真正成为「全链路可复现」的起点。

建议的后续阅读：了解这套镜像如何进入生产与回滚机制，请阅读 [CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng)；了解可复现基线上运行的测试类型，请阅读 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)；了解后端运行时内部的启动与后台 worker 结构，请阅读 [后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi)。