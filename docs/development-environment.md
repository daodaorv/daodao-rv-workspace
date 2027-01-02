# 本地环境与验证

适用于 Windows 本机开发和隔离测试，操作入口于 2026-12-26 核对。后端由 Node.js 运行，PC 使用 Vite，数据库为本地 MySQL 8.4。日常启动和测试不依赖 Docker。环境诊断与交付验证分别执行，仓库门禁以 [AGENTS.md](../AGENTS.md) 为准。

## 启动与状态

先进入目标工作副本。通过 `git rev-parse --show-toplevel` 和 `git rev-parse HEAD` 核对根目录及版本。首次安装对照 [.github/workflows/quality-gate.yml](../.github/workflows/quality-gate.yml) 的 Node.js 24 及锁文件安装步骤，依次准备根目录、backend、admin-console、mobile-admin 和 miniprogram 依赖。启动本机 MySQL 8.4 后，参考 [根配置示例](../.env.example) 和 [后端配置示例](../backend/.env.example) 准备私有环境文件。在 `backend/.env` 配置指向本机 `daodao_dev` 的 `DATABASE_URL`，同时检查当前会话有无覆盖。然后从根目录执行下列检查。已有环境排障不必先重装。

```powershell
npm.cmd run toolchain:readiness
npm.cmd run dev:status
```

- 第一条检查 Node、数据库迁移、HBuilderX 与微信开发者工具入口。工具路径可见只证明可定位，需另验登录、编译及实际操作。
- 第二条报告工作副本、版本、服务探针和迁移状态。任一失败可使命令返回非零。两个服务均为 DOWN、数据库迁移同步时，可运行 `npm.cmd run dev:all` 启动。若仅一端 DOWN，先确认另一端属于当前工作副本，再运行相同命令。
- `npm.cmd run dev:refresh` 与 `dev:all` 共用[启动器](../scripts/start-dev-all.mjs)。它先只读核对连接与迁移，复用响应成功的服务，按需启动缺失进程。启动新进程后保留该终端，另开终端检查状态。配置更新后需要重启对应进程，启动器不会自动替换存活进程。探针 HTTP 成功不代表代码版本或业务可用性已经核实。
- 数据库检查失败时，确认本机 MySQL 进程、私有连接、目标库与迁移状态。MySQL 可能由后台进程运行，无系统服务记录不足以判定数据库不可用。启动器不会迁移、播种或清表。
- 可单独运行 `npm.cmd run dev:backend` 或 `npm.cmd run dev:admin`。PC 单独启动时在 `admin-console/.env` 或当前会话核对 `VITE_API_BASE_URL`，默认本机 API 基址为 `http://127.0.0.1:39217/api`。后端单独启动使用其 `PORT` 配置，联合启动器才从 `BACKEND_PORT` 传入端口。
- 端口被占用、探针成功但页面内容不符，或准备复用已运行服务时，先按实际端口列出所有监听进程。以下以默认后端和 PC 端口为例，按每个 `OwningProcess` 读取完整命令行：

  ```powershell
  $ports = 39217, 5183
  $listeners = Get-NetTCPConnection -LocalPort $ports -State Listen
  foreach ($listener in $listeners) {
      $ownerId = $listener.OwningProcess
      $process = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $ownerId"
      "端口 $($listener.LocalPort)，进程 $ownerId"
      $process.CommandLine
  }
  ```

  逐条查看未截断的 `CommandLine`，将实际加载的源码绝对根路径与 `git rev-parse --show-toplevel` 返回的目标根目录比对。`Get-Process`、`npm run dev:status` 和探针成功均不能证明监听进程来自当前工作副本。命令行为空、只含相对路径或无法确认实际源码根路径时，标记为“未知来源”并暂停验收。确认进程归属并处理冲突后，再从目标副本启动，重新核对监听进程、源码路径与探针。

| 组件 | 默认地址与检查位置 |
| --- | --- |
| 后端 | `http://127.0.0.1:39217`。健康探针 `/ready`，业务前缀 `/api`。`BACKEND_PORT` 按当前会话、根 `.env`、默认值依次取值，见[运行配置](../scripts/dev-runtime-config.mjs) |
| PC | `http://127.0.0.1:5183`。启动器为新启动的 Vite 设置 `VITE_API_BASE_URL`，单独启动时自行核对该值 |
| MySQL | 本机示例 `127.0.0.1:13307`，持久开发库 `daodao_dev`。核对 `backend/.env` 及会话覆盖，凭据仅保存在本机私有配置 |
| 小程序、移动管理端 | H5 配置端口分别为 5174 和 5173。由 HBuilderX 根据当前源码出包。核对目标环境、编译时间和接口地址。报告写明“需在 HBuilderX 中人工编译验证”，分列模拟器、真机及第三方验收状态 |

## 自动验证

