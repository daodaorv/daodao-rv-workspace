本页面向前端与后端的中级开发者，说明如何在本机把 `backend`、`admin-console`、`miniprogram`、`mobile-admin` 四个端跑起来，并交代它们各自依赖的运行前置、端口约定与启动器边界。需要先明确一个事实：这是一个"四端同步实现仓库"而非纯文档仓库，任何本地启动都要以真实的四端联调为目标，而不是只让某一端能打开页面。仓库核心约束要求每一端都能接真实后端、跑自动化测试、具备 Docker/本地可复现性，四端契约保持同步，且面向用户、运营与现场的界面文案必须保持中文 [CLAUDE.md](CLAUDE.md#L1-L35)。本页只聚焦"本地环境与四端启动"，四端的职责划分与接口边界见 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)，验证基线与质量门禁见 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)。

## 一、四端拓扑与启动形态总览

理解启动方式的关键，是先分清"哪一端由什么宿主运行"。`backend` 是 Fastify + Prisma + PostgreSQL 的统一后端；`miniprogram` 与 `mobile-admin` 都是 uni-app 工程，分别对应用户小程序与移动管理端；`admin-console` 是 Vue 3 + Vite 的 PC 管理端。这四端在本地有本质不同的启动路径：PC 端与后端可以完全由根目录的 npm 脚本拉起，而两个 uni-app 端不由根启动器生成产物，H5、微信、支付宝三端产物都需要用 HBuilderX 根据当前源码直接重新生成，且 HBuilderX 的生成结果不纳入 PC/后端本地服务状态判断 [docs/development-environment.md](docs/development-environment.md#L96-L101) [docs/development-environment.md](docs/development-environment.md#L3-L7)。

后端本身还有两种互斥的运行形态。第一种是容器形态，`npm run docker:up` 会先准备 backend base 镜像，再在 Docker 里同时拉起 `postgres` 与 `backend`，backend 容器内固定监听 `3001` [docs/development-environment.md](docs/development-environment.md#L155-L168)。第二种是宿主机形态，根启动器把 PostgreSQL 放进 Docker，但把后端以 `tsx watch` 的方式跑在宿主机、PC 管理端以 Vite 跑在宿主机 [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39)。两种形态都对外暴露 `http://127.0.0.1:3001`，因此不能同时启动，否则会在 3001 端口冲突。

```mermaid
graph TB
    subgraph Host["宿主机 (Windows 11 工作副本)"]
        PC["admin-console<br/>Vue 3 + Vite<br/>http://localhost:5175"]
        GEN["HBuilderX 生成产物<br/>miniprogram / mobile-admin"]
        BEHOST["backend (宿主形态)<br/>tsx watch src/index.ts<br/>http://127.0.0.1:3001"]
    end

    subgraph Docker["Docker Desktop (Linux 容器)"]
        BEDOCKER["backend 容器<br/>固定监听 :3001"]
        PG["postgres:16-alpine<br/>:5432"]
    end

    PC -->|VITE_API_BASE_URL| BEDOCKER
    GEN -->|VITE_API_BASE_URL| BEDOCKER
    PC -.->|dev:all / dev:refresh| BEHOST
    BEHOST --> PG
    BEDOCKER --> PG
```

上图把两条后端路径都画了出来，实线代表容器形态（`docker:up`），虚线代表宿主形态（`dev:all` / `dev:refresh`）。无论哪条路径，前端各端都只认一个 API 基址，即根级 `.env` 里的各家 `*_API_BASE_URL`，默认值是 `http://127.0.0.1:3001/api` [docs/development-environment.md](docs/development-environment.md#L123-L142)。

## 二、环境前置与工具链就绪检查

本地跑通四端需要五类前置工具：Node.js 18+、npm、Docker Desktop（需可用 Linux 容器）、HBuilderX、以及微信开发者工具 CLI [docs/development-environment.md](docs/development-environment.md#L103-L109)。首次安装依赖要在根目录先执行 `npm ci`，再安装四端依赖；根目录自身承载 ESLint、Vue/TS 解析器与 Prettier [docs/development-environment.md](docs/development-environment.md#L11)。

Windows 终端读取中文文档时建议显式指定 UTF-8，控制台显示乱码不等于文件损坏。若 PowerShell 报 `无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本`，优先在当前会话改用 `npm.cmd` 执行同一命令，例如 `npm.cmd run toolchain:readiness`，不要因为执行策略错误去改业务脚本或判定依赖损坏 [docs/development-environment.md](docs/development-environment.md#L111-L121)。

工具链就绪度可以用根脚本一次性体检。`npm run toolchain:readiness` 会分别探测 Docker CLI、Docker Compose，以及在 Windows 上探测 HBuilderX 与微信开发者工具 CLI 的安装路径：它先读根级 `.env` 与 `.env.example`，再用 `HBUILDERX_PATH`、`WECHAT_DEVTOOLS_PATH` 作为首选路径，找不到时回退到一组常见安装候选目录。检查结果用 `ready` / `blocked` / `manual` 三态输出，任一 `blocked` 会让进程以退出码 2 结束 [scripts/toolchain-readiness.mjs](scripts/toolchain-readiness.mjs#L1-L82) [mobile-admin/scripts/toolchain-smoke.lib.mjs](mobile-admin/scripts/toolchain-smoke.lib.mjs#L1-L60)。

## 三、环境变量体系：根级公共变量与分端 .env

本地环境变量分两层。根级 `.env.example` / `.env` 维护跨工程公共变量，覆盖 PostgreSQL 连接（`POSTGRES_DB`、`POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_PORT`）、后端端口与镜像（`BACKEND_PORT`、`BACKEND_BASE_IMAGE`、`BACKEND_BASE_IMAGE_SOURCE`）、四端 API 基址（`ADMIN_CONSOLE_API_BASE_URL`、`MOBILE_ADMIN_API_BASE_URL`、`MINIPROGRAM_API_BASE_URL`），以及桌面工具路径 `HBUILDERX_PATH`、`WECHAT_DEVTOOLS_PATH` [docs/development-environment.md](docs/development-environment.md#L123-L142) [.env.example](.env.example#L1-L12)。根 `.env` 还承载隔离测试库 `TEST_DATABASE_URL`、测试数据变更开关 `ALLOW_TEST_DATA_MUTATION`，以及支付、君子签、合作/佣金/统一验收等业务开关 [.env.example](.env.example#L1-L49)。

```mermaid
graph LR
    ROOT[".env / .env.example<br/>(根级公共变量)"]
    ROOT --> BE["backend/.env<br/>DATABASE_URL, JWT_SECRET, CORS"]
    ROOT --> PC["admin-console/.env<br/>VITE_API_BASE_URL"]
    ROOT --> MP["miniprogram/.env<br/>VITE_API_BASE_URL, 地图 Key"]
    ROOT --> MA["mobile-admin/.env<br/>VITE_API_BASE_URL, 登录提示"]
```

分端 `.env` 各管各的前缀变量。PC 管理端用 `VITE_API_BASE_URL`、`VITE_APP_TITLE` 以及三个业务开关（合作管理、佣金管理、统一验收），默认值都落在 `http://127.0.0.1:3001/api` [admin-console/.env.example](admin-console/.env.example#L1-L6)。小程序端除 `VITE_API_BASE_URL` 外，还带微信 App ID、腾讯地图 H5 Key、后端逆地理编码代理地址等；用户端与移动管理端的业务开关同样以 `VITE_` 前缀对齐后端开关 [miniprogram/.env.example](miniprogram/.env.example#L1-L26)。移动管理端额外提供可选的登录提示变量（`VITE_MOBILE_ADMIN_LOGIN_PHONE` / `VITE_MOBILE_ADMIN_LOGIN_PASSWORD` / `VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT`），用于本地联调时快速登录 [mobile-admin/.env.example](mobile-admin/.env.example#L1-L12)。

```mermaid
graph LR
    ACC["用户"]
    subgraph 用户运营
      USER
    end
    style ACC fill:#888,stroke:#333
```

后端环境变量由 zod schema 集中校验与补默认值：`PORT` 默认 `3001`、`NODE_ENV` 默认 `development`、`DATABASE_URL` 为必填、`PUBLIC_BASE_URL` 默认 `http://127.0.0.1:3001`，`JWT_SECRET` 最短 16 位 [backend/src/config/env.ts](backend/src/config/env.ts#L1-L27)。`getConfig()` 会进一步调用安全校验：生产环境必须配置至少 32 位的独立 `JWT_SECRET`，`CORS_ALLOWED_ORIGINS` 必须是完整的 HTTP/HTTPS 来源，不允许通配符、路径、凭证或查询参数 [backend/src/config.ts](backend/src/config.ts#L1-L29) [backend/src/config/security.ts](backend/src/config/security.ts#L1-L16)。`backend/.env.example` 同步给出了 `DATABASE_URL`、`JWT_SECRET`、`CORS_ALLOWED_ORIGINS` 等示例，以及支付、短信、君子签等第三方凭证占位 [backend/.env.example](backend/.env.example#L1-L55)。

## 四、端口与地址约定

四端的地址是本仓库的硬约定，集中记录在环境文档中。PC 管理端固定使用 `http://localhost:5175`，用户 H5 固定使用 `http://localhost:5174`，移动管理端 H5 固定使用 `http://localhost:5173`，后端固定使用 `http://127.0.0.1:3001` [docs/development-environment.md](docs/development-environment.md#L21)。这些端口不是随手设的：PC 端在 `vite.config.ts` 里写死了 `5175`，两个 uni-app 端分别在各自 `vite.config.mjs` 里写死了 `5174`（用户端）与 `5173`（移动管理端） [admin-console/vite.config.ts](admin-console/vite.config.ts#L1-L30) [miniprogram/vite.config.mjs](miniprogram/vite.config.mjs#L1-L11) [mobile-admin/vite.config.mjs](mobile-admin/vite.config.mjs#L1-L11)。

| 端 / 服务 | 本地地址 | 端口来源 | 说明 |
|---|---|---|---|
| backend（API） | `http://127.0.0.1:3001` | `BACKEND_PORT` / `PORT` | 容器与宿主形态共用该地址 |
| backend 健康检查 | `http://127.0.0.1:3001/ready` | 后端路由 | `docker:up` 与 `db:reset` 用它判定就绪 |
| PC 管理端 | `http://localhost:5175` | `admin-console/vite.config.ts` | `dev:all` / `dev:refresh` 拉起 |
| 用户 H5 | `http://localhost:5174` | `miniprogram/vite.config.mjs` | 需先 `build:h5` 再 `serve-h5` |
| 移动管理端 H5 | `http://localhost:5173` | `mobile-admin/vite.config.mjs` | 需先 `build:h5` 再 `serve-h5` |
| PostgreSQL | `localhost:5432` | `POSTGRES_PORT` | `postgres:16-alpine` 容器 |

前端各端读取 API 基址的方式一致：PC 端的 `http.ts` 用 `VITE_API_BASE_URL`（缺省回退 `http://127.0.0.1:3001/api`），小程序端 `config/api.ts` 同名校验后回退默认值，移动管理端 `utils/request.js` 通过 `normalizeApiBaseUrl` 归一化后注入请求核心 [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L1-L5) [miniprogram/config/api.ts](miniprogram/config/api.ts#L1-L21) [mobile-admin/utils/request.js](mobile-admin/utils/request.js#L1-L31)。做 PC 管理端本地视觉验收时优先打开 `http://localhost:5175/`，用户 H5 打开 `http://localhost:5174/`，移动管理端 H5 打开 `http://localhost:5173/`，后端 API 基址仍用 `http://127.0.0.1:3001/api` [docs/development-environment.md](docs/development-environment.md#L284)。

## 五、后端与本地数据库启动

### 路径 A：容器形态（`docker:up`）

容器形态是"一键把 PostgreSQL 和后端都放进 Docker"的方式。`npm run docker:up` 的实现是三步串联：先 `docker:prepare` 准备 backend base 镜像，再 `docker-compose.mjs up -d --build postgres backend`，最后 `wait-for-backend.mjs` 轮询就绪 [package.json](package.json#L12-L17)。就绪探测默认打 `http://127.0.0.1:3001/ready`，默认超时 120 秒，每 2 秒重试一次 [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L21)。

`docker:prepare` 会先 `docker image inspect` 目标镜像，存在则直接跳过，否则用 `backend/Dockerfile.base` 以 `BACKEND_BASE_IMAGE_SOURCE`（默认 `node:24-alpine`）为参数构建 `BACKEND_BASE_IMAGE`（默认 `daodao-backend-base:24-alpine`） [scripts/docker-prepare-backend-base.mjs](scripts/docker-prepare-backend-base.mjs#L1-L26)。文档明确提醒不要把 backend Docker 默认基镜像改回公共 `node:24-alpine` [docs/development-environment.md](docs/development-environment.md#L155-L168)。Docker 编排单元由 `docker-compose.yml` 定义：`postgres` 服务用 `postgres:16-alpine`，带 `pg_isready` 健康检查；`backend` 服务 `depends_on` 该健康条件，并把 `PORT` 固定为 `3001`，同时挂载 uploads、合同私有卷、验收私有卷、合作财务私有卷四个持久卷 [docker-compose.yml](docker-compose.yml#L1-L78)。根脚本 `docker:compose` 通过 `scripts/docker-compose.mjs` 代理调用 compose，`docker:ps` / `docker:logs` / `docker:down` 是配套的查询与停止入口 [scripts/docker-compose.mjs](scripts/docker-compose.mjs#L1-L9) [package.json](package.json#L15-L17)。

Docker 的 CLI 与 compose 定位由 `docker-utils.mjs` 统一处理：它优先用 PATH 中的 `docker` / `docker-compose`，其次回退到 Windows 与 macOS 的常见安装路径，最差情况用 `docker compose` 子命令；找不到时抛出明确错误 [scripts/docker-utils.mjs](scripts/docker-utils.mjs#L1-L94)。

### 路径 B：宿主形态（`dev:all` / `dev:refresh`）

宿主形态只把数据库放进 Docker，把后端与 PC 端留在宿主机。`npm run dev:all` 与 `npm run dev:refresh` 都指向同一个 `scripts/start-dev-all.mjs` [package.json](package.json#L30-L36)。该脚本按序执行四步：用 `docker-compose.mjs up -d postgres` 启动数据库；等数据库进程退出码为 0；以 `node_modules/prisma/build/index.js migrate deploy` 在 `backend` 目录执行迁移；最后并行启动宿主机后端 `tsx watch src/index.ts` 与 PC 端 Vite（`--host 0.0.0.0 --port 5175 --strictPort`） [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39)。任一步非零退出会 reject 并中止。该脚本结尾会提示：小程序和移动管理端需用 HBuilderX 根据当前源码生成 H5、微信或支付宝产物 [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39)。

后端进程本身在 `src/index.ts` 里做了完整初始化：先 `getConfig()` 读取配置，`buildApp(config)` 构建应用，再启动电子合同、商城预约、通知、订单超时、媒体上传会话清理五个后台 worker，最后 `app.listen` 绑定 `0.0.0.0` 与配置端口 [backend/src/index.ts](backend/src/index.ts#L1-L23)。

```mermaid
flowchart TD
    START([开始]) --> Q{选择后端形态}
    Q -->|容器形态| P1["npm run docker:up"]
    P1 --> P1a["docker:prepare<br/>准备 backend base 镜像"]
    P1a --> P1b["compose up -d --build<br/>postgres + backend"]
    P1b --> P1c["wait-for-backend<br/>轮询 /ready"]
    Q -->|宿主形态| P2["npm run dev:all / dev:refresh"]
    P2 --> P2a["compose up -d postgres<br/>仅数据库入容器"]
    P2a --> P2b["prisma migrate deploy"]
    P2b --> P2c["宿主 tsx watch 后端 :3001"]
    P2c --> P2d["宿主 Vite PC 端 :5175"]
    P1c --> READY([后端就绪 http://127.0.0.1:3001])
    P2d --> READY
```

### 清空并重建本地测试库

需要干净数据时用 `npm run db:reset:test-data`。它读根级 `.env` 的 `TEST_DATABASE_URL` 作为目标库；当前 Windows 验证环境使用隔离库 `daodao_test`，不会清空 `daodao_dev` [docs/development-environment.md](docs/development-environment.md#L170-L185)。命令入口 `reset-test-database-command.mjs` 把 `NODE_ENV` 默认设为 `test`、把 `DATABASE_URL` 切换为 `TEST_DATABASE_URL`、并默认打开 `ALLOW_TEST_DATA_MUTATION`，随后引入真正执行逻辑 [scripts/reset-test-database-command.mjs](scripts/reset-test-database-command.mjs#L1-L19)。执行逻辑依次是：启动 postgres 容器、`prisma generate`、`prisma migrate reset --force --skip-seed`、基础 seed、人工验收 seed [scripts/reset-test-database.mjs](scripts/reset-test-database.mjs#L1-L24)。所有人工验收数据统一带 `[TEST]`、`TEST-`、`test_` 标记，重置完成后会自动等待 `http://127.0.0.1:3001/ready` [docs/development-environment.md](docs/development-environment.md#L170-L185)。

## 六、PC 管理端启动

PC 管理端有两种起法，取决于后端形态。若后端已在容器里运行，只需在 `admin-console` 目录执行 `npm run dev`（等价于根脚本 `npm run dev:admin`），它会把 Vite 跑在 `0.0.0.0`、端口 `5175` [docs/development-environment.md](docs/development-environment.md#L187-L195) [package.json](package.json#L31)。若走宿主形态，则用 `npm run dev:all` / `dev:refresh` 一并把后端与 PC 端拉起 [scripts/start-dev-all.mjs](scripts/start-dev-all.mjs#L1-L39)。

PC 端的构建与校验命令在 `admin-console/package.json` 中定义：`dev` 用 Vite，`build` 先 `vue-tsc --noEmit` 再 `vite build`，`test` 用 Vitest，`test:e2e` 用 Playwright，`test:smoke` 打真实 API 冒烟 [admin-console/package.json](admin-console/package.json#L6-L18)。构建产物通过 `vite.config.ts` 的 `manualChunks` 把 element-plus、vue 家族、axios/dayjs 分别拆成 vendor chunk，便于控制体积 [admin-console/vite.config.ts](admin-console/vite.config.ts#L1-L30)。

## 七、小程序端与移动管理端启动（HBuilderX 优先）

两个 uni-app 端不由根启动器生成产物，标准姿势是用 HBuilderX 打开对应工程目录。环境文档给出的是：`mobile-admin` 与 `miniprogram` 都用 HBuilderX 打开其仓库目录 [docs/development-environment.md](docs/development-environment.md#L187-L195)。仓库提供了两个辅助脚本简化这一步：`npm run desktop:hbuilderx` 通过 `open-hbuilderx.mjs` 用 `HBUILDERX_PATH` 打开 `miniprogram`、`mobile-admin` 或 `all`；`npm run desktop:wechat` 通过 `open-wechat-devtools.mjs` 用微信开发者工具 CLI 打开已生成的 `unpackage/dist/dev/mp-weixin` 产物 [scripts/open-hbuilderx.mjs](scripts/open-hbuilderx.mjs#L1-L58) [scripts/open-wechat-devtools.mjs](scripts/open-wechat-devtools.mjs#L1-L71) [package.json](package.json#L35-L36)。

移动管理端与用户端小程序在微信开发者工具里不能复用同一个 AppID。`mobile-admin` 使用独立 AppID `wx22adb9162e896132`，用户端小程序使用 `wx545d8668053b84a8`；不要把它清空为 `touristappid`，否则开发者工具会拒绝加载页面 [docs/development-environment.md](docs/development-environment.md#L193) [mobile-admin/manifest.json](mobile-admin/manifest.json#L15) [miniprogram/manifest.json](miniprogram/manifest.json#L56)。移动管理端的 `validate-scaffold.mjs` 会在 `dev` / `build` 模式下额外检查 `manifest.json` 的 `mp-weixin.appid` 与 `libVersion`：appid 为空会警告将产生 `touristappid`，`libVersion` 为空会警告会默认用最新基础库 [mobile-admin/scripts/validate-scaffold.mjs](mobile-admin/scripts/validate-scaffold.mjs#L1-L50)。

如果希望用浏览器直接预览 H5 形态，则走"先构建、再静态服务"两步。`npm run build:h5 --prefix miniprogram`（或 `mobile-admin`）用 uni-app 的 vite 插件以 `-p h5` 构建到各自 `dist/h5`，并把 `VITE_API_BASE_URL` 指向生产域名（用户端 `https://h5.daodaorv.com/api`、移动管理端 `https://ydadmin.daodaorv.com/api`） [scripts/build-h5.mjs](scripts/build-h5.mjs#L1-L20)。随后 `npm run dev:h5 --prefix miniprogram`（或 `mobile-admin`）调用 `serve-h5.mjs`，用 Node 内置 http 服务把产物挂到 `5174`（用户端）或 `5173`（管理端），对不存在的路径回退到 `index.html` 以支持 SPA 路由 [scripts/serve-h5.mjs](scripts/serve-h5.mjs#L1-L41)。移动管理端的 `npm run dev` 本身不生成产物，它会先跑 `validate-scaffold.mjs dev` 做结构校验，再输出 `hbuilder-hint.mjs` 的指引，提示用 HBuilderX 打开工程并发行到微信小程序 [mobile-admin/package.json](mobile-admin/package.json#L1-L34) [mobile-admin/scripts/hbuilder-hint.mjs](mobile-admin/scripts/hbuilder-hint.mjs#L1-L30)。

## 八、一键启动器与状态检查

本仓库通过根脚本聚合常用操作，避免在每个子工程目录来回切换。聚合入口一览如下：

| 命令 | 脚本 | 作用 |
|---|---|---|
| `npm run dev:all` / `dev:refresh` | `scripts/start-dev-all.mjs` | 起 postgres、迁移、宿主后端、PC 端 |
| `npm run dev:backend` | `npm --prefix backend run dev` | 仅起宿主后端 |
| `npm run dev:admin` | `npm --prefix admin-console run dev` | 仅起 PC 端 |
| `npm run dev:status` | `scripts/dev-status.mjs` | 打印 Git SHA、服务状态、容器与迁移状态 |
| `npm run docker:up` | `docker:prepare` + compose + wait | 容器形态起库与后端 |
| `npm run db:reset:test-data` | `scripts/reset-test-database-command.mjs` | 清空并重建隔离测试库 |

Sources: [package.json](package.json#L6-L40) [package.json](package.json#L12-L19) [package.json](package.json#L30-L36)

`npm run dev:status` 是最省事的自检。它用 `git rev-parse --short HEAD` 取短 SHA、读 `package.json` 拿版本号、取后端与 PC 源码目录最近修改时间，然后 `http://127.0.0.1:3001/ready` 与 `http://127.0.0.1:5175/` 各打一次 HTTP 状态码，最后打印 Docker 容器列表与 Prisma 迁移状态 [scripts/dev-status.mjs](scripts/dev-status.mjs#L1-L54)。它结尾会显式声明：小程序与移动管理端的 H5、微信、支付宝产物由 HBuilderX 直接生成，不在本状态检查范围内 [scripts/dev-status.mjs](scripts/dev-status.mjs#L1-L54)。这也解释了为什么"PC/后端状态正常"不等于"四端都正常"。

仓库级总闸门与分端入口用于确认启动成果能通过质量门禁。根级 `npm run lint` 串起车辆类型同步检查、代码质量检查与移动管理端结构校验；`npm run typecheck` 覆盖 backend、admin-console、mobile-admin 三端；`npm test` 按 backend、admin-console、mobile-admin、miniprogram 顺序执行 [package.json](package.json#L25-L29)。更完整的质量约束与基线见 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)。

## 九、工作区目录速览

四端与基础设施在仓库根目录平级摆放，便于"跨端同步修改"。

```text
daodaorv/
├── backend/          Fastify + Prisma + PostgreSQL 统一后端
│   ├── src/          应用入口 index.ts、app.ts、config/、routes/、services/
│   ├── prisma/       schema.prisma、migrations/、seed.ts、manual-verification-seed.ts
│   └── Dockerfile*   容器构建（含 Dockerfile.base 基镜像）
├── admin-console/    Vue 3 + Vite PC 管理端（vite.config.ts 固定 :5175）
├── miniprogram/      uni-app 用户小程序（vite.config.mjs 固定 :5174）
├── mobile-admin/     uni-app 移动管理端（vite.config.mjs 固定 :5173）
├── scripts/          根级启动器、Docker 封装、就绪探测、桌面工具入口
├── docker-compose.yml   postgres + backend 容器编排
├── .env.example      根级公共变量模板
└── docs/             结果文档（含 development-environment.md 本地环境手册）
```

Sources: [docs/development-environment.md](docs/development-environment.md#L96-L109) [docker-compose.yml](docker-compose.yml#L1-L78) [scripts](scripts/start-dev-all.mjs#L1-L39)

## 十、常见问题排查

本地启动的坑基本集中在"路径、编码、进程冲突、工具链定位"四类。下表给出症状、原因与处理，均可从代码与环境文档验证。

| 症状 | 原因 | 处理 |
|---|---|---|
| PowerShell 报 `npm.ps1 禁止运行脚本` | 执行策略拦截 `npm.ps1` | 改用 `npm.cmd run <命令>` |
| 中文文档读取显示乱码 | 终端未按 UTF-8 解码 | `Get-Content -Raw -Encoding UTF8 <文件>` |
| 微信开发者工具拒绝加载页面 | 两端误用同一 AppID 或被清空为 `touristappid` | 用各自独立 AppID（`wx22adb9162e896132` / `wx545d8668053b84a8`） |
| 后端 `ECONNREFUSED` | 容器后端未起或端口被占用 | 先 `docker:up` 或 `dev:all`，用 `/ready` 确认 |
| 3001 端口冲突 | 同时启动容器后端与宿主后端 | 二选一：容器形态 `docker:up` 或宿主形态 `dev:all` |
| HBuilderX / 微信 CLI 找不到 | `.env` 未配置路径 | 设置 `HBUILDERX_PATH` / `WECHAT_DEVTOOLS_PATH`，再跑 `toolchain:readiness` |
| 依赖重装后恢复鸿蒙告警 | `uview-plus` 平台识别丢失 | 各端 `postinstall` 会自动补 `harmony` / `harmonyos` / `ohos` 识别 |

Sources: [docs/development-environment.md](docs/development-environment.md#L111-L121) [docs/development-environment.md](docs/development-environment.md#L187-L195) [scripts/wait-for-backend.mjs](scripts/wait-for-backend.mjs#L1-L21) [scripts/toolchain-readiness.mjs](scripts/toolchain-readiness.mjs#L1-L82)

关于并发迁移失败的恢复（仅限含 `CREATE INDEX CONCURRENTLY` 的两个索引迁移），属于数据库运维而非四端启动的常规流程，细节以本地环境手册为准，不要在本地开发中把它当作通用迁移模板 [docs/development-environment.md](docs/development-environment.md#L1-L7)。

## 十一、下一步阅读

本页建立了"四端如何在本地跑起来"的操作基线。接下来建议按目录顺序推进：先看 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin) 了解启动后如何验证，再看 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie) 厘清各端调用边界，随后进入深入解析部分的 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)、[后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi) 与 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing)。若需要端内工程的实现细节，转到前端实现分组的 [PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou)、[小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou) 与 [移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue)。