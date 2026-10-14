本页面向初次接触本仓库的开发者，目标是用最短路径把「叨叨房车」四端工程在本地跑起来：装依赖、起数据库与后端、打开 PC 管理端并用种子账号登录，最后知道去哪里继续深入。这里只讲最小可用链路；四端的完整启动矩阵、隔离验证脚本与详细排错留在 [本地开发环境与四端启动](3-ben-di-kai-fa-huan-jing-yu-si-duan-qi-dong)，质量门禁的完整口径留在 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)。

Sources: [README.md](README.md#L1-L5) · [docs/development-environment.md](docs/development-environment.md#L96-L101)

## 你将得到一个什么样的工程

这个仓库是 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端同步开发与验证的工作区，不是纯文档仓库。后端是 Fastify + Prisma + PostgreSQL；PC 管理端是 Vue 3 + Vite；用户小程序与移动管理端都是 uni-app 工程，共用后端接口。四端固定了本地端口，第一天上手时先把这张表记住。

| 端 | 目录 | 技术栈 | 本地地址 / 端口 | 启动方式 |
|---|---|---|---|---|
| 后端 | `backend` | Fastify + Prisma + PostgreSQL | `http://127.0.0.1:3001` | Docker 或宿主 `tsx watch` |
| PC 管理端 | `admin-console` | Vue 3 + Vite + Element Plus | `http://localhost:5175` | `npm run dev` |
| 用户小程序 | `miniprogram` | uni-app | H5 `http://localhost:5174` | HBuilderX 生成 |
| 移动管理端 | `mobile-admin` | uni-app | H5 `http://localhost:5173` | HBuilderX 生成 |

后端统一提供 `/api` 前缀接口，三端默认 API 基址为 `http://127.0.0.1:3001/api`。下面这张图给出四端与后端、数据库的运行时关系，后面每一步都对应图中的一条边。

```mermaid
graph TD
  subgraph Clients["四端客户端"]
    A["PC 管理端<br/>admin-console :5175"]
    B["用户小程序<br/>miniprogram"]
    C["移动管理端<br/>mobile-admin"]
  end
  subgraph Server["后端运行时"]
    D["Fastify<br/>backend :3001"]
    W["后台 Worker<br/>合同/通知/超时/媒体/商城"]
  end
  E[("PostgreSQL :5432")]
  A -->|"HTTP /api"| D
  B -->|"HTTP /api"| D
  C -->|"HTTP /api"| D
  D --> E
  D -.启动时挂载.-> W
  W --> E
```

Sources: [README.md](README.md#L5) · [.env.example](.env.example#L10-L12) · [docs/development-environment.md](docs/development-environment.md#L21-L22) · [backend/src/index.ts](backend/src/index.ts#L9-L22) · [docker-compose.yml](docker-compose.yml#L1-L70)

## 环境前置条件

先确认本机是否具备下列工具；缺哪一个都会在对应步骤卡住。Node 版本以 Docker / CI 的 24 为准，最低按 18+ 对待。

| 工具 | 用途 | 备注 |
|---|---|---|
| Node.js 18+ / npm | 运行后端、PC 管理端与全部验证脚本 | CI 与容器基线为 Node 24 |
| Docker Desktop | 起本地 PostgreSQL 与后端容器 | 需要 Linux 容器可用 |
| HBuilderX | 生成用户小程序与移动管理端的 H5 / 微信 / 支付宝产物 | 不参与 PC 与后端服务状态判断 |
| 微信开发者工具 CLI | 打开、预览、上传小程序产物 | 路径需指向 `cli.bat` |

Windows 环境下还有一个高频坑：如果 PowerShell 报「无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本」，改用 `npm.cmd` 执行同一命令即可，这不是依赖损坏。终端读取中文文档时优先显式指定 UTF-8，例如 `Get-Content -Raw -Encoding UTF8 docs\development-environment.md`。

Sources: [docs/development-environment.md](docs/development-environment.md#L103-L121) · [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L44-L63)

## 上手路径总览

把整个上手过程记成一条线：装依赖 → 配环境 → 起数据库和后端 → 起 PC 管理端登录 → 按需起小程序端。下面的流程图就是这根主线，每一个决策点都对应后文一个小节。

```mermaid
flowchart TD
  S["clone 仓库，进入根目录"] --> I["安装根依赖 + 四端依赖"]
  I --> ENV["复制 .env.example -> .env"]
  ENV --> DB{"想怎么起后端？"}
  DB -->|"容器方式"| UP["npm run docker:up"]
  DB -->|"宿主热更"| REF["npm run dev:refresh"]
  UP --> SEED["按需 npm run db:reset:test-data 造测试数据"]
  REF --> SEED
  SEED --> ADMIN["npm run dev:admin 打开 PC 管理端 :5175"]
  ADMIN --> LOGIN["用种子账号登录"]
  LOGIN --> MP["HBuilderX 打开 miniprogram / mobile-admin"]
  MP --> VERIFY["npm run lint / typecheck / test"]
```

Sources: [package.json](package.json#L6-L40) · [docs/development-environment.md](docs/development-environment.md#L144-L191)

## 第一步：获取代码并安装依赖

根目录维护跨工程公共脚本与公共环境变量，四端各自独立安装依赖。首次安装的顺序是：先在根目录 `npm ci`，再安装四端依赖；根目录的 ESLint、Vue/TS 解析器和 Prettier 会被 CI 与 `npm run lint` 使用。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm ci

npm install --prefix backend
npm install --prefix admin-console
npm install --prefix mobile-admin
npm install --prefix miniprogram
```

四端各自暴露了独立的开发与验证入口，下面这张表是每个包最常用的命令，先知道它们存在即可。

| 包 | 关键脚本 | 说明 |
|---|---|---|
| 根 `package.json` | `dev:refresh` / `dev:all` / `dev:status` | 启动 PC+后端本地栈、查看服务状态 |
| `backend` | `dev` / `typecheck` / `test` / `prisma:seed` | `dev` 是 `tsx watch src/index.ts` |
| `admin-console` | `dev` / `build` / `test` / `test:e2e` | Vite 固定 `5175` 端口 |
| `mobile-admin` | `dev` / `test` / `build:h5` | 结构校验脚本 `validate-scaffold.mjs` |
| `miniprogram` | `test:contract` / `test:smoke` / `build:h5` | 契约测试依赖后端就绪 |

Sources: [docs/development-environment.md](docs/development-environment.md#L9-L12) · [backend/package.json](backend/package.json#L6-L20) · [admin-console/package.json](admin-console/package.json#L6-L16) · [mobile-admin/package.json](mobile-admin/package.json#L6-L18) · [miniprogram/package.json](miniprogram/package.json#L6-L15)

## 第二步：准备环境变量

根级 `.env.example` 维护跨工程公共变量，覆盖数据库、端口、各端 API 基址、君子签与正式支付等配置；把它复制为 `.env` 后再按需填写。四端各自也有更细的 `.env.example`：PC 管理端只有 `VITE_API_BASE_URL` 等少量前端变量，小程序端与移动管理端另有地图 Key、微信 AppID 与登录提示等。

| 文件 | 作用域 | 关键变量 |
|---|---|---|
| 根 `.env.example` | 跨工程公共 | `POSTGRES_*`、`BACKEND_PORT`、各端 `*_API_BASE_URL`、`ALLOW_TEST_DATA_MUTATION` |
| `backend/.env.example` | 后端私有 | `DATABASE_URL`、`TEST_DATABASE_URL`、`JWT_SECRET`、`CORS_ALLOWED_ORIGINS` |
| `admin-console/.env.example` | PC 管理端 | `VITE_API_BASE_URL`、业务开关 |
| `miniprogram/.env.example` | 用户小程序 | `VITE_WECHAT_APP_ID`、地图 Key、`VITE_API_BASE_URL` |
| `mobile-admin/.env.example` | 移动管理端 | `VITE_API_BASE_URL`、`UNI_PLATFORM`、`WECHAT_APP_ID` |

复制命令（Windows PowerShell）：

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item admin-console\.env.example admin-console\.env.example.bak   # 按需
```

默认本地 API 基址为 `http://127.0.0.1:3001/api`；除数据库与私钥外，大部分变量留空即可先跑起来。

Sources: [.env.example](.env.example#L1-L49) · [backend/.env.example](backend/.env.example#L1-L55) · [admin-console/.env.example](admin-console/.env.example#L1-L6) · [miniprogram/.env.example](miniprogram/.env.example#L1-L26) · [mobile-admin/.env.example](mobile-admin/.env.example#L1-L12) · [docs/development-environment.md](docs/development-environment.md#L123-L142)

## 第三步：启动数据库与后端

后端与 PostgreSQL 由 Docker Compose 编排：`postgres` 使用 `postgres:16-alpine`，`backend` 通过 `depends_on` 等数据库健康检查通过后再启动，容器内固定监听 `3001`。推荐入口 `npm run docker:up` 会先准备后端 base 镜像，再启动 `postgres` 与 `backend`，最后等待 `/ready` 就绪。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run docker:up
docker compose ps
Invoke-RestMethod http://127.0.0.1:3001/ready
```

几个必须记住的事实：backend base 镜像默认是本地别名 `daodao-backend-base:24-alpine`（由 `node:24-alpine` 构建），**不要把默认基镜像改回公共 `node:24-alpine`**；后端在启动前会先执行 `prisma migrate deploy`，迁移不通过就不会对外提供服务。健康检查有两个口：`/health` 永远返回 `{ status: 'ok' }`，`/ready` 会真正查一次数据库（`SELECT 1`）后返回 `{ status: 'ready' }`，所以判断「能不能用」要看 `/ready`。

Sources: [docker-compose.yml](docker-compose.yml#L1-L70) · [package.json](package.json#L14-L17) · [scripts/docker-prepare-backend-base.mjs](scripts/docker-prepare-backend-base.mjs#L3-L24) · [backend/Dockerfile.base](backend/Dockerfile.base#L1-L4) · [backend/Dockerfile](backend/Dockerfile#L24-L26) · [backend/docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L11-L20) · [backend/src/routes/health.ts](backend/src/routes/health.ts#L5-L12) · [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L19) · [docs/development-environment.md](docs/development-environment.md#L162-L168)

### 造一份本地测试数据

容器方式起的是空库，登录前需要初始化测试数据。`npm run db:reset:test-data` 会清空根级 `.env` 中 `TEST_DATABASE_URL` 指向的隔离测试库（当前为 `daodao_test`，不会清 `daodao_dev`），依次执行 Prisma migrate reset、基础 seed 与人工验收 seed，所有人工验收数据都带 `[TEST]` / `TEST-` / `test_` 标记。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run db:reset:test-data
```

这里有一个容易踩的硬约束：凡是写测试数据的操作，数据变更守卫都会要求 `NODE_ENV=development|test`、`ALLOW_TEST_DATA_MUTATION=true`，并且 `DATABASE_URL` 的库名必须以 `_test` 结尾。所以别把 seed 指向业务库——守卫会直接抛错拦下来。

Sources: [package.json](package.json#L18-L19) · [scripts/reset-test-database-command.mjs](scripts/reset-test-database-command.mjs#L13-L18) · [scripts/reset-test-database.mjs](scripts/reset-test-database.mjs#L11-L23) · [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29) · [docs/development-environment.md](docs/development-environment.md#L170-L185)

### 或者用宿主热更方式启动

如果你要改后厨代码并想即时热编译，用 `npm run dev:refresh`（等价 `dev:all`）：它会启动 Docker PostgreSQL、对后端执行 `prisma migrate deploy`，再在宿主机上拉起后端 `tsx watch` 与 PC 管理端 Vite（固定 5175）。启动后可以用 `npm run dev:status` 查看当前 Git SHA、源码更新时间、后端/PC 服务状态和迁移状态。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run dev:refresh
# 另开一个终端
npm run dev:status
```

注意 `dev:refresh` 只覆盖 PC 管理端、后端与本地 PostgreSQL；小程序端和移动管理端不由根启动器生成产物，必须用 HBuilderX 根据源码重新生成。

Sources: [package.json](package.json#L32-L34) · [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L21-L38) · [scripts/dev-status.mjs](scripts/dev-status.mjs#L36-L53) · [docs/development-environment.md](docs/development-environment.md#L3-L7)

## 第四步：启动 PC 管理端并登录

PC 管理端用 Vite 开发服务器固定跑在 `5175`，本地地址是 `http://localhost:5175`。单独启动它用 `npm run dev:admin`（或进 `admin-console` 执行 `npm run dev`）。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run dev:admin
# 浏览器打开 http://localhost:5175
```

种子数据内置了四个可直接登录的账号，密码统一是 `Passw0rd!`，覆盖用户、社区、PC 管理员与移动执行员四种角色，足够你登录验证核心页面。

| 手机号 | 密码 | 昵称 | 角色 | 用途 |
|---|---|---|---|---|
| `13800000000` | `Passw0rd!` | 测试用户 | 普通用户（customer） | 用户端 / 订单 |
| `13600000000` | `Passw0rd!` | 房车达人阿舟 | 普通用户（customer） | 社区内容 |
| `13900000000` | `Passw0rd!` | 平台管理员 | PC 管理员（pc_admin） | PC 管理端 |
| `13700000000` | `Passw0rd!` | 现场执行员 | 移动管理员（mobile_admin） | 移动管理端 |

Sources: [admin-console/vite.config.ts](admin-console/vite.config.ts#L12-L15) · [package.json](package.json#L31) · [backend/prisma/seed.ts](backend/prisma/seed.ts#L2225-L2256) · [backend/prisma/manual-verification-seed.ts](backend/prisma/manual-verification-seed.ts#L9-L18)

## 第五步：打开移动管理端与用户小程序

用户小程序与移动管理端都是 uni-app 工程，本地开发用 HBuilderX 打开对应目录，由 HBuilderX 直接热编译出微信 / 支付宝 / H5 产物，根启动器不负责这两端。两个端不能在微信开发者工具里复用同一个 AppID：移动管理端使用独立 AppID，不要清空成 `touristappid`，否则开发者工具会拒绝加载页面。

```powershell
# HBuilderX 打开目录（任选其一，也可用 npm 脚本）
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run desktop:hbuilderx
```

如果你只想在浏览器里快速看 H5 效果，可先构建 H5 再用内置静态服务器预览：用户端 H5 固定 `5174`，移动管理端 H5 固定 `5173`。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run build:h5 --prefix miniprogram
npm run dev:h5 --prefix miniprogram      # http://localhost:5174

npm run build:h5 --prefix mobile-admin
npm run dev:h5 --prefix mobile-admin     # http://localhost:5173
```

Sources: [docs/development-environment.md](docs/development-environment.md#L187-L208) · [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L8-L11) · [scripts/build-h5.mjs](scripts/build-h5.mjs#L8-L19) · [miniprogram/vite.config.mjs](miniprogram/vite.config.mjs#L4-L11) · [mobile-admin/vite.config.mjs](mobile-admin/vite.config.mjs#L4-L10) · [mobile-admin/scripts/validate-scaffold.mjs](mobile-admin/scripts/validate-scaffold.mjs#L14-L30)

## 目录结构速览

第一次打开仓库时，先建立顶层目录的心智模型：四个端各占一个目录，`backend/prisma` 是数据模型与迁移，`scripts` 是跨端编排脚本，`docs` 是唯一的文档入口。

```text
daodaorv/
├── backend/            # Fastify + Prisma 后端
│   ├── src/            # 路由、服务、插件、配置
│   ├── prisma/         # schema.prisma、migrations、seed
│   └── tests/          # 契约测试与单元测试
├── admin-console/      # Vue 3 + Vite PC 管理端
│   └── src/            # modules / views / api / stores
├── miniprogram/        # uni-app 用户小程序
│   ├── api/ pages/ components/ utils/
│   └── docs/小程序端API.md
├── mobile-admin/       # uni-app 移动管理端
│   ├── pages/ utils/ components/
├── scripts/            # 跨端编排（启动、Docker、readiness、验收）
├── docs/               # 文档索引、现状、契约、模块说明
├── docker-compose.yml  # postgres + backend 编排
└── package.json        # 根脚本：dev / lint / typecheck / test
```

其中 `docs/文档索引.md` 是项目说明文档的唯一导航入口，`docs/项目现状总览.md` 记录当前实现与明确未完成项，`docs/contract-sync.md` 与根目录 `跨端共享业务定义.md` 定义四端接口、状态与职责边界——深入之前先读这几个。

Sources: [README.md](README.md#L7-L24) · [docs/文档索引.md](docs/文档索引.md#L15-L41) · [backend/package.json](backend/package.json#L6-L20) · [docker-compose.yml](docker-compose.yml#L1-L78)

## 上手后的第一次自检

工程能跑起来之后，跑一遍仓库级三件套确认基线与你的本地一致：`npm run lint`、`npm run typecheck`、`npm test`。这三个命令会分别执行 ESLint 与车辆类型同步、四端类型检查、以及按后端→PC→移动管理端→小程序顺序的测试；测试期间不重启后端、按顺序串行执行。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
npm test
```

需要提醒的是：移动管理端与用户小程序的契约/冒烟测试依赖后端就绪，脚本会在 `http://127.0.0.1:3001/ready` 探测；后端没起时会直接跳过（CI 里则通过 `*_REQUIRE_REAL_API=1` 强制失败）。所以想让全量测试真正跑起来，先确保后端和服务可访问。

Sources: [README.md](README.md#L26-L35) · [package.json](package.json#L25-L29) · [CLAUDE.md](CLAUDE.md#L25-L32) · [miniprogram/scripts/run-contract-tests.mjs](miniprogram/scripts/run-contract-tests.mjs#L103-L132) · [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L102-L107)

## 常见问题排查

第一次上手最容易卡在下面几处，先对照这张表再动手改代码。

| 现象 | 可能原因 | 处理方式 |
|---|---|---|
| `npm.ps1` 无法加载、禁止运行脚本 | PowerShell 执行策略 | 同一会话改用 `npm.cmd run <script>` |
| `/ready` 不返回 ready | 数据库未就绪或迁移失败 | `docker compose ps` 看容器，检查 `npx prisma migrate status` |
| 用 seed 报「requires ALLOW_TEST_DATA_MUTATION」 | 数据变更守卫拦截 | 设 `ALLOW_TEST_DATA_MUTATION=true`，并让库名以 `_test` 结尾 |
| 移动端 / 用户端在开发者工具报错 | 两个端共用了同一 AppID 或空成 `touristappid` | 给移动管理端填独立真实 AppID |
| 小程序 H5 预览 404 | 未先构建 H5 | 先 `npm run build:h5 --prefix <project>` 再 `dev:h5` |
| 后端容器起不来、迁移卡住 | base 镜像或迁移桩 | 不要改回公共 `node:24-alpine`；按迁移失败的恢复流程处理 |

Sources: [docs/development-environment.md](docs/development-environment.md#L103-L142) · [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29) · [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L13-L16) · [CLAUDE.md](CLAUDE.md#L16-L34)

## 下一步读什么

跑通之后建议按目录顺序继续，先把「怎么在本地起全部四端」和「怎么算通过」两件事建立成肌肉记忆，再往架构和业务域深入。

- 想搞清楚四端的完整启动顺序、隔离验证脚本和真机/微信开发者工具链路，读 [本地开发环境与四端启动](3-ben-di-kai-fa-huan-jing-yu-si-duan-qi-dong)
- 想了解质量门禁、覆盖率与 CI 口径，读 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)
- 想先建立引擎与模块的整体认知，回到 [项目总览](1-xiang-mu-zong-lan)
- 想理解四端各自的职责与接口边界，读 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)
- 想深入跨端契约与整体架构，读 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)
