本页面向第一次接触仓库的开发者，目标是用最短路径把 `backend`、`admin-console`、`miniprogram`、`mobile-admin` 四端工程在本地跑起来：安装依赖、准备环境变量、启动数据库与后端、打开 PC 管理端并登录，最后按需构建两个 uni-app 端。这里只覆盖最小可用链路；数据库隔离、完整验证命令和 CI/CD 不属于本页范围。

Sources: [README.md](README.md#L1-L5) · [docs/development-environment.md](docs/development-environment.md#L129-L134)

## 你会得到一个什么样的工程

仓库不是纯文档目录，而是四端同步开发与验证工作区。后端使用 Fastify + Prisma + PostgreSQL，PC 管理端使用 Vue 3 + Vite，用户小程序与移动管理端都是 uni-app 工程；四端都通过统一 `/api` 前缀访问后端接口。

| 端 | 目录 | 技术栈 | 默认地址 / 端口 | 启动方式 |
|---|---|---|---|---|
| 后端 | `backend` | Fastify + Prisma + PostgreSQL | `http://127.0.0.1:3001` | Docker 或宿主 `tsx watch` |
| PC 管理端 | `admin-console` | Vue 3 + Vite + Element Plus | `http://localhost:5175` | 根脚本或 `npm run dev` |
| 用户小程序 | `miniprogram` | uni-app | H5 `http://localhost:5174` | HBuilderX 生成 |
| 移动管理端 | `mobile-admin` | uni-app | H5 `http://localhost:5173` | HBuilderX 生成 |

Sources: [package.json](package.json#L6-L41) · [backend/package.json](backend/package.json#L6-L20) · [admin-console/vite.config.ts](admin-console/vite.config.ts#L12-L15) · [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L8-L11) · [scripts/build-h5.mjs](scripts/build-h5.mjs#L8-L11)

```mermaid
graph TD
  subgraph Clients["四端客户端"]
    A["PC 管理端<br/>admin-console :5175"]
    B["用户小程序<br/>miniprogram H5 :5174"]
    C["移动管理端<br/>mobile-admin H5 :5173"]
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

Sources: [README.md](README.md#L5-L7) · [backend/src/index.ts](backend/src/index.ts#L10-L17) · [backend/src/app.ts](backend/src/app.ts#L105-L200) · [docker-compose.yml](docker-compose.yml#L1-L70)

## 环境前置条件

先确认本机具备以下工具，缺哪一项都会在对应步骤卡住。Node 版本最低按 18+ 对待，CI 与 Docker 基线为 Node 24。

| 工具 | 用途 | 备注 |
|---|---|---|
| Node.js 18+ / npm | 运行后端、PC 管理端与全部验证脚本 | CI 与容器基线为 Node 24 |
| Docker Desktop | 启动本地 PostgreSQL 与后端容器 | 需要 Linux 容器可用 |
| HBuilderX | 生成用户小程序与移动管理端的 H5 / 微信 / 支付宝产物 | 不参与 PC 与后端服务状态判断 |
| 微信开发者工具 CLI | 打开、预览、上传小程序产物 | 路径需指向 `cli.bat` |

Windows 下如果 PowerShell 报“无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本”，同一命令改用 `npm.cmd` 执行即可，这不是依赖损坏。

Sources: [docs/development-environment.md](docs/development-environment.md#L136-L144) · [docs/development-environment.md](docs/development-environment.md#L146-L154) · [scripts/toolchain-readiness.mjs](scripts/toolchain-readiness.mjs#L49-L76)

## 上手路径总览

把整个上手过程记成一条线：定位仓库根目录 → 安装依赖 → 准备环境变量 → 启动数据库与后端 → 打开 PC 管理端并登录 → 按需打开两个 uni-app 端。

```mermaid
flowchart TD
  S["进入当前 Git 工作副本根目录"] --> I["安装根依赖 + 四端依赖"]
  I --> ENV["复制 .env.example -> .env"]
  ENV --> DB{"选择启动方式"}
  DB -->|"容器方式"| UP["npm run docker:up"]
  DB -->|"宿主热更方式"| REF["npm run dev:refresh"]
  UP --> ADMIN["浏览器打开 http://localhost:5175"]
  REF --> ADMIN
  ADMIN --> LOGIN["用基础账号登录"]
  LOGIN --> MP["HBuilderX 打开 miniprogram / mobile-admin"]
  MP --> VERIFY["npm run lint / typecheck"]
```

Sources: [package.json](package.json#L31-L35) · [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L21-L38) · [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L19)

## 第一步：安装依赖

所有命令都从当前 Git 工作副本根目录执行，先用 `git rev-parse --show-toplevel` 定位仓库根目录，不要把旧机器的盘符或目录名复制为操作目标。

```powershell
$repoRoot = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or -not $repoRoot) { throw '请先进入当前项目的 Git 工作副本' }
Set-Location -LiteralPath $repoRoot

npm ci
npm --prefix backend install
npm --prefix admin-console install
npm --prefix mobile-admin install
npm --prefix miniprogram install
```

根目录维护跨工程公共脚本、ESLint、Vue/TS 解析器和 Prettier；四端各自独立安装依赖。`miniprogram` 与 `mobile-admin` 的 `postinstall` 还会同步 `uview-plus` 兼容修复，因此首次安装后不要手工跳过这两个目录。

Sources: [docs/development-environment.md](docs/development-environment.md#L42-L44) · [miniprogram/package.json](miniprogram/package.json#L12-L14) · [mobile-admin/package.json](mobile-admin/package.json#L6-L8)

## 第二步：准备环境变量

根级 `.env.example` 维护跨工程公共变量，覆盖数据库、端口、各端 API 基址、君子签与正式支付等配置。建议先复制根级文件，再按需复制后端、PC 管理端、用户小程序和移动管理端的示例文件。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item admin-console\.env.example admin-console\.env
Copy-Item miniprogram\.env.example miniprogram\.env
Copy-Item mobile-admin\.env.example mobile-admin\.env
```

默认本地 API 基址为 `http://127.0.0.1:3001/api`。除数据库与私钥外，大部分变量留空即可先跑起来；不要把测试库名或隔离令牌写进开发 `.env`。

Sources: [.env.example](.env.example#L1-L12) · [backend/.env.example](backend/.env.example#L1-L11) · [admin-console/.env.example](admin-console/.env.example#L1-L5) · [miniprogram/.env.example](miniprogram/.env.example#L1-L11) · [mobile-admin/.env.example](mobile-admin/.env.example#L1-L7)

## 第三步：启动数据库与后端

后端与 PostgreSQL 由 Docker Compose 编排：`postgres` 使用 `postgres:16-alpine`，`backend` 通过 `depends_on` 等待数据库健康检查通过后再启动，容器内固定监听 `3001`。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run docker:up
docker compose ps
Invoke-RestMethod http://127.0.0.1:3001/ready
```

`npm run docker:up` 会先准备后端 base 镜像，再启动 `postgres` 与 `backend`。后端容器启动前会先执行 `prisma migrate deploy`，迁移不通过就不会对外提供服务；默认基镜像由 `node:24-alpine` 构建为本地别名 `daodao-backend-base:24-alpine`，不要改回公共 `node:24-alpine`。

Sources: [package.json](package.json#L12-L17) · [docker-compose.yml](docker-compose.yml#L1-L70) · [scripts/docker-prepare-backend-base.mjs](scripts/docker-prepare-backend-base.mjs#L3-L24) · [backend/Dockerfile](backend/Dockerfile#L1-L26) · [backend/docker-backend-entrypoint.mjs](backend/docker-backend-entrypoint.mjs#L11-L15)

如果你要修改后端代码并想即时热编译，可以改用宿主热更方式：它会启动 Docker PostgreSQL、执行 Prisma migration，再在宿主机上拉起后端 `tsx watch` 与 PC 管理端 Vite。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run dev:refresh
# 另开一个终端
npm run dev:status
```

`dev:refresh` 只覆盖 PC 管理端、后端与本地 PostgreSQL；小程序端和移动管理端不由根启动器生成产物，必须用 HBuilderX 根据当前源码重新生成。

Sources: [package.json](package.json#L31-L35) · [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L21-L38) · [scripts/dev-status.mjs](scripts/dev-status.mjs#L36-L53) · [docs/development-environment.md](docs/development-environment.md#L36-L40)

## 数据库与测试数据的边界

当前本地长期开发库是 `daodao_dev`，由日常开发后端或 Compose 使用。不要对 `daodao_dev` 执行 seed、reset、可写契约测试或测试迁移；写入型自动测试由仓库编排器按次创建并回收 `daodao_test_run_*` 临时库。

基础 seed 内置四个可直接登录的账号，密码统一是 `Passw0rd!`，覆盖普通用户、社区用户、PC 管理员与移动执行员四种角色：

| 手机号 | 密码 | 昵称 | 角色 | 用途 |
|---|---|---|---|---|
| `13800000000` | `Passw0rd!` | 测试用户 | 普通用户（customer） | 用户端 / 订单 |
| `13600000000` | `Passw0rd!` | 房车达人阿舟 | 普通用户（customer） | 社区内容 |
| `13900000000` | `Passw0rd!` | 平台管理员 | PC 管理员（pc_admin） | PC 管理端 |
| `13700000000` | `Passw0rd!` | 现场执行员 | 移动管理员（mobile_admin） | 移动管理端 |

Sources: [docs/development-environment.md](docs/development-environment.md#L15-L28) · [backend/prisma/seed.ts](backend/prisma/seed.ts#L2195-L2226) · [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29)

## 第四步：打开 PC 管理端并登录

PC 管理端用 Vite 固定跑在 `5175`，浏览器打开 `http://localhost:5175` 即可。单独启动它可以从仓库根目录执行 `npm run dev:admin`，也可以进入 `admin-console` 后执行 `npm run dev`。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run dev:admin
```

登录页使用手机号 + 密码。首次验证建议使用 `13900000000` / `Passw0rd!` 登录 PC 管理员，登录后先检查门店、车辆、订单等核心页面是否能读取数据。

Sources: [admin-console/vite.config.ts](admin-console/vite.config.ts#L12-L15) · [package.json](package.json#L31-L32) · [backend/prisma/seed.ts](backend/prisma/seed.ts#L2212-L2218) · [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L3)

## 第五步：打开移动管理端与用户小程序

用户小程序与移动管理端都是 uni-app 工程，本地开发用 HBuilderX 打开对应目录，由 HBuilderX 直接热编译出微信 / 支付宝 / H5 产物，根启动器不负责这两端。两个端不能在微信开发者工具里复用同一个 AppID；移动管理端使用独立 AppID，不要清空为 `touristappid`。

```powershell
# HBuilderX 打开目录（任选其一，也可用 npm 脚本）
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run desktop:hbuilderx
```

如果只想在浏览器里快速看 H5 效果，可先构建 H5 再用内置静态服务器预览：用户端 H5 固定 `5174`，移动管理端 H5 固定 `5173`。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run build:h5 --prefix miniprogram
npm run dev:h5 --prefix miniprogram      # http://localhost:5174

npm run build:h5 --prefix mobile-admin
npm run dev:h5 --prefix mobile-admin     # http://localhost:5173
```

Sources: [docs/development-environment.md](docs/development-environment.md#L209-L217) · [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L6-L15) · [scripts/build-h5.mjs](scripts/build-h5.mjs#L8-L19) · [package.json](package.json#L37) · [miniprogram/config/api.ts](miniprogram/config/api.ts#L1-L18)

## 目录结构速览

第一次打开仓库时，先建立顶层目录的心智模型：四个端各占一个目录，`backend/prisma` 是数据模型与迁移，`scripts` 是跨端编排脚本，`docs` 是文档与模块说明入口。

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

其中 `docs/文档索引.md` 是项目说明文档的唯一导航入口，`docs/项目现状总览.md` 记录当前实现与明确未完成项，`docs/contract-sync.md` 与根目录 `跨端共享业务定义.md` 定义四端接口、状态与职责边界，深入之前先读这几个。

Sources: [README.md](README.md#L7-L24) · [docs/文档索引.md](docs/文档索引.md#L15-L41) · [backend/package.json](backend/package.json#L6-L20) · [docker-compose.yml](docker-compose.yml#L1-L78)

## 上手后的第一次自检

工程能跑起来之后，跑一遍仓库级检查确认基线与你的本地一致。`npm run lint` 会执行 ESLint、车辆类型同步和移动端结构检查；`npm run typecheck` 会检查后端、PC 管理端和移动管理端类型；全量测试需要临时测试库，不要对 `daodao_dev` 运行写入型测试。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
```

如果你已经准备好隔离测试库环境，再从仓库根目录执行 `npm run test:isolated-http`，它会新建本次 `daodao_test_run_*` 临时库，在临时端口启动后端，并按 PC、用户端、移动端顺序执行隔离 HTTP 验收。

Sources: [package.json](package.json#L25-L30) · [scripts/run-isolated-http-tests.mjs](scripts/run-isolated-http-tests.mjs#L21-L57) · [docs/development-environment.md](docs/development-environment.md#L30-L34) · [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L21-L46)

## 常见问题排查

第一次上手最容易卡在下面几处，先对照这张表再动手改代码。

| 现象 | 可能原因 | 处理方式 |
|---|---|---|
| `npm.ps1` 无法加载、禁止运行脚本 | PowerShell 执行策略 | 同一会话改用 `npm.cmd run <script>` |
| `/ready` 不返回 ready | 数据库未就绪或迁移失败 | `docker compose ps` 看容器，检查 Prisma migration 状态 |
| 登录后接口 401 或请求错误 | 各端 `.env` 的 API 基址与后端端口不一致 | 统一使用 `http://127.0.0.1:3001/api` |
| 移动端 / 用户端在开发者工具报错 | 两个端共用了同一 AppID 或空成 `touristappid` | 给移动管理端填独立真实 AppID |
| 小程序 H5 预览 404 | 未先构建 H5 | 先 `npm run build:h5 --prefix <project>` 再 `dev:h5` |
| 后端容器起不来、迁移卡住 | base 镜像或迁移桩 | 不要改回公共 `node:24-alpine`；按迁移失败的恢复流程处理 |

Sources: [docs/development-environment.md](docs/development-environment.md#L136-L154) · [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L13-L16) · [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29)

## 下一步读什么

跑通之后建议按目录顺序继续，先把“怎么在本地起全部四端”和“怎么算通过”两件事建立成肌肉记忆，再往架构和业务域深入。

- 想了解本地环境、工具链和验证命令的完整清单，读 [本地环境与工具链](3-ben-di-huan-jing-yu-gong-ju-lian)
- 想了解数据库隔离、临时测试库和迁移边界，读 [数据库与测试隔离](4-shu-ju-ku-yu-ce-shi-ge-chi)
- 想了解 CI/CD 与生产发布，读 [CI/CD 与生产发布](6-ci-cd-yu-sheng-chan-fa-bu)
- 想理解四端职责和接口边界，读 [四端同构与分工](7-si-duan-tong-gou-yu-fen-gong)
- 想先建立整体认知，回到 [项目总览](1-xiang-mu-zong-lan)