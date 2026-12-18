# 本地环境与验证

**开发交付口径：** 日常本地启动必须提供当前实施计划中的完整功能。取还车服务默认进入「服务项目 / 服务单」，后端及管理端、移动端的本地配置均启用新版。仅迁移菜单、仅合入代码或仅在隔离测试中打开开关，不算开发交付。发布审批、灰度及真机现场验收单独记录，不用于推迟本地功能。旧环境更新配置后须重启前后端，静态产物须重新构建。

## 取还车服务：停接新单与存量收尾

已有新版服务单未办结时，不要用关闭模块总开关代替停接新单。保持 `HANDOFF_SERVICES_ENABLED=true` 和已有前端办理入口，后端配置 `HANDOFF_SERVICES_PAUSE_INTAKE=true`：新外部委托返回 409，平台不建新计划、也不扫描漏派；已成功开出的委托使用原请求编号重试仍返回原单。门店继续办已有单，财务继续对账和冲正。新单不会自动转给旧引擎。

恢复前先核对暂停期间的租赁订单、已生成服务单和旧合作服务记录。若保留 `HANDOFF_SERVICES_CUTOVER_AT`，解除停接后，仍符合条件的待交车订单可能被补派，包括暂停期间创建的订单；不要只凭恢复时间判断哪些单归新版。清空该时间只会停历史扫描，不会停实时派单。以上仅为配置说明，不授权切换生产环境。

## 2026-11-11 本机 MySQL 恢复结果

- 本机重新部署官方签名 Oracle MySQL 8.4.13，监听 `127.0.0.1:13307`，沿用项目现有私有连接配置。
- 从 `backend/storage/db-backups/daodao_dev-before-migration-20261110-070116.sql` 恢复到独立新目录；恢复时 194 表、534 行。旧数据目录及 SQL 备份保留，未执行开发库自动播种或重置。
- 恢复后审查并显式执行 `npm.cmd --prefix backend run prisma:deploy`，7 条待迁移均应用成功；本次备份恢复不是自动测试。
- 当前以隐藏后台进程运行，尚未注册 Windows 系统服务或设置开机自启。手工启动入口 `C:/Users/luck/AppData/Local/daodaorv-mysql/start-mysql.ps1`，正常停止入口为同目录 `stop-mysql.ps1`。该目录私有凭证不得提交仓库。
- 自动化测试仍仅使用按次创建并清理的 `daodao_test_run_*` 临时库；开发库不可用作测试库。系统服务注册需管理员环境，不能把当前进程运行描述成系统服务已完成部署。

## 当前开发流程：本地 MySQL + 本地 Node.js（2026-11-01 复核）

PC 管理端由 Vite 运行，后端由本机 `tsx watch` 运行，数据库使用 Windows 本地 MySQL 8.4。日常开发和隔离测试均不需要 Docker Desktop。以下历史章节中的“Docker 唯一流程”“修改后必须重建镜像”和 PostgreSQL 连接要求已被本节取代。

| 组件 | 本机地址 / 配置 |
| --- | --- |
| PC 管理端 | `http://127.0.0.1:5183` |
| Node.js 后端 | `http://127.0.0.1:39217`，API 前缀 `/api` |
| MySQL | 本机服务 `MySQL`，当前监听 `127.0.0.1:13307`，版本 8.4 |
| 开发数据库 | MySQL `daodao_dev`，连接保存在未纳入版本控制的 `backend/.env` |
| 管理端连接 | `admin-console/.env` 的 `VITE_API_BASE_URL=http://127.0.0.1:39217/api` |

2026-11-01 实测后端 `39217/ready` 与 PC `5183` 均返回 200；后端端口可由根 `.env` 或当前 shell 的 `BACKEND_PORT` 覆盖，以 `dev:status` 实际输出为准。`3201/5175/3307` 是旧环境记录，不能当作当前地址。独立 Next 体系已按用户选择退役；同日资源核验时，本机 MySQL 除系统库外仅有 `daodao_dev`，历史库 `daodao_rv_next_dev`、`daodao_test` 和临时测试库均不存在，本次未执行删库。

### 启动与状态

节假日日历由后端从聚美年度接口同步；仅在忽略的 `backend/.env` 配置 `JUMEI_HOLIDAY_APPCODE`。后端启动时及此后每日检查：当年数据按中国时间每个自然月更新一次；下一年度从每年 9 月起纳入检查，成功取得后每月更新一次。未成功取得的年份继续尝试，下游日历不显示该年份的节假日提示。接口内部仍以 `unknown` 区分未取得数据与普通工作日。平台管理员可使用 `POST /api/admin/v1/holidays/sync?year=YYYY` 主动刷新；此操作只重建指定年份的日历快照，不改变订单价格。

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
Get-Service MySQL
npm.cmd run dev:status
npm.cmd run dev:all
```

`dev:all` 和 `dev:refresh` 均先只读确认 MySQL 连接及迁移状态，再检查后端和 PC 管理端：健康的已运行服务直接复用，只启动缺失的一端；两端都健康时直接返回成功。迁移待执行或连接失败时停止；启动器不会自动迁移、播种、清表或覆盖旧进程。后端和管理端也可以分别使用 `npm.cmd run dev:backend`、`npm.cmd run dev:admin` 启动。环境变量示例见根目录及 `backend/.env.example`，真实账号配置只放本机私有 `.env`。

### 数据库迁移与原库恢复点

Prisma 当前 provider 为 `mysql`。原 PostgreSQL 的 200 条迁移完整归档到 `backend/prisma/postgresql-migrations`；MySQL 使用独立基线及业务约束迁移，不能把旧 PostgreSQL SQL 对 MySQL 重放。新迁移需先在临时库验证，再审查开发库影响并按需备份后执行 `npm.cmd --prefix backend run prisma:deploy`。

一次性转换工具为 `node backend/scripts/import-postgres-development.mjs`：默认只读预检和备份；`--apply` 仅允许向本地空的 MySQL `daodao_dev` 导入；`--verify` 只读比对源/目标。工具生成 PostgreSQL dump、源 JSON 和迁移校验结果，保存路径为被忽略的 `backend/storage/db-backups/mysql-conversion-*`。2026-10-21 曾保留源 PostgreSQL 容器、卷和镜像作为恢复来源；2026-11-01 本机未发现 Docker CLI、常见安装/数据目录或 Docker 服务，且 `backend/storage/db-backups` 不存在，无法确认该历史恢复点当前可用。恢复前须重新定位并验证真实备份，不能直接按历史记录操作。恢复旧 PostgreSQL 后端必须使用改造前的代码版本和原 PostgreSQL schema，当前 MySQL 后端不能直接连旧库。

### 自动验证

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd --prefix admin-console run build
npm.cmd test
```

根级 `npm test` 包含运行脚本门禁、后端、三端单元测试及隔离 HTTP。所有可写自动化通过 MySQL 创建本次 `daodao_test_run_*` 临时库，测试后精确删除并查询确认；禁止指向开发库播种或执行可写测试。HTTP 测试使用独立动态端口，写入前核对 `/ready/identity` 的临时库身份，拒绝当前开发端口 39217、自定义开发端口及旧端口 3001、3201。PC 浏览器、小程序真实契约和移动端探针统一由 `npm.cmd run test:isolated-http` 编排。

