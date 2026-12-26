# GitHub 自动发布与宝塔部署

本文件是 PC 管理端、后端与数据库表结构的唯一发布操作说明。小程序和移动管理端小程序仍独立提交微信平台。

## 当前适用边界（2026-12-04 复核）

| 工作流 | 数据库服务 | 说明 |
| --- | --- | --- |
| `quality-gate.yml` | MySQL 8.4 | runner 内临时服务 + 按次隔离测试库 |
| `unified-reception-test.yml` | MySQL 8.4 | runner 内临时服务 + 按次隔离测试库 |
| `deploy-production.yml` | MySQL 8.4 | 发布链路已统一为 MySQL：验证服务、Prisma provider、服务器备份均一致 |

下文自动发布、服务器、备份和公网验收描述的是当前 MySQL 发布流程。发布前仍须单独核对数据库引擎版本、镜像、迁移、备份恢复演练与回滚方案；未做真实生产账号验收和整库恢复演练前，不把"代码就绪"等同于"生产验收通过"。

## 体检新增发布门禁（2026-10-02）

- 四端发布必须输出同一 commit、同一发布编号和四端健康结果；任一 H5 切换失败时，工作流必须明确整体失败并执行已验证的联合回滚或进入人工恢复，不得把“后端/PC 成功、H5 失败”标记为整体成功。
- 数据库迁移采用向前兼容策略。迁移后健康检查失败时不得自动把数据库降级到旧备份；必须保留迁移状态、旧镜像和人工恢复决策，避免覆盖新业务数据。
- 发布前检查备份空间、媒体备份大小、维护窗口和备份保留策略；同机备份不等于灾难恢复，至少需要定期恢复演练和受控异地副本。
- CI 必须执行运行时依赖审计和镜像漏洞扫描；高危运行时漏洞没有豁免记录和截止日期时不得发布。
- 开发 Compose 默认端口应绑定 `127.0.0.1`；需要局域网联调时必须显式配置，禁止把开发默认密码和 JWT 配置当作生产安全凭证。

## 发布内容与入口

