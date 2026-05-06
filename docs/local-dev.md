# 本地联调与验证

更新日期：2026-04-16

## 当前可运行工程

- `backend`：Fastify + Prisma + PostgreSQL，已接通 P0 真实接口。
- `miniprogram`：uni-app 小程序工程，已接通 P0 真实 backend，并具备契约测试与 smoke。
- `admin-console`：Vue 3 + Vite，已接通认证、订单、支付审核最小页面与真实 API smoke。
- `mobile-admin`：uni-app 管理端，已接通工作台、任务中心、订单协同与真实 API smoke。

## 环境前置

- Node.js 18+
- npm
- Docker Desktop（Linux 容器可用）
- HBuilderX
- 微信开发者工具 CLI

根级 `.env.example` 维护跨工程公共变量：

- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_PORT`
- `BACKEND_PORT`
- `BACKEND_BASE_IMAGE`（backend Docker build 使用的本地别名镜像标签）
- `BACKEND_BASE_IMAGE_SOURCE`（真实来源镜像；默认仍指向已验证的 `node:24-alpine` digest，可改为私有仓库 tag 或 digest）
- `BACKEND_BASE_IMAGE_TAR`（可选；指向 `docker save` 导出的基础镜像 tar，`docker:prepare` 会在导入后自动 retag 到 `BACKEND_BASE_IMAGE`）
- `ADMIN_CONSOLE_API_BASE_URL`
- `MOBILE_ADMIN_API_BASE_URL`
- `MINIPROGRAM_API_BASE_URL`
- `HBUILDERX_PATH`
- `WECHAT_DEVTOOLS_PATH`

各端本地 `.env` 当前默认指向 `http://127.0.0.1:3001/api`。

## 启动步骤

1. 安装依赖

```powershell
cd E:\daodaorv\backend; npm install
cd E:\daodaorv\admin-console; npm install
cd E:\daodaorv\mobile-admin; npm install
cd E:\daodaorv\miniprogram; npm install
```

2. 启动数据库与 backend

```powershell
cd E:\daodaorv
npm run docker:up
docker compose ps
```

`npm run docker:up` 会读取根目录 `.env.example` 与 `.env`，并按“命令行环境变量 > `.env` > `.env.example` > 内置默认值”的顺序解析 `BACKEND_PORT`、`BACKEND_BASE_IMAGE`、`BACKEND_BASE_IMAGE_SOURCE` 与 `BACKEND_BASE_IMAGE_TAR`。`docker:prepare` 会先确保 source 镜像已存在，再把它统一 retag 成本地 `BACKEND_BASE_IMAGE`，这样 compose build 不再默认直连公网 `node:24-alpine`。

如果当前机器无法访问 Docker Hub，可选两种兜底：

- 在根目录 `.env` 中把 `BACKEND_BASE_IMAGE_SOURCE` 改成内网/私有仓库可拉取的 tag 或 digest。
- 在根目录 `.env` 中配置 `BACKEND_BASE_IMAGE_TAR=<docker save 导出的 tar 路径>`，然后执行 `npm run docker:prepare` 预加载；tar 中至少要包含 `BACKEND_BASE_IMAGE` 或 `BACKEND_BASE_IMAGE_SOURCE` 之一。

`BACKEND_PORT` 只表示宿主机发布端口；容器内 backend 固定监听 `3001`，避免把宿主端口改为 `3101` 时出现“宿主映射到 3001，但容器内服务监听 3101”的错位。

3. 健康检查

```powershell
Invoke-WebRequest http://127.0.0.1:3001/ready
```

## 推荐验证命令

### 根级

```powershell
cd E:\daodaorv
npm run doctor
npm run test:contract
npm run test:smoke
npm test
```

### backend

```powershell
cd E:\daodaorv\backend
npm run typecheck
npm test
npm run test:contract
```

### miniprogram

```powershell
cd E:\daodaorv\miniprogram
npm run test:contract
npm run test:smoke
```

### admin-console

```powershell
cd E:\daodaorv\admin-console
npm run typecheck
npm test
npm run test:smoke
```

### mobile-admin

```powershell
cd E:\daodaorv\mobile-admin
npm run typecheck
npm test
npm run test:smoke
```

## 当前验证基线

- 根级 `npm test` 已覆盖：
  - backend 全量合同测试
  - admin-console 单元测试
  - mobile-admin scaffold/smoke/真实 API smoke
  - miniprogram `test:contract`
  - miniprogram `test:smoke`
- 根级 `npm run doctor` 当前可通过；`docker daemon` 在受限执行上下文中可能显示 warn，需要用交互 shell 再复核一次 `docker compose ps`。

## 已知限制

- 工作区根目录不是单一 git 仓库根。
- `mobile-admin` 的“build”仍以 HBuilderX 工作流为准，当前自动化验证重点是结构校验与真实 API smoke。
- 小程序真机/微信 IDE 级联调仍需保留，当前自动化重点放在真实接口契约与 API smoke。
## 2026-04-23 Docker 可复现补充

- 推荐入口改为 `cd E:\daodaorv && npm run docker:up`，不要再直接依赖裸 `docker compose up -d --build backend` 作为首选启动方式。
- `npm run docker:up` 会先执行两类预检：
  - 检查 `BACKEND_PORT` 是否已经被非 compose 的本地 backend 进程占用，避免宿主机手工启动的 `node dist/src/index.js` / `npm run dev` 污染 Docker 联调判断。
  - 按 `.env` 解析 `BACKEND_BASE_IMAGE` / `BACKEND_BASE_IMAGE_SOURCE` / `BACKEND_BASE_IMAGE_TAR`，先准备 source，再统一 retag 到本地 build alias。
- 如果当前环境无法直接拉取基础镜像，可在根目录 `.env` 中使用以下兜底变量：
  - `BACKEND_BASE_IMAGE=<本地 build alias，默认 daodao-backend-base:24-alpine>`
  - `BACKEND_BASE_IMAGE_SOURCE=<内网或私有仓库 tag/digest>`
  - `BACKEND_BASE_IMAGE_TAR=<docker save 导出的 tar 路径>`
- 可单独执行 `npm run docker:prepare` 来验证基础镜像是否已就绪。
- 验证命令保持不变：

```powershell
curl.exe -i http://127.0.0.1:3001/ready
docker compose -f E:\daodaorv\docker-compose.yml ps
docker port daodao-backend
```