Docker Compose 已切换为 MySQL 8.4 拓扑（服务名 `mysql`、容器 `daodao-mysql`、数据卷 `daodao-mysql-data`、宿主端口默认 13307），`docker-compose.yml` 与服务器发布入口不再引用 PostgreSQL。当前开发验收仍以本机 Node/Vite 为主，不依赖 `docker:up`；三个工作流统一使用 MySQL 8.4，`deploy-production.yml` 的验证与服务器备份链路均为 MySQL。生产切换仍须单独完成整库备份恢复演练、真实生产账号验收后才会启用。小程序及移动管理端产物仍由 HBuilderX 生成，真机与第三方验收独立记录。

迁移基线复查可在配置好本机隔离测试源后执行 `node scripts/verify-w0-migrations.mjs`，PR 质量门禁也运行此命令。脚本在新建临时库上完成全量迁移，核对 MySQL 8.4、指定 12 条迁移的校验和与结构标记，并确认二次部署没有改变迁移台账。随后用 Prisma 从部署后的数据库比较到当前模型，只读取差异 SQL。指定索引和外键出现反射差异时，必须以 MySQL 原生 DDL 核对实际定义。已退役众筹的六张表及其列明的出站外键由单独迁移清理。其他差异或 Prisma 错误均阻断门禁。脚本退出时精确删除本次临时库并确认已清理。

### 2026-10-21 交付验收结果

- `npm.cmd run lint`、`npm.cmd run typecheck`、PC `build`、`prisma generate` 均退出 0。
- 根 `npm.cmd test` 完整退出 0：后端 181 文件/963 项，PC 单元 124 文件/850 项，运行脚本门禁 78 项；其余端测试与隔离 HTTP 也完成，真实 Chromium 页面 26 项全部通过。完整本机日志在忽略目录 `.codex-dev-logs/local-mysql-final-test.log`；此为本地证据，不代表 GitHub Actions 或生产验收。
- MySQL 专项在单独临时库验证 200 个 JSON 字段、中文长文本、二进制唯一性、条件唯一约束、36 个 CHECK、8 个触发器及事务回滚；退出 0，并查询确认该次临时库已删除。日志 `.codex-dev-logs/local-mysql-schema-verification.log`。
- 开发数据恢复点 `backend/storage/db-backups/mysql-conversion-2026-10-21T14-11-00-680Z`：182 表、314 行逐行哈希一致，278 个外键关系通过。恢复点包含 PostgreSQL dump、源 JSON 和 `verification.json`，不得提交版本库。开发库不执行测试 seed/reset。
- `dev:all` 已实际启动本机 Node/Vite；`dev:status` 确认后端 3201、PC 5175 均 HTTP 200，MySQL 8.4.9、迁移同步。3201 的监听者为本机 Node，不是 Docker 端口转发。
- 索引 MCP 先前超时并留下索引工作进程；核对身份后仅停止该索引工作进程，以同一 `ocbi index --host codex` 增量刷新成功，再用 MCP `index_status` 确认当前分支 `codex/合作商相关` ready（32,186 chunks）。第三方 uview `u-scroll-list/other.js` 解析跳过，不影响本批业务代码定位。
- 原 PostgreSQL 开发后端保持停止，数据库容器、卷和镜像保留作为恢复来源；本次没有推送、发布或转换生产数据库。现存 GitHub 工作流仍为旧 PostgreSQL 验证/发布拓扑，不适用于当前 MySQL 分支，后续启用前需单独转换验收，不得把本地通过当作远端 CI 已通过。

## 历史环境记录（2026-10-21 前，非当前启动指令）

## 2026-10-16 合作与服务验收运行边界

合作与服务本地验收必须使用本批实际后端端口和隔离测试编排器：开发容器内部后端仍为 `3001`，当前宿主机约定为 `3201`；写入型后端契约测试和 `test:isolated-http` 只允许使用本次创建的 `daodao_test_run_*` 临时库，不得写入 `daodao_dev`。启动前先运行 `npm.cmd run dev:status`，确认 Docker、数据库、迁移和 `/ready` 均通过；Docker 不可用时应停止并报告阻断，不应把前端单元测试结果当作端到端验收。

## Docker Desktop 启动、重建与调用（历史 PostgreSQL 流程）

### 先确认 Docker Desktop 和 Linux 引擎

本项目使用 Docker Desktop 的 Linux 容器引擎，必须从仓库根目录执行命令：

```powershell
docker version
docker context show
docker compose version
```

`docker version` 必须同时出现 `Client` 和 `Server`，`docker context show` 必须是 `desktop-linux`。如果 Docker CLI 存在但只有 Client，或出现 `dockerDesktopLinuxEngine` pipe 不存在，说明 Docker Desktop 尚未完全启动，不是“没有安装”。打开 Docker Desktop，等待 Engine running 后再重试；必要时执行 `docker context use desktop-linux`。不要切换到 `default` 上下文绕过错误，也不要使用 `docker compose down -v`。

### 后端修改后的强制重建命令（历史，不适用于当前 MySQL 后端）