仓库：[daodaorv/daodao-rv-workspace](https://github.com/daodaorv/daodao-rv-workspace)。本地修改只有提交并推送到 `main` 后才成为发布候选；未提交文件不会上传。生产密钥、`.env`、数据库与私有文件不进入仓库。

工作流：`.github/workflows/deploy-production.yml`。生产发布仅允许在 `main` 上手动触发；手动运行默认 `test_only=true`，仅验证。手动正式发布必须输入 `confirm=deploy-production` 和 `test_only=false`。通过检查的代码才可进入部署阶段，失败时在 Actions 查看具体步骤。

```text
提交并推送 main
  → Linux 临时 MySQL 8.4 + 按次创建的隔离测试库
  → lint / typecheck / 四端测试 / PC 覆盖率 / 发布失败恢复测试
  → 构建 PC（VITE_API_BASE_URL=/api）并生成 SHA256SUMS
  → SSH 上传带 commit、run ID、attempt 的唯一发布包
  → 服务器核验哈希与发布入口版本 → 构建后端镜像
  → 暂停后端写入 → 数据库和四个私有文件卷备份
  → prisma migrate deploy → 重建后端 → /ready 检查
  → 原子切换前端 current → 公网版本、首页与资源检查
```

所有后端发布都重建镜像。构建完成后才进入短暂维护期；备份、迁移及启动期间 API 可能暂时不可用，不是零停机方案。发布互斥锁和 Actions concurrency 防止并发部署。

## 服务器与凭证

| 项目 | 当前约定 |
| --- | --- |
| 站点 | `https://zulin.daodaorv.com` |
| ECS | `i-wz9b514b0zrf9tol8hj9`，深圳 |
| 生产 Compose / 私有环境 | `/opt/daodaorv-prod/docker-compose.yml`、同目录 `.env` |
| Nginx 根目录 | `/www/wwwroot/zulin.daodaorv.com/current` |
| 后端端口 | `127.0.0.1:3101` → 容器 `3001` |
| 生产镜像 | `daodaorv-prod-backend:release` |
| 后端基础镜像 | `daodao-backend-base:24-alpine`，禁止改回公共 Node 默认 |
| SSH 登录用户 | `daodaorv_git`，沿用现有 GitHub 账号 |
| 部署目录用户 | `daodaorv-deploy`，保留已有 incoming/releases 目录归属 |
| 固定发布入口 | `/usr/local/sbin/daodaorv-release`，root 所有，SSH 用户仅获该入口 sudo 规则 |

### 容器可信代理与公开接口限流

宝塔 Nginx 经宿主 `127.0.0.1:3101` 转到容器 `3001`。容器看到的 TCP 直连对端可能是网桥网关。后端默认只信任 `127.0.0.1`、`::1` 和等价的 IPv4 映射地址。若网桥未获信任，多个客户端会共用网桥地址的限流额度。生产切换前须经授权完成以下核验。

1. 在现有网络上用 `docker inspect --format '{{json .NetworkSettings.Networks}}' <后端容器名>` 核对网关候选值。通过宝塔入口发起受控请求，在容器网络命名空间用 `ss -nt` 核对本地端口 3001 的实际对端。仅在确认该路径由受控代理独占、其他来源无法绕过代理以相同地址直连时授权。保留宿主环回端口绑定，不改网段。
2. 在 `/opt/daodaorv-prod/.env` 设置 `TRUST_PROXY_CIDRS` 为实测直连 IP，优先单地址，多个地址用逗号分隔。仅专用可信代理网段可用非零前缀 CIDR。禁止通配、布尔值和全网前缀。空值仅信环回，非法值阻止启动。核实生产独立 Compose 的后端 `environment` 含 `TRUST_PROXY_CIDRS: "${TRUST_PROXY_CIDRS:-}"`。仓库 Compose 示例不会自动更新服务器私有配置。
3. 核实 PC、H5 及站点主配置所有反代入口均以 `proxy_set_header X-Forwarded-For $remote_addr;` 覆盖来访头。后端仅对可信直连取最右客户端，忽略左侧历史，非可信连接按对端计数。经授权重建后端容器使环境生效，仅重启旧容器不会注入新值。网桥变化后重新核验。用两个独立客户端核对各自额度，确认就绪后再放量。回退时清空扩展并重建，注意网桥共桶风险。

GitHub `production` Environment 保存 `DEPLOY_HOST`、`DEPLOY_PORT`、`DEPLOY_USER`、`DEPLOY_KEY`、`DEPLOY_KNOWN_HOSTS`、`DEPLOY_PATH`、`ADMIN_SITE_PATH`。数据库密码、JWT、支付及合同密钥仅留在服务器。固定入口使用内部固定生产路径；`ADMIN_SITE_PATH` 保留为原有配置，不允许远程参数改变生产根目录。

**权限边界**：旧配置中两个部署用户仍属于 Docker 组，Docker 组本身具有很高的主机权限；固定 sudo 入口不等于已消除该既有权限。进一步收紧需单独检查其他运维依赖。

## 独立测试库：绝不使用生产连接

三个工作流统一创建 runner 内的 MySQL 8.4 服务，与服务器生产 MySQL 8.4 同引擎。初始 `daodao_dev` 仅提供 runner 内的本机数据库连接。后端测试由 `scripts/run-backend-tests.mjs`、跨端真实 API 测试由 `scripts/run-isolated-http-tests.mjs` 各自按次创建 `daodao_test_run_*` 数据库，在其中迁移、seed、测试并尝试精确回收。工作流不使用固定测试库或生产 Secret，也不对初始库运行写入型测试。

真实 API 编排器启动独立后端并在写入前通过 `/ready/identity` 核对数据库；PC 浏览器、移动管理端和小程序合同检查共用该运行的隔离目标。质量门禁与发布前验证显式安装 Playwright Chromium。发布工作流独立运行完整根级测试和 PC 覆盖率检查；GitHub Actions 的质量门禁与发布仍为并行工作流，生产迁移/恢复边界另按本文件的备份与发布章节核验。

小程序依赖安装现在从 `miniprogram/scripts/uview-overrides/` 重放经审核的 SVG 图标组件，避免 `npm ci` 覆盖适配。该目录是图标覆盖的维护入口，不能只改生成的 `uni_modules` 副本。

## 备份、失败恢复与保留

发布编号：`<40位 commit>-<Actions run ID>-<attempt>`。路径：

- `/opt/daodaorv-prod/incoming/<编号>`：上传包和哈希清单。
- `/opt/daodaorv-prod/releases/<编号>`：后端构建源。
- `/www/wwwroot/zulin.daodaorv.com/releases/<编号>`：前端构建。
- `/opt/daodaorv-prod/backups/<编号>`：私有发布前快照，目录权限 700。

备份必须包含 `production.sql`（mysqldump 单事务快照）、四个实际挂载的 uploads/contracts/acceptance/finance 卷压缩包、Compose、`.env`、旧镜像 ID 和旧前端目标。数据库归档执行 `CREATE TABLE` 结构检查；媒体归档执行目录校验。备份失败立即停止发布并恢复应用。此检查不等于已完成全量数据库灾难恢复演练。

后端以不可变版本标签构建，并记录 commit 镜像标签。失败恢复按旧镜像 **ID** 重建应用，不能按已被覆盖的 `release` 标签恢复。前端通过临时符号链接加原子重命名切换；公网版本、首页内容或资源检查失败时，仅在数据库兼容的前提下恢复旧链接与旧镜像。

### 地址表删除后的失败恢复（2026-12-21）

发布入口在执行迁移前读取当前库的 AccountAddress 表状态。迁移前存在该表，且迁移开始后发布失败时，只有确认表仍存在才会尝试自动回退。表已删除或无法确认时停止后端，禁止自动启动旧镜像。值班人员应核实后端已停、隔离其他写入并保留失败日志。优先前向修复。迁移前表存在时，发布根目录的 .account-address-rollback-blocked 记录首次备份路径。后续发布即使开始时表已不存在，也须保留标记并阻止失败回退。仅创建标记的当次失败且确认表仍存在，或新版本通过全部发布检查，才自动清除标记。无遗留标记且原本无表时仍可正常回退。不得手动移除标记来绕过检查。

确需恢复旧版本时，先申请数据恢复授权，核对本批次备份目录、旧镜像 ID 与版本号。在隔离实例导入 production.sql，核对 AccountAddress 的列、外键、索引、行数与抽样内容，以及同一快照中 _prisma_migrations 的完整记录和校验和。确认删除迁移尚未应用，评估备份后新增写入和媒体卷差异，审批恢复点及数据补偿后再执行受控恢复。不得只建空表、手改迁移记录或直接覆盖在线库。恢复后检查兼容镜像、前端链接、迁移状态和健康端点，再开放写入。

本地可在专用 MySQL 8.4 回环实例上执行 `node scripts/verify-address-recovery.mjs`，确保 mysql 和 mysqldump 已加入 PATH。脚本在按次创建的测试库部署删表前迁移，备份地址表和迁移账本，验证删表、恢复、再次部署与零漂移，不替代生产整库恢复演练。

**数据库不自动降级或恢复**。迁移失败可能已经应用部分迁移，新表结构也可能与旧应用不兼容；需核验迁移状态并修复，不能直接执行 `db push`、`migrate reset` 或导入旧备份覆盖新业务数据。生产发布永不执行 seed/测试/清理脚本。未来破坏性迁移应先做兼容性分阶段发布。

源代码和前端目录保留最新三个发布，并额外保护当前及上一版本和 bootstrap。备份、上传包和回滚镜像暂不自动删除，应定期检查磁盘并将备份同步到独立受控存储；当前仅有同机备份，不能抵御整机丢失。

## 发布脚本及 Nginx 更新

`deploy/server-release.sh` 不是由 SSH 用户直接执行的上传脚本，而是 root 管理的固定入口源文件。发布时校验上传副本与已安装入口一致；修改该文件后必须通过 Workbench 先备份旧入口，完成 `bash -n`，安装 root:root/755 副本，才能运行新工作流。sudo 规则由 `/etc/sudoers.d/daodaorv-release` 管理，变更必须通过 `visudo -cf`。

Nginx 当前主配置包含 `/opt/daodaorv-prod/nginx-routes.conf`，源文件是 `deploy/nginx-routes.conf`：

- `/api/admin/`、`/api/ops/` 保留完整路径。
- 常规 `/api/` 保持现有去前缀规则。
- 君子签回调使用精确 location，保留 `/api/integrations/junziqian/callback`。
- 微信客服消息回调使用渠道设置中生成的 `/api/integrations/wechat/customer-message/:channelAccountId`，由常规 `/api/` 规则转发。应用发布不会自动更新 Nginx include。
- `/uploads/` 交给后端公开上传路由；私有媒体不挂站点目录。
- `index.html`、`version.txt` 不缓存；带 hash 的资源仍按站点规则缓存。

修改配置必须备份后 `nginx -t`，成功才 reload，失败恢复。宝塔面板重新保存站点设置可能重写配置，应复核 `current` 根目录和上述 include；不要在面板直接上传代码覆盖发布目录。

## 如何验收与回退

每次发布核对 Actions 成功、线上 `/version.txt` 对应提交、`current` 目标、后端镜像 commit 标签、`/ready`、迁移状态，以及备份文件完整。首页和受保护 API 可达不等于真实账号完整业务验收；应另用授权账号检查登录和核心列表。

四项隔离恢复测试位于 `deploy/test-server-release.py`，覆盖损坏包提前拒绝、迁移失败、健康检查失败和公网版本不符；测试使用临时目录及假服务，不连接生产。

需要人工应用回退时，依据对应备份中的 `previous-image.txt` 与 `previous-frontend.txt`，先确认数据库兼容性、停止继续发布，再恢复镜像及前端，检查 `/ready` 和站点。不要恢复数据库来代替应用回退。历史代码需重新发布时，建议在 `main` 创建明确的回退提交，经相同测试和发布流程完成。

## 关联资料

- [项目文档索引](文档索引.md)
- [本地环境与验证](development-environment.md)
- [项目现状总览](项目现状总览.md)
- [跨端契约](contract-sync.md)

## 本次验收记录

首次真实发布运行：[35538328769](https://github.com/daodaorv/daodao-rv-workspace/actions/runs/35538328769)。运行结果和自动发布开启状态以本节后续验收记录为准。

首次手动发布已成功，提交 `8509761034ce4ea1708f4bf53538df0095a32431`。线上首页、登录页 HTTP 200，核心受保护列表返回 401；前端版本和首页、构建资源均与发布包一致。后端新镜像运行且 `/ready` 正常；104 项迁移完成、失败迁移 0。发布前后账号/订单/支付行数保持 1/0/0，生产 `NODE_ENV=production`、测试数据变更关闭，未写入测试种子。

数据库备份 455 KiB，四个媒体卷当前为空，已分别形成有效归档。四项隔离失败恢复测试通过。首次完整 CI 通过 lint/typecheck、后端 86 个测试文件、PC 80 个测试文件、移动端 198 项单元测试、小程序 135 项单元测试及 7 组真实接口契约。

尚未使用真实生产账号完成登录后的业务操作；未做生产故障注入或整库恢复演练、异地备份、微信真机及第三方真实付款/签署验收。这些不包含在发布链路成功结论中。

自动 push 发布已验证成功：[35538827333](https://github.com/daodaorv/daodao-rv-workspace/actions/runs/35538827333)，提交 `6fb94de56cd2bcc4a6919ae9058d1e672bc0e4d5`。无需再手工复制前端或后端到宝塔。

公网负向验收发现登录缺少字段会误返回 500，已修正 `/v1/auth/login` 和 `/api/v1/auth/login` 为中文提示的 400 响应，并增加缺少字段及过短字段回归。专项 7 项认证测试通过，使用本机独立临时 PostgreSQL，未连接生产库。真实生产账号登录验收仍按上述边界单独完成。

## H5 两端自动发布（2026-09-21）

- 移动管理端：`https://ydadmin.daodaorv.com`，代码 `mobile-admin`。
- 用户端：`https://h5.daodaorv.com`，代码 `miniprogram`。

两端新增 `npm run build:h5 --prefix <目录>`，使用锁文件固定的 uni-app 5.26 / Vue 3 / Vite 编译依赖，无需在 GitHub 安装 HBuilderX。构建输出 `<目录>/dist/h5`，生产 API 固定为对应域名的 `/api`，代理到现有后端并保留完整 API 路径。

同一 main 工作流先完成隔离数据库测试，再构建 PC 和两端 H5。后端/PC 发布成功后调用 `/usr/local/sbin/daodaorv-h5-release`，校验哈希及 commit，把两端同时切换至各自 `releases/<commit>-<run>-<attempt>`；任一公网检查失败则恢复两端旧 current。H5 切换本身不修改数据库、不重启后端。整条工作流仍包含原有后端发布步骤。

站点已通过宝塔原生站点管理接口创建，独立 HTTPS 证书由宝塔 Let's Encrypt 管理。根目录为各域名目录下的 `current`，路由配置源为 `deploy/h5-nginx-routes.conf`，服务器安装在 `/opt/daodaorv-prod/h5-nginx-routes.conf`。支持用户端 history 路由刷新、同源 API、公开上传资源；私有媒体继续由后端鉴权。发布首页和版本文件不缓存。

发布入口源文件为 `deploy/h5-release.sh`。如修改入口，需先审核并通过 Workbench 更新 root 所有的固定副本，再推送 main。沿用现有 production Secrets，无需创建新 GitHub 账号或填写生产数据库连接。

H5 版本目录暂保留用于回滚。首次 H5 发布成功：Actions `35550097591`，提交 `04cfd06885ef1fdbc379e3be5398177503e48080`；两个域名返回 200，移动端显示登录页、用户端显示首页，`/api/ready` 均正常。浏览器验收无页面脚本错误；uni-app 默认统计请求被浏览器终止，不影响页面。，需定期检查磁盘。网页发布不代表微信专有能力、地图定位、支付、扫码和真实业务流程已经通过浏览器/真机验收；微信小程序发行继续独立完成。