在当前工作副本根目录逐项执行，任一步失败即停并记录命令、退出码和脱敏首错。前三步为基础门禁，涉及后端、共享契约或数据库再执行第四步。也可按仓库规则使用 `npm.cmd run check:full`，该脚本按 [package.json](../package.json) 顺序在 PC 构建前执行全套测试。

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build --prefix admin-console
```

第四步为 `npm.cmd test`，包含运行脚本检查、后端、三端测试和隔离 HTTP。先确认以下条件。

### 测试数据与 HTTP 隔离

- 静态检查和纯单元测试无需写库。持久开发库只用于开发与受控人工验收，禁止自动化写入、播种或重置。后端专项 `npm.cmd --prefix backend test` 和隔离 HTTP 由编排器按次新建、迁移、播种和回收 `daodao_test_run_*`。不可持久化测试连接或隔离令牌。
- `npm.cmd run test:isolated-http` 在本机动态端口启动独立后端，HTTP 写入前通过 `/ready/identity` 确认本次临时库。任何身份、连接、端口或清理异常均须停止并报告，不改用开发后端。异常退出先核对进程和本批库名，只读确认残留，禁止按前缀批量删除。
- 默认依次运行 PC 浏览器、小程序真实契约、移动管理端就绪与身份探针。PC E2E 需要编排器注入目标。定向排查可在独立终端将 `ISOLATED_HTTP_SUITES` 设为 `pc`、`mini` 或 `mobile` 之一。全量复验前确保未设置该变量。单组通过只证明所选组，移动探针不覆盖现场履约。

### 数据库迁移与恢复

新迁移先在本次临时库验证。持久开发库迁移须单独授权、审查目标与影响、确认回滚方案并按需备份后，方可执行 `npm.cmd --prefix backend run prisma:deploy`。生产环境另行审批。恢复时先核实备份可读性、日期、目标与私有媒体的一致性，历史记录不能证明当前可恢复。

迁移基线复查可在配置好本机隔离测试源后执行 `node scripts/verify-w0-migrations.mjs`，PR 质量门禁也运行此命令。脚本在新建临时库上完成全量迁移，核对 MySQL 8.4、脚本列明的迁移的校验和与结构标记，并确认二次部署没有改变迁移台账。随后用 Prisma 从部署后的数据库比较到当前模型，只读取差异 SQL。指定索引和外键出现反射差异时，必须以 MySQL 原生 DDL 核对实际定义。已退役众筹的六张表及其列明的出站外键由单独迁移清理。其他差异或 Prisma 错误均阻断门禁。脚本退出时精确删除本次临时库并确认已清理。

## 业务配置

节假日日历由后端从聚美年度接口同步；仅在忽略的 `backend/.env` 配置 `JUMEI_HOLIDAY_APPCODE`。后端启动时及此后每日检查：当年数据按中国时间每个自然月更新一次；下一年度从每年 9 月起纳入检查，成功取得后每月更新一次。未成功取得的年份继续尝试，下游日历不显示该年份的节假日提示。接口内部仍以 `unknown` 区分未取得数据与普通工作日。平台管理员可使用 `POST /api/admin/v1/holidays/sync?year=YYYY` 主动刷新；此操作只重建指定年份的日历快照，不改变订单价格。

**开发交付口径：** 日常本地启动必须提供当前实施计划中的完整功能。取还车服务默认进入「服务项目 / 服务单」，后端及管理端、移动端的本地配置均启用新版。仅迁移菜单、仅合入代码或仅在隔离测试中打开开关，不算开发交付。发布审批、灰度及真机现场验收单独记录，不用于推迟本地功能。旧环境更新配置后须重启前后端，静态产物须重新构建。

### 取还车服务停接新单与存量收尾

已有新版服务单未办结时，不要用关闭模块总开关代替停接新单。保持 `HANDOFF_SERVICES_ENABLED=true` 和已有前端办理入口，后端配置 `HANDOFF_SERVICES_PAUSE_INTAKE=true`：新外部委托返回 409，平台不建新计划、也不扫描漏派；已成功开出的委托使用原请求编号重试仍返回原单。门店继续办已有单，财务继续对账和冲正。新单不会自动转给旧引擎。

恢复前先核对暂停期间的租赁订单、已生成服务单和旧合作服务记录。若保留 `HANDOFF_SERVICES_CUTOVER_AT`，解除停接后，仍符合条件的待交车订单可能被补派，包括暂停期间创建的订单；不要只凭恢复时间判断哪些单归新版。清空该时间只会停历史扫描，不会停实时派单。以上仅为配置说明，不授权切换生产环境。

## 专项验证与外部边界

- 工具链检查仅检查本机条件。正式支付另查[正式支付准备清单](小程序正式支付准备清单.md)。配置检查、模拟支付、真实商户回调和实际资金操作分别记录，外部操作须有对应授权。
- 合同 PDF、证据 ZIP 及签署媒体使用私有存储，与数据库协调备份。沙箱鉴权、企业审核、回调可达性、实际签署及归档逐项核验。历史证书、公网域名检查和供应商配置不能证明当前状态。
- 打印预览可用 `npm.cmd run verify:acceptance:print` 检查 A4 与 80 mm 预览。PDF 分页、实体打印与真机签字另验。

## 历史环境记录（仅供追溯，禁止作为当前操作指令）

完整旧稿保存在 Git 提交 `54d7bdaac2071d4bd20918a7b71ff739e9e85d85` 的 `docs/development-environment.md`。可用 `git show 54d7bdaac2071d4bd20918a7b71ff739e9e85d85:docs/development-environment.md` 查阅。旧稿包含 2026 年 7 至 10 月 PostgreSQL 并发索引恢复、Docker 容器归属与端口映射、合作服务和供应商财务验收、合同沙箱、工具链及历史测试数据。旧命令、端口和验收数字均不适用于当前操作。

### 2026-11-11 本机 MySQL 恢复结果

- 本机重新部署官方签名 Oracle MySQL 8.4.13，监听 `127.0.0.1:13307`，沿用项目现有私有连接配置。
- 从 `backend/storage/db-backups/daodao_dev-before-migration-20261110-070116.sql` 恢复到独立新目录；恢复时 194 表、534 行。旧数据目录及 SQL 备份保留，未执行开发库自动播种或重置。
- 恢复后审查并显式执行 `npm.cmd --prefix backend run prisma:deploy`，7 条待迁移均应用成功；本次备份恢复不是自动测试。
- 当日以隐藏后台进程运行，尚未注册 Windows 系统服务或设置开机自启。手工启动和正常停止脚本位于该机的 `$env:LOCALAPPDATA/daodaorv-mysql`，执行前按实际安装位置核对 `start-mysql.ps1` 或 `stop-mysql.ps1`。该目录私有凭证不得提交仓库。
- 自动化测试仍仅使用按次创建并清理的 `daodao_test_run_*` 临时库；开发库不可用作测试库。系统服务注册需管理员环境，不能把当前进程运行描述成系统服务已完成部署。

### 2026-11-01 历史资源复查

当日后端和 PC 探针均返回 200。独立 Next 体系已退役，当次核验未发现历史项目库或遗留测试库，未执行删库。原 PostgreSQL 迁移保存在 `backend/prisma/postgresql-migrations`，禁止在当前 MySQL 重放。

一次性转换工具为 `node backend/scripts/import-postgres-development.mjs`：默认只读预检和备份；`--apply` 仅允许向本地空的 MySQL `daodao_dev` 导入；`--verify` 只读比对源/目标。工具生成 PostgreSQL dump、源 JSON 和迁移校验结果，保存路径为被忽略的 `backend/storage/db-backups/mysql-conversion-*`。2026-10-21 曾保留源 PostgreSQL 容器、卷和镜像作为恢复来源；2026-11-01 本机未发现 Docker CLI、常见安装/数据目录或 Docker 服务，且 `backend/storage/db-backups` 不存在，无法确认该历史恢复点当前可用。恢复前须重新定位并验证真实备份，不能直接按历史记录操作。恢复旧 PostgreSQL 后端必须使用改造前的代码版本和原 PostgreSQL schema，当前 MySQL 后端不能直接连旧库。

### 2026-10-21 交付验收结果

- `npm.cmd run lint`、`npm.cmd run typecheck`、PC `build`、`prisma generate` 均退出 0。
- 根 `npm.cmd test` 完整退出 0：后端 181 文件/963 项，PC 单元 124 文件/850 项，运行脚本门禁 78 项；其余端测试与隔离 HTTP 也完成，真实 Chromium 页面 26 项全部通过。完整本机日志在忽略目录 `.codex-dev-logs/local-mysql-final-test.log`；此为本地证据，不代表 GitHub Actions 或生产验收。
- MySQL 专项在单独临时库验证 200 个 JSON 字段、中文长文本、二进制唯一性、条件唯一约束、36 个 CHECK、8 个触发器及事务回滚；退出 0，并查询确认该次临时库已删除。日志 `.codex-dev-logs/local-mysql-schema-verification.log`。
- 开发数据恢复点 `backend/storage/db-backups/mysql-conversion-2026-10-21T14-11-00-680Z`：182 表、314 行逐行哈希一致，278 个外键关系通过。恢复点包含 PostgreSQL dump、源 JSON 和 `verification.json`，不得提交版本库。开发库不执行测试 seed/reset。
- `dev:all` 已实际启动本机 Node/Vite；`dev:status` 确认后端 3201、PC 5175 均 HTTP 200，MySQL 8.4.9、迁移同步。3201 的监听者为本机 Node，不是 Docker 端口转发。
- 索引 MCP 先前超时并留下索引工作进程；核对身份后仅停止该索引工作进程，以同一 `ocbi index --host codex` 增量刷新成功，再用 MCP `index_status` 确认当前分支 `codex/合作商相关` ready（32,186 chunks）。第三方 uview `u-scroll-list/other.js` 解析跳过，不影响本批业务代码定位。
- 原 PostgreSQL 开发后端保持停止，数据库容器、卷和镜像保留作为恢复来源；本次没有推送、发布或转换生产数据库。当时的 GitHub 工作流使用旧 PostgreSQL 拓扑。当前 CI 以工作树内的工作流文件为准。