只要修改了 `backend/src`、`backend/prisma`、`backend/Dockerfile`、后端依赖、迁移或后端运行配置，必须执行：

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm.cmd run docker:up
npm.cmd run docker:ps
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3201/ready
```

`npm.cmd run docker:up` 是项目唯一的后端容器刷新入口，固定执行：准备本地基础镜像、启动并等待 PostgreSQL healthy、检查容器归属、只读检查 Prisma migration status、使用当前工作区源码执行 `docker compose up -d --build backend`，最后等待 `/ready` 200 并输出实际镜像 ID。它不会删除数据库卷，不会 reset、seed 或清空 `daodao_dev`；pending migration 必须先审查影响后再执行受控迁移。

### 端口和 PC 管理端

Compose 容器内后端始终监听 `3001`，Windows 宿主机使用 `BACKEND_PORT=3201` 映射为 `3201 -> 3001`。PC 管理端调用容器后端时使用：

```powershell
$env:VITE_API_BASE_URL='http://127.0.0.1:3201/api'
npm.cmd run dev:admin
```

`npm.cmd run dev:all` / `dev:refresh` 是宿主机 `tsx watch` 后端流程，不会自动重建 Docker 镜像；后端代码已经进入容器验收范围时，不要用它们代替 `npm.cmd run docker:up`。

### 工作区归属和旧容器

多个工作区不能共用一个固定容器名而不核对来源。检查容器是否属于当前仓库：

```powershell
docker inspect daodao-postgres --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'
docker inspect daodao-backend --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'
```

路径应指向当前 `git rev-parse --show-toplevel`。发现旧工作区容器时，先核对挂载卷，再只移除旧容器实例，由当前 Compose 重建；禁止删除卷：

```powershell
docker inspect daodao-postgres --format '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{end}}'
docker rm -f daodao-postgres
npm.cmd run docker:up
```

`docker rm` 只删除容器实例，不等于删除数据卷；严禁追加 `-v`，严禁使用 `docker system prune` 或模糊批量删除。

### 常见错误分类

| 现象 | 实际含义 | 处理 |
| --- | --- | --- |
| `docker` command not found | CLI 不在 PATH | 检查 Docker Desktop 安装和 Docker CLI PATH |
| `dockerDesktopLinuxEngine pipe ... not found` | Docker Desktop/Linux 引擎尚未就绪 | 打开 Docker Desktop，等待 Engine running，再检查 `docker version` |
| 只有 Client 没有 Server | CLI 可用但引擎不可用 | 不执行 Compose，先恢复 Linux 引擎 |
| 容器 Up 但 `/ready` 失败 | 后端仍在迁移/启动，或镜像异常 | 查看 `docker logs --tail 120 daodao-backend` |
| `/ready` 200 但代码像旧版本 | 容器未重建或连接到旧工作区容器 | 执行 `npm.cmd run docker:up`，检查镜像 ID 和 working_dir |
| 端口 3001 绑定失败 | Windows 保留端口范围限制 | 保持容器端口 3001，使用宿主 `BACKEND_PORT=3201` |
| migration pending | 当前数据库落后于源码 | 停止启动，审查迁移后执行受控 migration，不用 reset/seed 绕过 |

## 路径定位约定

本文所有仓库命令都以当前 Git 工作副本的根目录为基准，不依赖固定盘符。先在当前工作副本的根目录或任意子目录打开终端，再执行：

```powershell
$repoRoot = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or -not $repoRoot) { throw '请先进入当前项目的 Git 工作副本' }
Set-Location -LiteralPath $repoRoot
```

`git rev-parse` 不能从仓库外自动发现项目。若终端位于仓库外，先通过文件管理器或开发工具打开当前工作副本并在该目录启动终端；不要把旧机器的盘符或目录名复制为操作目标。

## 历史数据库政策（2026-10-12，当时使用 PostgreSQL）

当前 PostgreSQL 实例仅保留开发库 `daodao_dev`（另有系统库 `postgres`）。不得对 `daodao_dev` 执行 seed、reset、可写契约测试或测试迁移。`npm --prefix backend test` 现在每次创建并清理带 `daodao_test_run_` 前缀的临时库；真实 HTTP 验收使用 `npm run test:isolated-http`，由同一编排器选择可绑定的本机端口启动测试后端并核验其实际数据库身份。该流程不会触碰 `daodao_dev`。未通过隔离编排器时，小程序 `test:contract` 只跳过真实 HTTP 套件；即使单独以真实 HTTP 模式调用，也必须在任何 seed 前用隔离令牌向目标后端 `/ready/identity` 核对本次临时库，身份不一致即拒绝。历史 `daodao_test` 已删除，旧的固定测试库命令不得恢复或重用。

### 调用与连接规则

| 用途 | 数据库与入口 | 禁止事项 |
| --- | --- | --- |
| 日常开发、受控人工验收 | 唯一长期项目库 `daodao_dev`；由本地开发后端/Compose 使用 | 不通过自动测试脚本 seed、reset、清表或改写 |
| lint、typecheck、纯单元及只读检查 | 不创建测试库；只读检查须确认目标 | 不为图省事把会写入的检查归为只读 |
| 后端写入型自动测试 | 从仓库根目录执行 `npm.cmd --prefix backend test`，由编排器按次创建、迁移、播种和回收 `daodao_test_run_*` | 不手填 `daodao_dev` 或固定 `daodao_test` 为 `TEST_DATABASE_URL` |
| 浏览器、小程序真实 HTTP 与移动端隔离探针 | 从仓库根目录执行 `npm.cmd run test:isolated-http`；独立测试后端和本次临时库身份一致 | 不复用开发后端、开发端口或已有前端服务 |

根级 `npm.cmd test` 包含上述写入型批次，因此也必须满足临时库条件。测试编排器负责注入本次数据库连接；不要将测试 `DATABASE_URL`、`TEST_DATABASE_URL` 或隔离令牌持久写进开发 `.env`。开发服务连接异常时先从仓库根目录执行 `npm.cmd run dev:status` 和 `npm.cmd run docker:ps`，核对 PostgreSQL、后端和实际端口，再检查本机环境变量；不要通过切换数据库名掩盖连接问题。当前 `dev:status` 的 HTTP 探针固定检查宿主机 3001；若 Compose 实际映射为其他端口，以 `docker:ps` 显示的映射和该端口 `/ready` 为准，不能仅凭 `dev:status` 的 DOWN 判定服务不可用。测试开始前检查目标库名、后端 `/ready/identity` 和连接状态；不一致、连接失败或端口被占用时让测试失败，先排查 Docker/PostgreSQL、端口、环境变量和残留测试进程，不得自动回退到 `daodao_dev`。异常退出后先确认测试后端已停，再只读核对本次临时库是否残留；编排器会尝试精确清理本次库，但若进程仍占用连接或清理报错，必须报告并人工核实，绝不使用宽泛前缀批量删除。正式运营前可另行规划开发数据整理，但不能用未来清理替代当次测试隔离。

## 临时 HTTP 验收

从当前工作副本根目录运行 `npm.cmd run test:isolated-http`。流程新建本次 `daodao_test_run_<标识>` 数据库，应用当前 migration、执行 seed，在可绑定的 127.0.0.1 临时端口启动后端，通过临时 token 的数据库身份探针确认后端连接正确，再顺序运行 PC 管理端 E2E、小程序真实契约和移动管理端就绪/数据库身份 smoke。若同名库已存在，建库会拒绝且不会删除该已有库；只有本次创建成功后，编排器才会在退出时尝试停止测试进程并精确删除本次库。清理失败须核对并报告。移动管理端这一 smoke 只验证后端就绪与数据库身份，不等同于现场任务业务流或 HBuilderX/真机验收。PC E2E 直接运行（包括 `--list`）会在配置加载时拒绝，必须由隔离编排器注入目标；Playwright 不再自行启动或复用后端，前端也不复用已有服务。测试端口不可用、身份不匹配或数据库连接不是本次临时库时，流程必须失败关闭。旧固定 3119 端口位于本机 Windows 排除范围内；历史独立脚本若仍写死 3119，不属于当前统一隔离编排器。

若 PC 浏览器批次因外部服务失败而阻断后续契约，可在当前 PowerShell 会话中设置 `$env:ISOLATED_HTTP_SUITES='mini'` 后重新运行同一命令；仅跑 PC 时设为 `pc`，仅跑移动管理端就绪/身份探针时设为 `mobile`。省略该变量顺序运行三组；其他取值会直接拒绝。单组通过只证明所选组，不能代替完整 HTTP 验收。根目录 `npm.cmd test` 现在包含后端/各端单元测试和本编排器；独立 `npm --prefix mobile-admin test` 不再访问 3001，移动端真实 HTTP 探针由本编排器执行。PC 的独立 `test:smoke` 也会在首次登录前要求显式临时库 URL、匹配的 `DATABASE_URL`、隔离令牌和独立本机后端，并通过该后端 `/ready/identity` 核对库名；默认开发服务会拒绝。

## 2026-10-04 PC、后端与数据库本地刷新

本地快速刷新分为两条明确路径：后端容器验收使用上面的 `npm.cmd run docker:up`，它每次显式重建镜像；宿主机热调试使用 `npm.cmd run dev:all`，它只启动宿主机 `tsx watch` 和 PC Vite，不代表 Docker 镜像已更新。运行前先用 `npm.cmd run dev:status` 确认迁移状态和目标确为 `daodao_dev`，若有待执行迁移，先审查迁移影响并按风险备份。`dev:status` 可查看 Git SHA、源码时间、Docker 容器和 migration 状态；Compose 内部后端端口固定为 `3001`，宿主机端口由 `BACKEND_PORT` 决定，本机使用 `3201`。

小程序端和移动管理端不由根启动器生成产物。H5、微信和支付宝端均使用 HBuilderX 根据当前源码直接重新生成；HBuilderX 的生成结果不纳入 PC/后端本地服务状态判断。

## 2026-10-01 整改质量检查入口

首次安装须在根目录执行 `npm ci`，再安装四端依赖；根目录新增 ESLint、Vue/TS 解析器和 Prettier，CI 已同步根锁文件安装。`npm run lint` 现在执行真实 ESLint、车辆类型同步和移动端结构检查；类型检查仍独立执行 `npm run typecheck`。

`config/eslint-warning-baseline.json` 仅记录既有警告，按文件/规则/消息计数；新增警告与所有错误阻断，存量必须逐模块减少，2026-12-01 到期。uni-app 条件编译的三个文件有具体规则例外；不全局关闭不可达代码检查。

PC 覆盖率使用 `npm --prefix admin-console run test:coverage`，报告位于 `admin-console/coverage`。全 `src` 分母包含未导入的 TS/Vue；高风险域门禁单独检查全部 TS 逻辑及 API，行60%、分支40%。Vue页面组件和E2E验收仍须单独执行，逻辑门禁通过不代表页面已验收。覆盖计算器验证：`node --test scripts/tests/coverage-summary.test.mjs`。

按需格式检查使用 `npm run format:check -- <目标文件>`，不要无目标全仓重排。PC请求层已仅整理格式并跑会话回归；生产构建主包仍约1048kB，性能优化尚未完成。

## 2026-09-21 PC菜单治理验证

PC 管理端固定使用 http://localhost:5175；用户 H5 固定使用 http://localhost:5174；移动管理端 H5 固定使用 http://localhost:5173。后端固定使用 http://127.0.0.1:3001。真实 Edge 回归使用 `ADMIN_CONSOLE_E2E_BROWSER_CHANNEL=msedge` 及 `ADMIN_CONSOLE_E2E_FRONTEND_PORT=5175`。

全量顺序为后端测试、PC测试、移动管理端、小程序；首轮PC新增路由测试超时，改为隔离页面加载的路由测试后PC644项通过，再执行后两端通过。测试过程未重启后端。当前GitNexus文档指定CLI路径不存在，不能声称已刷新图谱，本轮用直接代码引用与测试确认影响面。


## 合作方资料隔离浏览器验收（2026-09-21）

此历史脚本不再允许直接按旧命令运行。它只接受本次创建的 `daodao_test_run_*` 临时库与隔离令牌，并核对 3119 后端的数据库身份；当前统一隔离编排器尚未接入该脚本，因此本项浏览器验收暂不可复现。历史通过记录仅作追溯，不得写入或重置保留库 `daodao_dev`。

验证真实登录、档案录入、提交与审核、身份保存、脱敏结算账户、车辆来源绑定及比例、刷新后读取与数据库核对。账户还覆盖编辑时账号输入为空、完整新账号保存、银行资料刷新持久化、停用后列表移除及数据库软停用。营地和旅游覆盖供应商身份、80%自定义比例、生效/失效时间、刷新后资源关联及数据库保存。结束关闭本次服务，仅清理本次创建的合作方及关联数据。已通过；该脚本不覆盖订单支付、退款、正式对账或真机。

生产 PC 管理端、后端和数据库表结构由 GitHub Actions 发布；操作、隔离测试库、备份和失败恢复以[GitHub 自动发布与宝塔部署](github-actions-baota-deployment.md)为准。本地未提交改动不会发布，小程序继续独立发布。

## 合作财务隔离验证（2026-09-18）

续增迁移`20260918000500_cooperation_finance_adjustments`，原累计收款和减免不改写，新增退款/冲销计数及原申请关联约束，数据库按净额限制余额。该历史批次仅在当时的隔离库执行；不要通过回滚字段删除已审批财务历史。浏览器脚本已覆盖线下退款登记、收款冲销、减免撤销和两人复核，账单截图包含净额与累计数。新增调整权限须单独配置，未修改真实账号。

迁移`20260918000400_cooperation_finance`新增唯一服务账单、申请/复核、余额限制和有效到账流水防重，仅应用隔离库。`private-cooperation-finance`位于上传目录的同级私有目录，新增`daodao-cooperation-finance-private`持久卷映射`/app/storage/private-cooperation-finance`；备份须包含数据库与该卷，不挂公开静态站点。

`scripts/verify-cooperation-finance.mts` 是历史浏览器验收脚本，当前统一隔离编排器尚未接入，不能直接运行。脚本现要求一次性 `daodao_test_run_*` 临时库、隔离令牌与 3119 后端数据库身份一致。以下记录仅为历史验收结果，不代表当前已重新运行。

根级lint/typecheck/test、PC构建、真实浏览器与Compose配置验证通过；没有生产迁移、真实收款或容器重建。财务新增权限需按人员职责配置，禁止为绕过双人复核共享账号。此批仅改PC财务及后台接口，现场/客户财务隔离由真实接口测试覆盖，不代表新增真机验收。

## 成组取还隔离验证续增（2026-09-18）

迁移 `20260918000300_cooperation_handover_pair` 为服务单增加单组费用与形成时间，并限制完成状态及375元单位；只应用隔离测试库。既有浏览器脚本设置 `COOPERATION_TEST_HANDOVER=true` 可验证成组预约、委托确认、现场取车节点、未完成不出费用和统一验收入口。完整双角色签署、顺序与重试金额校验在 `backend/tests/cooperation-parking.contract.test.ts` 执行。与停车共用双开关，仍默认关闭。

## 独立合作停车执行验证（2026-09-18）

第七项合作验收迁移 `20260918000200_cooperation_parking_execution` 仅应用本地隔离测试库，增加服务授权、实际区间、任务关联和在场冲突约束。未部署生产。四端需同时启用合作业务及统一验收开关（客户端为对应 `VITE_` 名称），默认均关闭。

历史浏览器脚本 `scripts/verify-cooperation-services.mts` 的停车模式使用 `COOPERATION_TEST_PARKING=true`；当前尚未接入统一隔离编排器，不得直接运行。它只接受一次性临时库、隔离令牌及匹配的 3119 后端数据库身份。

## 合作服务预约隔离验证（2026-09-18）

本节为历史验收记录；固定测试库已删除，不能作为脚本写入目标。重新验收须先将脚本接入统一临时库编排器，完成迁移、播种、身份探针及自动清理，再开启业务开关；不得指向开发服务。

`scripts/verify-cooperation-services.mts` 的旧直接运行命令已停用。该脚本历史上使用 Edge 验证预约创建、北京时间和持久化；重新验收必须通过尚待接入的临时库编排器执行，不得对保留库运行。

本轮根lint/typecheck/test及PC正式构建通过；浏览器验证通过。脚本使用服务端真实用户资料和权限初始化登录状态，不用空权限会话代替真实登录。未做生产迁移、部署或实体设备验证。

## 统一验收隔离编译验证（2026-09-17）

客户小程序及移动管理端新增签字页面已通过HBuilderX 5.24的微信构建。独立编译须使用安装目录`plugins/node/node.exe`，工作目录为`plugins/uniapp-cli-vite`，调用`node_modules/@dcloudio/vite-plugin-uni/bin/uni.js build -p mp-weixin`；设置`UNI_INPUT_DIR`为目标工程、`UNI_OUTPUT_DIR`为新建临时输出位置。直接使用系统Node或从项目目录调用会出现依赖解析、缓存字节码不兼容，不能据此修改业务依赖。

复现命令：`npm.cmd run verify:acceptance:wechat`。脚本查找已安装HBuilderX及其配套运行时，逐端构建至新建临时目录，并核对客户首页仍为原首页、验收页与签字组件进入产物。可追加`-- miniprogram`或`-- mobile-admin`仅验证一个端。

测试新增验收界面时设置`VITE_UNIFIED_ACCEPTANCE_ENABLED=true`，后端需对应开发开关；所有开关默认关闭。编译验证不代表微信开发者工具交互、真机签字或实体打印完成；原有调试产物不覆盖。

Compose透传`UNIFIED_ACCEPTANCE_ENABLED`和`COOPERATION_MANAGEMENT_ENABLED`，默认均false；车况及纸签私有媒体使用独立持久卷`daodao-acceptance-private`挂载到`/app/storage/private-vehicle-acceptance`，避免重建容器丢失签署证据。数据库备份须与该媒体卷一并保存。本轮仅更新配置，未重建运行容器或执行生产迁移。

`npm.cmd run verify:acceptance:print`使用本机Edge无头浏览器检查A4与80mm预览，检查照片加载、脚本文本转义和横向溢出并保存临时截图；可通过`ACCEPTANCE_TEST_BROWSER`指定已安装的Playwright浏览器通道。本次两种布局已查看截图，无横向裁切；不验证PDF分页或实体打印。

### 电子合同运行配置

2026-09-18用户修正公网后端域名为`https://zulin.daodaorv.com`。本地根环境已配置完整回调`https://zulin.daodaorv.com/api/integrations/junziqian/callback`，沙箱发起仍关闭；原zuche域名不再作为本项目回调目标。此配置不代表公网已经部署新接口，也不代表君子签签署页面的小程序业务域名已配置。

正确域名同日预检：HTTPS证书有效至2026-12-16；首页200，`/ready`虽200但为SPA页面，不是健康响应；`/api/ready`返回200及`data.status=ready`。回调空表单POST返回404，后端报`Route POST:/integrations/junziqian/callback not found`。现有Nginx的`location ^~ /api/`指向`http://127.0.0.1:3101/`，会移除`/api`；本项目回调需要保留该前缀。修复宜对回调增加精确location保留完整URI，不能盲改全局/api规则影响现有客户端。HTTP首页仍200、不跳HTTPS；配置中497重定向目标也有错误的PowerShell对象字符串，需备份后修正并验证。

生产Docker项目目录`/opt/daodaorv-prod`；`daodaorv-prod-backend`及`daodaorv-prod-postgres`运行中，后端仅映射`127.0.0.1:3101`到3001，数据库无公网端口。合同卷已挂载`/app/storage/private-contracts`。本轮宝塔工具仅开放读取，无配置写入、文件上传、备份执行或容器更新工具；未变更远端、未执行迁移或发布。数据库备份、远端凭证状态和实际签署仍未核验。当前代码硬性限制君子签sandbox，需正式凭证与生产协议适配/测试后方可启用生产签约，不把沙箱密钥投入生产签署。

新增迁移`20260918010000_electronic_contracts`，须先迁移目标数据库再启动当前后端。沙箱凭证仅在忽略的环境文件中配置。`JUNZIQIAN_SIGNING_ENABLED`默认false；启用前须企业审核通过、准备真实测试签署人，并配置`JUNZIQIAN_CALLBACK_URL=https://实际后端域名/api/integrations/junziqian/callback`。小程序需配置君子签签署页面对应业务域名。

`CONTRACT_PRIVATE_DIR`保存PDF及证据ZIP，禁止设为公开uploads目录；Docker使用独立`daodao-contract-private`卷，数据库和该卷应一起备份。`JUNZIQIAN_DOWNLOAD_HOSTS`仅填官方实际返回且核实过的下载主机，默认`s.junziqian.com`，禁止通配；不跟随重定向。后台30秒同步，归档失败可在PC台账重试同步；发起待核实不得新建替代合同，应先核对供应商台账。未做生产部署、供应商真实签署或真机验证。

## 君子签沙箱（2026-09-17）

根`.env`使用`JUNZIQIAN_ENVIRONMENT=sandbox`、`JUNZIQIAN_APP_KEY`、`JUNZIQIAN_APP_SECRET`、`JUNZIQIAN_ORGANIZATION_EMAIL`。真实值禁止提交；已配置的本地根`.env`由Git忽略。`npm.cmd run contract:check:sandbox`显式读取根`.env`，仅检查鉴权及企业审核，不发合同或通知。

Docker Compose已透传上述环境变量；已有容器须按常规构建/重建流程才能读取新代码及环境。本轮未重建当前Docker后端；使用3012隔离进程验证新诊断路由，不能把测试结果解释为3001旧容器已升级。

本地从根目录启动时须同时读取后端基础环境与根公共环境；验证进程应显式采用隔离测试库。PC检查路由见跨端契约，需要管理员及系统设置权限。君子签采用appSecret摘要鉴权，不要求RSA私钥；`third-party:readiness`指定`CONTRACT_PROVIDER=junziqian`时检查君子签凭证，其他渠道仍保留原检查规则。readiness通过不代表证书、企业授权、模板、HTTPS回调、签署或归档完成。

更新日期：2026-07-27

## 当前可运行工程

- `backend`：Fastify + Prisma + MySQL，负责统一后端接口与合同测试
- `miniprogram`：uni-app 小程序工程，已接真实 API 与合同/冒烟验证
- `admin-console`：Vue 3 + Vite PC 管理端，已接真实管理端接口
- `mobile-admin`：uni-app 移动管理端，已接真实履约与托管核验接口

## 环境前置

- Node.js 18+
- npm
- Docker Desktop（Linux 容器可用）
- HBuilderX
- 微信开发者工具 CLI

工作副本可位于任意目录。以下命令应从本仓库内执行，并用 `git rev-parse --show-toplevel` 定位当前根目录；端目录均相对于该根目录。旧文档中的绝对路径只作历史参考，复制命令前先确认 `Get-Location` 位于预期仓库。

Windows 终端读取中文文档时优先显式指定 UTF-8，例如：

```powershell
Get-Content -Raw -Encoding UTF8 docs\development-environment.md
```

控制台显示乱码不等于文件损坏；涉及业务契约、中文界面文案或结果文档时，先用 UTF-8 重新读取后再下结论。

如果 PowerShell 报 `无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本`，优先在当前会话使用 `npm.cmd` 执行同一命令，例如 `npm.cmd run toolchain:readiness`。不要因为这个执行策略错误去改业务脚本或判断项目依赖损坏。

根级 `.env.example` / `.env` 维护跨工程公共变量：

- `MYSQL_DATABASE`
- `MYSQL_USER`
- `MYSQL_PASSWORD`
- `MYSQL_ROOT_PASSWORD`
- `MYSQL_PORT`
- `BACKEND_PORT`
- `BACKEND_BASE_IMAGE`
- `BACKEND_BASE_IMAGE_SOURCE`
- `BACKEND_BASE_IMAGE_TAR`
- `ADMIN_CONSOLE_API_BASE_URL`
- `MOBILE_ADMIN_API_BASE_URL`
- `MINIPROGRAM_API_BASE_URL`
- `CHANNEL_CALLBACK_SECRETS`
- `WECHAT_PAY_PRIVATE_KEY_PATH`
- `SUPPLIER_PAYOUT_PRIVATE_KEY_PATH`
- `HBUILDERX_PATH`
- `WECHAT_DEVTOOLS_PATH`

默认本地 API 基址为 `http://127.0.0.1:39217/api`，可用 `BACKEND_PORT` 覆盖。

## 推荐启动方式

### 1. 安装依赖

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm --prefix backend install
npm --prefix admin-console install
npm --prefix mobile-admin install
npm --prefix miniprogram install
```

### 2. 启动数据库与后端

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run docker:up
docker compose ps
$backendPort = if ($env:BACKEND_PORT) { $env:BACKEND_PORT } else { '3001' }
Invoke-RestMethod ("http://127.0.0.1:{0}/ready" -f $backendPort)
```

说明：

- `npm run docker:up` 会先准备 backend base image，再启动 `postgres` 和 `backend`
- backend 容器内固定监听 `3001`
- 不要把 backend Docker 默认基镜像改回公共 `node:24-alpine`

### 2.5 测试库准备

测试库迁移与 seed 应由隔离测试流程执行，并先核对数据库名和 HTTP 测试后端的连接目标。历史 `db:reset:test-data` 命令不再作为本地推荐步骤；人工验收数据范围见[测试数据初始化与验收清单](测试数据初始化与验收清单.md)。

### 3. 前端与端内验证

- `admin-console`：`npm run dev`；API 地址必须与当前 `BACKEND_PORT` 对应
- `mobile-admin`：使用 HBuilderX 打开仓库根目录下的 `mobile-admin/`
- `miniprogram`：使用 HBuilderX 打开仓库根目录下的 `miniprogram/`

移动管理端与用户端小程序不能在微信开发者工具中复用同一个 AppID。当前 `mobile-admin` 使用独立 AppID `wx22adb9162e896132`；不要将其清空为 `touristappid`，否则开发者工具会拒绝加载页面。若两个项目误用同一 AppID，微信开发者工具也可能显示页面路径正常但模拟器白屏。

HBuilderX 每次热编译都会直接生成移动管理端运行时；当前不再对生成产物执行任何补丁脚本。移动管理端的 `postinstall` 同时会给 `uview-plus` 补上 `harmony`、`harmonyos`、`ohos` 平台识别，避免依赖重新安装后恢复鸿蒙兼容告警。

HBuilderX 生成的 `unpackage/dist/dev/mp-weixin` 属于可再生构建产物，不作为业务源码或接口事实源；重新生成后直接以本次源码产物导入微信开发者工具，不执行已停用的旧产物补丁脚本。需要定位仓库时，先在当前工作副本内执行 `git rev-parse --show-toplevel`，再使用仓库相对路径。

小程序内置的 `uview-plus` 已对鸿蒙版微信显式识别 `harmony`、`harmonyos` 和 `ohos`。`miniprogram/scripts/sync-uview-plus.js` 会在依赖同步后自动保留这项兼容修复，避免 HBuilderX 报“platform/UA 检测逻辑可能未适配鸿蒙系统”。重新安装依赖后若再次出现该告警，应先确认 `postinstall` 已成功完成，不要直接点击“忽略”。

同一同步脚本也会把 `u-markdown` 的 HTML 标签样式转换为语义 class，避免小程序编译器对 `p`、`h1` 等标签选择器发出不支持告警。业务页面和三方组件新增样式时也应使用 class，禁止重新加入 HTML 标签选择器。

帮助文章和营地详情等 `rich-text` 页面会在富文本节点中写入语义 class，并只通过 class 选择器设置排版。排查类似告警时必须同时扫描 `unpackage/dist/dev/mp-weixin/**/*.wxss`；仅搜索 Vue 源码中的普通 CSS 选择器可能漏掉 `:deep(p)` 编译展开后的标签选择器。

当前验证以源码、HBuilderX 编译结果和微信开发者工具/真机结果为准；不再把旧生成目录监听补丁当作必需运行时。HBuilderX 生成产物发生问题时，应先记录生成版本和实际日志，再修复源码或工具链配置。

微信可能拒绝 CSS 中直接引用 `/static/*.ttf` 的本地字体路径，在线字体也可能出现 `ERR_CACHE_MISS`。若图标显示为方框，应核对当前源码的字体处理脚本、HBuilderX 编译日志和生成产物，不再依赖已停用的运行时监听补丁。

## 推荐验证命令

### 仓库级总闸门

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
# 根 npm test 包含迁移、seed 和写入；只允许每次新建 daodao_test_run_* 临时库，HTTP 后端身份必须匹配，禁止使用 daodao_dev 或既有 daodao_test
```

### 其他常用入口

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run doctor
npm run test:contract
npm run test:smoke
npm run payment:readiness
npm run third-party:readiness
npm run toolchain:readiness
npm run payment:reconciliation-diff
```

`npm run payment:readiness` 用于预发/生产联调前检查真实支付和供应商付款准备度。当前会读取 `CHANNEL_CALLBACK_SECRETS`、`WECHAT_PAY_PRIVATE_KEY_PATH`、`SUPPLIER_PAYOUT_PRIVATE_KEY_PATH` 以及通过 `--settings` 传入的微信、支付宝、线下转账和 `supplierPayout` 配置；微信/支付宝启用时还会检查 `wechat.reconciliationStatementSamplePath` / `alipay.reconciliationStatementSamplePath` 指向的账单样例文件是否可读取、非空且扩展名受控，`.csv` / `.txt` / `.xlsx` 样例还必须包含交易号、金额和状态三类表头字段。文本/HTML 形式 `.xls` 可读，老式二进制 `.xls` 需先转为 `.xlsx`、`.csv` 或 `.txt`。开发环境缺真实商户、付款通道参数或渠道账单样例时返回 blocked 属于预期结果。

`npm run third-party:readiness` 检查短信、微信订阅消息、电子合同与回调所需的环境凭证。地图 Key 改由 PC「系统配置 → 地图服务」在数据库中维护，不再由此环境变量检查脚本判定；地图准备度应查看该页面的 Key 检测状态并使用真实腾讯接口验收。当前开发环境缺真实供应商凭证或 HTTPS 回调时返回 blocked 属于预期结果，不代表代码基线失败。

`npm run toolchain:readiness` 由 `scripts/toolchain-readiness.mjs` 提供，用于 HBuilderX/微信开发者工具和真机冒烟前的代码侧准备度检查。它会检查 Docker CLI、Docker Compose、`HBUILDERX_PATH` 和 `WECHAT_DEVTOOLS_PATH`；不再检查或修改 HBuilderX 生成产物。脚本通过不等于真机权限、基础库和实际扫码/定位/拍照已完成。

如果你希望把浏览器、微信开发者工具和现有验证串成一条入口，可直接使用：

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run desktop:check
npm run desktop:browser
npm run desktop:wechat
npm run desktop:wechat -- mobile-admin open
npm run desktop:wechat -- miniprogram preview
npm run desktop:wechat -- mobile-admin preview
npm run desktop:wechat -- miniprogram auto-preview
npm run desktop:wechat -- mobile-admin auto-preview
npm run desktop:mini -- miniprogram patrol --connect-only --auto-port 9420
npm run desktop:mini -- mobile-admin patrol --connect-only --auto-port 9421
npm run desktop:browser -- patrol
npm run desktop:workflow
```

说明：

- `desktop:check` 先做桌面工具链准备度检查。
- `desktop:browser` 用 Playwright 以可见浏览器运行 PC 管理端 E2E。
- `desktop:browser -- patrol` 会登录 PC 管理端并逐个打开核心路由，截图落到 `output/desktop-patrol/`，用于快速发现白屏、路由断裂和首屏异常。
- `desktop:wechat` 通过微信开发者工具 CLI 打开小程序端 `mp-weixin` 生成产物；`preview` 会把二维码图片、包体信息和执行报告写到 `output/wechat-devtools/miniprogram/`。
- `desktop:wechat -- mobile-admin open` 通过微信开发者工具 CLI 打开移动管理端 `mp-weixin` 生成产物；`open` 可替换为 `preview`、`upload`、`auto`、`auto-preview` 或 `auto-replay`，`preview` 产物写到 `output/wechat-devtools/mobile-admin/`。
- Linux/macOS 上，`desktop:wechat` 读取 `WECHAT_DEVTOOLS_PATH` 指定的可执行文件，也会在 PATH 中查找 `wechat-devtools-cli`。缺少可执行文件时会停止并提示配置。
- 微信开发者工具 CLI 有时会在退出码为 0 时输出 `[error]` 或 `× Automatic Preview`，`desktop:wechat` 会把这类语义失败也标记为失败，并写入 `{command}-report.json`。
- `auto-preview` 会自动追加 `--trust-project`，已验证小程序端和移动管理端可顺序生成 `auto-preview-info.json`；不要并发运行两个微信 CLI 自动化命令，因为本地 IDE 自动化服务默认共用 `127.0.0.1:24680`，并发容易互相抢占。
- 如需指定微信开发者工具自动化端口，可追加 `--port <端口>`；如果 IDE 已经在另一个端口启动，需要先退出微信开发者工具再指定新端口。
- `auto-replay` 适合执行微信开发者工具录制出的自动化用例，可追加 `--replay-all --replay-config-path <配置文件>`；仓库不会伪造录制文件，首次需要在微信开发者工具内录制或维护真实回放配置。
- `desktop:mini` 使用官方 `miniprogram-automator` 深度连接微信开发者工具自动化端口，当前最佳实践是 `--connect-only`：先由仓库已验证的微信 CLI 打开 `auto --auto-port`，再连接 `ws://127.0.0.1:<端口>`，避免 Windows 中文路径下 SDK 直接 `spawn(cli.bat)` 不稳定。
- `desktop:mini -- miniprogram patrol --connect-only --auto-port 9420` 已验证会真实 `reLaunch` 小程序端核心页面：`pages/index/index`、`pages/vehicle/list`、`pages/community/index`、`pages/hosting/index`、`pages/profile/index`、`pages/auth/login`，报告写入 `output/mini-automator/miniprogram/patrol-report.json`。
- `desktop:mini -- mobile-admin patrol --connect-only --auto-port 9421` 已验证会真实 `reLaunch` 移动管理端核心页面：`pages/login/index`、`pages/workbench/index`、`pages/tasks/index`、`pages/hosting/index`、`pages/mine/index`，报告写入 `output/mini-automator/mobile-admin/patrol-report.json`。
- `desktop:workflow` 先检查，再运行仓库测试、PC 浏览器 E2E、微信开发者工具预览，并对小程序端和移动管理端执行 `desktop:mini` 页面巡检。
- 在 Codex in-app Browser 做 PC 管理端本地视觉验收时，优先打开 `http://localhost:5183/`。用户 H5 打开 `http://localhost:5174/`，移动管理端 H5 打开 `http://localhost:5173/`；后端 API 基址默认使用 `http://127.0.0.1:39217/api`。
- 临时交互式浏览器操作可使用已安装的 `agent-browser`：先 `agent-browser open <url>`，再 `agent-browser snapshot -i` 获取元素引用，随后 `click`、`fill`、`screenshot`。批量巡检仍优先用仓库脚本。
- 这套入口依赖本机已安装的 HBuilderX、微信开发者工具 CLI、`agent-browser`、`miniprogram-automator` 和仓库现有 Playwright 依赖，不会替代真机拍照、扫码、定位和人工审核。

`npm run payment:reconciliation-diff -- --internal <finance.csv> --channel-statement <statement.csv|statement.xlsx> --provider wechat` 用于对比 PC 财务 reconciliation 导出 CSV 与微信/支付宝渠道账单样例，当前可识别已匹配、金额不一致、内部缺失、渠道缺失和渠道交易号重复，并为每条差异输出中文 `reviewAction` 处理建议；渠道账单支持 CSV/TXT/XLSX 和文本/HTML 形式 `.xls`。它不下载真实渠道账单，也不写入差异台账。

### 分端入口

```powershell
Set-Location -LiteralPath (Join-Path (git rev-parse --show-toplevel) "backend")
npm run typecheck
npm test
```

```powershell
Set-Location -LiteralPath (Join-Path (git rev-parse --show-toplevel) "admin-console")
npm run typecheck
npm test
# 写入型浏览器验收统一从仓库根目录运行隔离编排器：
npm.cmd run test:isolated-http
```

```powershell
Set-Location -LiteralPath (Join-Path (git rev-parse --show-toplevel) "mobile-admin")
npm run typecheck
npm test
```

```powershell
Set-Location -LiteralPath (Join-Path (git rev-parse --show-toplevel) "miniprogram")
npm run test:contract
npm run test:smoke
```

### 并发索引迁移失败恢复（历史 PostgreSQL 流程，当前 MySQL 不适用）

> 注意：本节是针对 **PostgreSQL 历史迁移** 的事故处置档案，其中的 `pg_get_indexdef`、`CREATE INDEX CONCURRENTLY` 和 `postgresql://` 连接串均只适用于旧 PostgreSQL 库。当前 Prisma provider 为 MySQL，遇到迁移失败时不要套用本节；MySQL 迁移须在临时库重放并按 MySQL 错误诊断。保留本节仅为历史追溯。

本手册只适用于下面两个只含一条 `CREATE INDEX CONCURRENTLY` 的迁移：

- `20260713011000_order_immutability_indexes`
- `20260713012000_order_archive_index`

不要把本流程用于其他迁移。先把 `DATABASE_URL` 指向发生迁移失败的目标库，再确认 Prisma 记录的失败迁移；下面使用 PowerShell，连接串必须替换为目标环境的真实值：

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
$env:DATABASE_URL = 'postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public'
npm --prefix backend exec -- prisma migrate status --schema backend/prisma/schema.prisma
```

先查询两个索引的名称、规范化定义、`indisvalid` 和 `indisready`。查询结果少于两行表示对应索引不存在；`definitionMatches` 只有在 `pg_get_indexdef` 与迁移要求的表、列顺序和默认 `btree` 定义完全一致时才为 `true`：

```powershell
@'
const { PrismaClient } = require(process.cwd() + '/backend/node_modules/@prisma/client')
const prisma = new PrismaClient()

;(async () => {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      c.relname AS "indexName",
      pg_get_indexdef(i.indexrelid) AS "indexDefinition",
      i.indisvalid AS "isValid",
      i.indisready AS "isReady",
      CASE c.relname
        WHEN 'Order_accountId_customerHiddenAt_createdAt_idx' THEN
          pg_get_indexdef(i.indexrelid) = format(
            'CREATE INDEX %I ON %I.%I USING btree (%I, %I, %I)',
            c.relname, n.nspname, 'Order', 'accountId', 'customerHiddenAt', 'createdAt'
          )
        WHEN 'Order_archivedAt_createdAt_idx' THEN
          pg_get_indexdef(i.indexrelid) = format(
            'CREATE INDEX %I ON %I.%I USING btree (%I, %I)',
            c.relname, n.nspname, 'Order', 'archivedAt', 'createdAt'
          )
        ELSE false
      END AS "definitionMatches"
    FROM pg_index AS i
    JOIN pg_class AS c ON c.oid = i.indexrelid
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema()
      AND c.relname IN (
        'Order_accountId_customerHiddenAt_createdAt_idx',
        'Order_archivedAt_createdAt_idx'
      )
    ORDER BY c.relname
  `)
  console.table(rows)
})()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
'@ | node
```

对 Prisma 标记为失败的迁移逐个处理，不要一次猜测两个迁移的状态：

- 索引存在，且 `isValid=true`、`isReady=true`、`definitionMatches=true`：保留索引，将对应迁移标记为已应用。
- 索引存在但 `isValid=false`、`isReady=false` 或 `definitionMatches=false`：不得标记为已应用。先在事务外执行 `DROP INDEX CONCURRENTLY`，再把对应迁移标记为已回滚。
- 索引不存在：无需执行 `DROP INDEX`，直接把对应失败迁移标记为已回滚。

有效且定义完全一致时，仅执行相应的 `--applied` 命令：

```powershell
npm --prefix backend exec -- prisma migrate resolve --applied 20260713011000_order_immutability_indexes --schema backend/prisma/schema.prisma
npm --prefix backend exec -- prisma migrate resolve --applied 20260713012000_order_archive_index --schema backend/prisma/schema.prisma
```

索引无效或定义不一致时，按实际失败的迁移执行对应组。`prisma db execute` 的输入中不得加入 `BEGIN/COMMIT`，确保 `DROP INDEX CONCURRENTLY` 在事务外运行：

```powershell
'DROP INDEX CONCURRENTLY IF EXISTS "Order_accountId_customerHiddenAt_createdAt_idx";' | npm --prefix backend exec -- prisma db execute --stdin --schema backend/prisma/schema.prisma
npm --prefix backend exec -- prisma migrate resolve --rolled-back 20260713011000_order_immutability_indexes --schema backend/prisma/schema.prisma

'DROP INDEX CONCURRENTLY IF EXISTS "Order_archivedAt_createdAt_idx";' | npm --prefix backend exec -- prisma db execute --stdin --schema backend/prisma/schema.prisma
npm --prefix backend exec -- prisma migrate resolve --rolled-back 20260713012000_order_archive_index --schema backend/prisma/schema.prisma
```

索引即使 `isValid=true`，只要 `definitionMatches=false`，也必须按“不一致”分支删除并重建，禁止用 `--applied` 掩盖错误定义。处理完全部失败记录后再继续部署；部署完成后重跑上面的查询，两个索引都必须存在且三个布尔状态均为 `true`：

```powershell
npm --prefix backend exec -- prisma migrate deploy --schema backend/prisma/schema.prisma
```

### Readiness 体检

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run telematics:readiness
```

`telematics:readiness` 用于车联网真实联调前检查系统配置、环境变量和车辆样例：服务商凭证、HTTPS 回调、GPS/围栏/里程/电量/碰撞/拖车/异常移动能力开关，以及至少一台带真实事件时间的绑定车辆。缺真实服务商账号、设备、回调或事件样例时返回 blocked/manual 是预期结果，不代表代码验证失败。

## 当前已验证基线

截至 2026-05-17，以下命令已通过：

- `npm run lint`
- `npm run typecheck`
- `npm test`

其中 `npm test` 已覆盖：

- backend build 与合同测试
- admin-console 单测、真实 API smoke、Playwright E2E 链路
- mobile-admin 结构校验、单测、真实 API smoke
- miniprogram 合同测试与真实 API 冒烟链路

## 已知边界

- 2026-07-26 已使用 `origin/main` 的完整对象库重建当前工作副本 Git 元数据，`git status`、`git diff`、`git fetch` 与 `git fsck --full` 已恢复可用；迁移前损坏的 `.git` 保留在仓库同级备份目录中，当前大量未提交跨端改动继续保留，后续提交前必须按业务节点审计范围，禁止整仓无差别暂存。
- 真机、小程序 IDE、HBuilderX 运行表现仍需人工复核
- 真实支付渠道、真实消息渠道和生产环境配置需要按环境继续联调
- 2026-07-26 Docker Desktop、Linux engine、PostgreSQL 和 backend 已启动并通过 `/ready` 检查；具体安装位置属于本机环境，不写入项目路径基线。
- 2026-07-26 HBuilderX 与微信开发者工具 CLI 的位置由根级 `.env` 中的 `HBUILDERX_PATH`、`WECHAT_DEVTOOLS_PATH` 提供，并通过 `npm.cmd run toolchain:readiness` 检查。小程序端与移动管理端 `manifest.json` 已按远端权威版本恢复；`mp-weixin` 生成产物由 HBuilderX 重新生成，不再执行旧运行时补丁。
- 2026-07-27 根级 `.env` 已把本机 Docker backend 和真实 API smoke 统一指向隔离库 `daodao_test`；`npm.cmd run db:reset:test-data`、PC 管理端测试、移动管理端真实 API smoke、小程序真实合同测试和仓库级总闸门均已通过。Mac 迁移遗留的 `._*` AppleDouble 文件已在 Git 与 Vitest 收集边界排除。
- `docker compose ps` 在受限执行上下文中可能出现噪声告警，交互式 shell 复核结果优先
- PowerShell 执行策略可能拦截 `npm.ps1`；本机已验证 `npm.cmd run toolchain:readiness` 可绕过该问题并正常返回 Docker/HBuilderX/微信开发者工具 readiness。


## 正式小程序支付接入（2026-09-17）

从仓库根目录运行 `npm run payment:online-readiness` 检查配置；凭证、Docker 复现、公网回调和真机验收步骤见[正式支付准备清单](小程序正式支付准备清单.md)。接口事实与未实现能力见[跨端契约现状](contract-sync.md#正式小程序支付接入2026-09-17)。检查通过不等于真实商户联调完成。
## 2026-09-21 合作方浏览器脚本覆盖扩展

新增退回款页面验收要求迁移`20260921000300_supplier_recoveries`。脚本以隔离应付模拟已付款后的应收退费，实际操作图片上传、登记及复核核销，核对核销金额且原付款金额不变；finally清理本次退回款、文件资产及测试图片。该操作不调用银行，不是正式资金验收。最新Edge回归已通过。

运行顺序：先完成Docker重建并等待ready，再执行四端测试，最后运行浏览器脚本。小程序契约会访问3001，不能在全量测试过程中重建/重启后端；本轮曾因此产生ECONNREFUSED，恢复后须补跑受影响的小程序检查。测试和浏览器脚本同样不得并行重种子。

本脚本继续扩展供应商应付调整：隔离准备未付款应付，在PC提交退费依据、复核通过，并核对提交前后应付和实际付款金额。通过后清理调整台账及隔离应付。运行前须已应用`20260921000200_supplier_settlement_credits`迁移；本次根测试、Docker重建和Edge均通过。不实际收款或付款。

历史 Edge 验收曾通过 `scripts/verify-cooperation-partners.mts` 覆盖营地/旅游底价、数据库金额与版本、平台余额及入钱包限制。旧直接运行命令已停用；重新验收须接入一次性临时库编排器。历史记录不代表当前重跑，也不允许写入保留库 `daodao_test`。

合同与协议中心（2026-09-22）：沿用CONTRACT_PRIVATE_DIR及Docker合同私有卷，templates子目录与数据库一并备份；无新增数据库迁移。专项运行 `npm.cmd --prefix backend test -- contract-template-management.contract.test.ts contract-template-registry.test.ts electronic-contracts.test.ts junziqian-signing-adapter.test.ts` 与 `npm.cmd --prefix admin-console test -- contract-center.spec.ts`。测试发布只发生在隔离测试库，不提交君子签。GitNexus配置路径在本机不存在，不能宣称图谱已重建。
