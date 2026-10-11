本页聚焦整个仓库的持续集成与生产发布链路——即从代码提交到线上可访问的完整自动化路径。它回答三个问题：**质量门禁在什么条件下运行、跑什么检查**；**生产发布如何把一个 commit 变成线上运行的容器与前端产物**；以及**当发布失败时系统如何保证可回滚、数据不被破坏**。本页只描述工程实践层的自动化机制，涉及的测试策略细节参见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)，容器化基础参见 [Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing)，服务器端配置细节参见 [后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi)。

整个 CI/CD 体系由三个 GitHub Actions 工作流、一套服务器端固定发布入口脚本、以及一份唯一的发布操作说明构成。三者形成"**易变的上传层**"与"**受控的 root 执行层**"分离的设计：工作流在 GitHub runner 上构建产物，只有经过哈希校验的发布包才会被推送到服务器，而服务器上真正执行部署的是一个 root 所有、内容与上传副本逐字节比对的固定脚本。

## 三套工作流：职责划分

仓库包含三个互补的工作流，分别对应不同的触发场景与验证深度。

| 工作流 | 文件 | 触发条件 | 超时 | 核心职责 |
| --- | --- | --- | --- | --- |
| 质量门禁 | `quality-gate.yml` | `pull_request` / push 到 `main` | 30 分钟 | 四端静态检查、全量测试、构建、依赖审计 |
| 统一接待快检 | `unified-reception-test.yml` | 仅当特定路径变更的 PR | 20 分钟 | 客服接待域的定向快速验证 |
| 生产发布 | `deploy-production.yml` | push 到 `main` 或手动 | 30 分钟 | 构建、打包、上传、部署、回滚 |

三者的**并发控制策略**体现了不同的语义：质量门禁与统一接待快检使用 `cancel-in-progress: true`，新提交会取消同一分支上正在运行的旧检查，以节省资源；而生产发布使用 `group: production-deploy` 与 `cancel-in-progress: false`，确保已开始的部署**永不被打断**，避免中途取消造成环境处于不一致状态。

```mermaid
flowchart TD
    A[开发者提交] --> B{事件类型}
    B -->|pull_request| C[quality-gate.yml]
    B -->|pull_request 且命中接待路径| D[unified-reception-test.yml]
    B -->|push 到 main| E[quality-gate.yml]
    B -->|push 到 main| F[deploy-production.yml]

    C --> G[静态检查+全量测试+审计]
    D --> H[接待域定向检查]
    E --> G
    F --> I{confirm 校验}
    I -->|push| J[完整构建与部署]
    I -->|workflow_dispatch| K{test_only?}
    K -->|true 默认| L[仅验证不上传]
    K -->|false 且 confirm 正确| J

    J --> M[上传发布包]
    M --> N[服务器固定入口执行]
    N --> O{健康检查}
    O -->|通过| P[切换 current 符号链接]
    O -->|失败| Q[自动回滚应用层]
```

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L1-L14), [.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L1-L39), [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L1-L29)

## 质量门禁：pull request 与 main 的双重守门

质量门禁在 PR 提交和 main push 两种场景下运行同一套检查，保证合入主干前后的验证一致性。它启动一个临时的 PostgreSQL 16 服务作为隔离数据库，全程通过环境变量注入测试配置，其中 `ALLOW_TEST_DATA_MUTATION: 'true'` 与 `NODE_ENV: test` 是后端测试运行的必要前提，`NODE_OPTIONS: --max-old-space-size=4096` 为内存密集的构建与测试预留堆空间。

工作流的执行顺序经过刻意设计：先安装五个工作区（根、backend、admin-console、mobile-admin、miniprogram）的依赖并生成 Prisma Client，然后依次执行**静态检查**（lint + typecheck）、**依赖审计基线**、**后端测试**、**管理端测试与构建**、**启动真实后端**、**移动端与小程序测试**、**构建 H5 客户端**。依赖审计步骤刻意使用 `set +e ... set -e` 包裹，使得审计结果被记录为证据文件而不阻断流水线——这符合发布门禁文档中"运行时依赖审计需存档而非无条件阻断"的约定。

一个关键设计是**真实 API 测试**：管理端、移动端和小程序的部分测试要求连接一个真实运行的隔离后端。为此工作流在生成根 `.env` 与 `backend/.env` 后，以 `nohup node ... src/index.ts` 后台启动后端，并用 30 次重试轮询 `http://127.0.0.1:3001/ready` 端点，只有就绪后才运行下游测试；`MOBILE_ADMIN_REQUIRE_REAL_API=1` 与 `MINIPROGRAM_REQUIRE_REAL_API=1` 两个变量强制这两端的测试**必须**连接到真实后端而非 mock。

```mermaid
flowchart LR
    A[checkout + setup-node] --> B[npm ci × 5 工作区]
    B --> C[prisma generate]
    C --> D[lint + typecheck]
    D --> E[npm audit 基线<br/>不阻断]
    E --> F[prisma migrate deploy<br/>+ seed]
    F --> G[backend tests]
    G --> H[admin-console<br/>test:coverage + build]
    H --> I[启动隔离后端<br/>轮询 /ready]
    I --> J[mobile-admin + miniprogram<br/>REQUIRE_REAL_API=1]
    J --> K[构建两端 H5]
    K --> L[上传验证证据 artifact]
```

所有验证证据——包括覆盖率目录、测试结果、各端测试日志、构建日志、审计 JSON——通过 `upload-artifact` 在 `if: always()` 条件下归档，即使流水线失败也会保留，供事后审计追溯。这构成了"可复核的 CI 证据链"。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L33-L137)

## 统一接待域的定向快速检查

单独的工作流 `unified-reception-test.yml` 解决了一个具体痛点：客服接待域（统一接待、微信客服消息、会话入站）的改动往往跨越 `backend/src/routes`、`backend/prisma`、`admin-console/src/api` 等多个目录，若每次改动都触发全量测试会拖慢反馈。该工作流使用 `paths` 过滤器精确圈定受影响的文件集合——包括工作流自身、后端路由与服务、管理端 API 与客服模块、以及相关的测试文件与锁文件。命中后它只安装 backend 和 admin-console 两个工作区的依赖，运行单一的 `npm run check:reception` 脚本，该脚本内部串联了后端与前端两个 typecheck 以及一组精选的契约测试与页面流测试（如 `admin-conversations.contract.test.ts`、`unified-reception.api.spec.ts`、`router.spec.ts`）。

这种"**路径触发 + 脚本聚合**"的模式把"哪些改动需要哪些检查"的判断从工作流 YAML 中抽离到 npm script，使得检查清单可在仓库内被审查和演进。

Sources: [.github/workflows/unified-reception-test.yml](.github/workflows/unified-reception-test.yml#L1-L81), [package.json](package.json#L8)

## 生产发布工作流：从 commit 到线上

生产发布是本页的核心。它有两种触发入口，`if` 条件对二者做了严格的准入区分：push 到 `main` 自动触发；手动 `workflow_dispatch` 则**必须**同时满足 `github.ref == 'refs/heads/main'` 且 `inputs.confirm == 'deploy-production'`。手动运行默认 `test_only=true`，意味着默认行为只是验证而不上传部署——正式发布需要显式把 `test_only` 置为 false 并输入确认字符串。这是一个**防误操作的双重保险**。

工作流声明了 `environment: production`，从而能访问 GitHub 的 production Environment Secrets。它同样提供一个临时 PostgreSQL 服务，并在第 53 行一开始就运行**发布失败恢复测试**（`deploy/test-server-release.py` 与 `deploy/test-wechat-nginx-route.mjs`）——也就是说，在真正构建生产产物之前，先验证"当发布失败时脚本能正确回滚"这一能力本身。

构建阶段产出两类产物：**前端**用 `VITE_API_BASE_URL=/api` 构建管理端，写入 `version.txt`（commit SHA）、`product-version.txt` 和 `release-info.json`；**后端**被打包为 `backend.tar.gz`，排除 `node_modules`、`dist`、`storage`、`.env*` 等，随后用 `sha256sum` 生成覆盖 release 目录全部文件的 `SHA256SUMS` 清单。前端、H5 两端（mobile-admin 与 miniprogram 的 `dist/h5`）分别校验 `index.html` 与 `assets` 目录存在后才进入打包。

上传阶段（`if` 条件排除 `test_only`）先配置 SSH 私钥与 `known_hosts`，然后把发布包 rsync 到服务器上一个**带唯一编号的目录**：`$ROOT/incoming/${GITHUB_SHA}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}`。这个编号即 `<40位commit>-<run ID>-<attempt>`，是后续所有服务器端操作的唯一键。

```mermaid
flowchart TD
    A[checkout] --> B[Node 24]
    B --> C["发布失败恢复测试<br/>test-server-release.py"]
    C --> D["安装 5 工作区依赖<br/>+ prisma generate"]
    D --> E["lint / typecheck / 四端测试<br/>+ 真实 API 检查"]
    E --> F[构建 PC 管理端 VITE_API_BASE_URL=/api]
    F --> G[构建两端 H5]
    G --> H["组装 release 包<br/>SHA256SUMS / version.txt / release-info.json"]
    H --> I{test_only?}
    I -->|true| Z[结束：仅验证]
    I -->|false 或 push| J[配置 SSH]
    J --> K["rsync 到 incoming/&lt;编号&gt;"]
    K --> L["远程调用 daodaorv-release"]
    L --> M["远程调用 daodaorv-h5-release"]
```

值得注意的是，真正的服务器端执行是通过 `sudo -n /usr/local/sbin/daodaorv-release`（以及 H5 的 `daodaorv-h5-release`）完成的，参数为 commit SHA 与 `run-attempt`。工作流本身**不包含任何部署逻辑**，只是把参数传递给受 root 管理的固定入口。此外，OSS 凭证通过管道经 SSH 写入服务器上一个专用脚本 `daodaorv-oss-env`，而不会渲染进日志或 `/tmp`。

Sources: [.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L3-L174)

## 服务器端固定入口：受控执行层

服务器端部署逻辑集中在 `deploy/server-release.sh`，它是 root 所有、供 sudo 调用的固定入口，而不是 SSH 用户可直接执行的上传脚本。脚本以 `set -Eeuo pipefail` 与 `umask 077` 开局，并用正则严格校验两个入参：SHA 必须是 40 位十六进制，RUN 必须是 `<数字>-<数字>` 格式，否则以退出码 12 终止。

脚本设计中最具特色的是其**多层防御**，按执行顺序可分为：

| 阶段 | 防御措施 | 失败后果 |
| --- | --- | --- |
| 加锁 | `flock -n 9` 独占 `.deploy.lock` | 退出码 11，拒绝并发部署 |
| 前置校验 | 校验 `.env`、`current` 符号链接、旧镜像、基础镜像存在 | 立即终止 |
| 入口一致性 | `cmp` 上传副本与已安装入口 | 退出码 13，迫使先审批安装新入口 |
| 包内容审计 | Python 校验无符号链接、SHA256SUMS 逐文件哈希、tar 成员无 `.env`/`storage`/`node_modules`/`..` | 拒绝解压 |
| 备份 | 暂停后端 → `pg_dump` → 四个媒体卷归档 | 失败即触发回滚 |

其中**包内容审计**由一段内嵌 Python 完成，它同时验证三类不变式：发布包中不存在符号链接；`SHA256SUMS` 清单覆盖的每个文件哈希与实际一致，且清单集合与实际文件集合**完全相等**（无多余、无缺失）；后端 tarball 的所有成员路径首段必须是 `backend` 且不含危险路径段。

Sources: [deploy/server-release.sh](deploy/server-release.sh#L1-L61)

## 数据库与媒体备份：一致性快照

在构建新镜像之前，脚本会为"回滚时数据兼容性判断"和"灾难恢复"建立完整快照。关键步骤是**先暂停应用写入再备份**：脚本执行 `docker compose stop backend`（设置 `STOPPED=1` 标志），随后对 Postgres 执行 `pg_dump -Fc` 得到 `production.dump`，并用 `pg_restore --list` 验证归档可解析。

媒体卷的备份采用"**实际挂载卷枚举**"而非硬编码：脚本先用 `docker inspect` 读取容器的 Mounts，再由 Python 断言恰好存在**四个**以 `/app/storage/` 开头的卷——这是文档中明确的"uploads/contracts/acceptance/finance"四个私有媒体卷。任何数量不符都会断言失败。随后每个卷用 `docker run --rm --network none -v ...:ro` 以只读方式挂载进临时容器打包为 `.tgz`，并再次用 `tar -tzf` 校验归档完整性。备份目录以 `700` 权限建立。

这套"暂停→备份→校验"的顺序被刻意放在镜像构建**之后**，把维护窗口压缩到最短：文档明确指出"构建完成后才进入短暂维护期；备份、迁移及启动期间 API 可能暂时不可用，不是零停机方案"。

Sources: [deploy/server-release.sh](deploy/server-release.sh#L74-L116), [docs/github-actions-baota-deployment.md](docs/github-actions-baota-deployment.md#L31)

## 部署、健康检查与原子切换

备份完成后进入部署主体：脚本先把构建好的新镜像打上 `release` 标签并构建 `NEW_IMAGE`，然后执行 `prisma migrate deploy` 应用迁移，接着 `docker compose up -d --no-deps --force-recreate backend` 重建后端容器。健康检查采用一个 45 次、每次间隔 2 秒的轮询，调用 `http://127.0.0.1:3101/ready` 并解析 JSON 中的 `data.status == "ready"`。

健康检查通过后还需完成三重确认：容器实际运行的镜像 ID 与新镜像一致、`prisma migrate status` 无失败迁移、以及前端符号链接切换通过临时链接加 `mv -Tf` 的**原子重命名**完成（先建 `$SITE/.current-$ID`，再原子替换 `$SITE/current`）。切换后脚本会发起公网校验：`curl https://$DOMAIN/version.txt?release=$ID` 必须等于 commit SHA，首页内容与本地 `index.html` 逐字节一致，且首页引用的每个 `/assets/` 资源都必须返回 200 且非空。

```mermaid
sequenceDiagram
    participant S as server-release.sh
    participant D as Docker
    participant PG as Postgres
    participant W as 公网 URL

    S->>D: build NEW_IMAGE (label=revision:SHA)
    S->>PG: compose stop backend
    S->>PG: pg_dump → production.dump
    S->>D: 四个媒体卷 → *.tgz
    S->>D: tag NEW_IMAGE → release
    S->>PG: prisma migrate deploy
    S->>D: compose up -d --force-recreate backend
    loop 最多 45 次
        S->>W: GET 127.0.0.1:3101/ready
    end
    S->>W: 校验镜像 ID + migrate status
    S->>W: 原子切换 current 符号链接
    S->>W: GET /version.txt == SHA
    S->>W: GET / 与本地 index.html 一致
    S->>W: GET /assets/* 全 200
    S->>S: 写入 deployed-sha / deployed-release
```

Sources: [deploy/server-release.sh](deploy/server-release.sh#L114-L144)

## 回滚机制：应用层自动、数据库层人工

脚本通过 `trap rollback ERR` 注册了一个在**任何未捕获错误**时执行的恢复函数，这是其可靠性设计的核心。`rollback()` 的行为严格区分了"应用层"与"数据层"：

- **应用层自动回滚**：记录失败容器的最后 200 行日志到 `backend-failure.log`；若前端已切换（`SWITCHED=1`），通过临时链接原子恢复旧 `current`；若后端已停止（`STOPPED=1`），用旧镜像 **ID**（而非被覆盖的 `release` 标签）重新 `compose up`。日志与结果写入备份目录。
- **数据层绝不自动降级**：回滚信息中明确打印"application rollback attempted; database NOT restored"。原因是迁移可能已部分应用，新表结构可能与旧应用不兼容——自动导入旧备份会覆盖新业务数据。

这一"应用可回滚、数据需人工决策"的边界在发布门禁文档中被反复强调，其配套的验证机制是 `deploy/test-server-release.py` 中的四项隔离测试，覆盖：损坏包必须在停止后端前被拒绝、迁移失败需恢复应用、健康检查失败需恢复应用、公网版本不符需恢复两个版本。这些测试用临时目录和假 `docker`/`curl`/`sleep` 脚本替换真实服务，**不连接生产**，因此可在 CI 中安全运行。

```mermaid
flowchart TD
    A[发布中任意步骤失败] --> B[trap ERR → rollback]
    B --> C[记录失败容器日志]
    C --> D{前端已切换?}
    D -->|是| E[原子恢复旧 current]
    D -->|否| F[跳过]
    E --> G{后端已停止?}
    F --> G
    G -->|是| H[用旧镜像 ID 重建后端]
    G -->|否| I[跳过]
    H --> J[记录回滚日志]
    I --> J
    J --> K["打印: 数据库未恢复，需人工决策"]
```

Sources: [deploy/server-release.sh](deploy/server-release.sh#L83-L103), [deploy/test-server-release.py](deploy/test-server-release.py#L48-L91), [docs/github-actions-baota-deployment.md](docs/github-actions-baota-deployment.md#L71-L73)

## H5 前端的独立发布与联合回滚

移动管理端与用户端的 H5 产物由第二个固定入口 `deploy/h5-release.sh` 发布，其结构比后端发布更简洁，因为不涉及数据库与镜像。它并行处理两个站点（`ydadmin.daodaorv.com` → mobile-admin，`h5.daodaorv.com` → miniprogram），对每个站点执行：校验 `version.txt` 等于 SHA、`index.html` 存在、目录内**无符号链接**、目标目录不存在（避免覆盖），然后复制产物并设置权限。

它的回滚逻辑与后端脚本同构但更"全或无"：由于需要保证**两端一致**，任一公网检查失败时 `rollback()` 会同时恢复**两个**站点的 `current` 链接。这与发布门禁中"任一 H5 切换失败时工作流必须整体失败并执行已验证的联合回滚"的要求一致。公网校验同样是三段式：`version.txt == SHA`、根页面与本地 `index.html` 逐字节一致、`/api/ready` 返回正常。

Sources: [deploy/h5-release.sh](deploy/h5-release.sh#L1-L57), [docs/github-actions-baota-deployment.md](docs/github-actions-baota-deployment.md#L128)

## Nginx 路由与应用发布的解耦

一个容易被忽视但重要的边界是：**应用发布不会自动更新 Nginx 配置**。生产 Nginx 主配置 include 了 `/opt/daodaorv-prod/nginx-routes.conf`（源文件 `deploy/nginx-routes.conf`），其中定义了后端相关的精确路由：君子签回调与微信客服消息回调使用 `location =` 精确匹配以**保留完整 `/api` 前缀**，`/api/ops/` 与 `/uploads/` 使用前缀匹配，`/version.txt` 与 `/index.html` 带 `no-store` 缓存头。

`deploy/test-wechat-nginx-route.mjs` 用正则解析该配置文件，断言微信回调块恰好存在一个、`proxy_pass` 指向 `127.0.0.1:3101`（**不带尾部斜杠**——因为带斜杠会剥离 `/api` 前缀导致路由错误）、且必须包含 `Host` 与 `X-Forwarded-Proto` 头。这个测试同时在生产发布工作流的早期步骤（第 56 行）运行，使得一次错误的 Nginx 配置改动能在部署前被拦截。

H5 站点使用独立的 `deploy/h5-nginx-routes.conf`，其 `/` 回退到 `index.html` 以支持 history 路由刷新，`/api/` 代理到同一后端，`/api/ready` 精确映射到后端的 `/ready`。

Sources: [deploy/nginx-routes.conf](deploy/nginx-routes.conf#L1-L40), [deploy/h5-nginx-routes.conf](deploy/h5-nginx-routes.conf#L1-L26), [deploy/test-wechat-nginx-route.mjs](deploy/test-wechat-nginx-route.mjs#L7-L15), [docs/github-actions-baota-deployment.md](docs/github-actions-baota-deployment.md#L81-L90)

## 备份保留与清理策略

发布成功后，脚本执行一次保留策略清理：对后端 `releases` 与前端 `releases` 目录，按修改时间倒序保留最新**三个**编号目录，但**额外保护**当前版本、上一版本以及被显式指定的 `protected` 集合。清理仅针对严格匹配 `<40位hex>-<数字>-<数字>` 命名的目录，避免误删。

需要明确的边界是：**备份、上传包与回滚镜像暂不自动删除**，因此磁盘会随发布累积；文档明确指出"当前仅有同机备份，不能抵御整机丢失"，需要定期同步到独立受控存储。这些属于运维层面的补充要求，不在自动化链路内。

Sources: [deploy/server-release.sh](deploy/server-release.sh#L145-L156), [docs/github-actions-baota-deployment.md](docs/github-actions-baota-deployment.md#L75)

## 测试数据安全护栏

贯穿 CI 与本地测试的一条硬性安全边界是 `assertTestDataMutationAllowed`。任何会改动测试数据的操作都必须同时满足三个条件：`NODE_ENV` 为 `development` 或 `test`、`ALLOW_TEST_DATA_MUTATION === 'true'`、且 `DATABASE_URL` 指向数据库名以 `_test` 结尾的库。三者任一不满足即抛错。`scripts/run-backend-tests.mjs` 在执行迁移、seed 与测试前都会调用该守卫，并且只允许从 `localhost/127.0.0.1/[::1]` 上的 `<name>_dev`/`<name>_development` 库推导出对应的 `_test` 库——**从架构上杜绝了 CI 测试误连生产库的可能**。测试期间还会在系统临时目录创建以数据库名命名的锁目录，防止同一测试库被并发使用。

Sources: [backend/src/lib/test-data-mutation-guard.js](backend/src/lib/test-data-mutation-guard.js#L1-L29), [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L14-L50), [scripts/run-backend-tests.mjs](scripts/run-backend-tests.mjs#L145-L158)

## PR 契约与发布证据链

整个流程的证据要求收敛在 `pull_request_template.md` 中，它把"变更内容、验证证据、文档与回滚"三段作为 PR 的强制结构，要求作者声明业务目标与涉及端、金额/权限/状态/快照的影响、schema 与迁移、验证命令与结果、未验证事项及第三方边界、以及回滚步骤与数据恢复边界。这份模板与工作流、发布脚本形成闭环：CI 提供**自动化证据**（测试日志、覆盖率、审计结果的 artifact），PR 模板要求作者提供**语义证据**（哪些没验证、回滚怎么做），二者共同构成发布决策的依据。

下表汇总本页涉及的关键自动化入口，便于查阅：

| 关注点 | 入口文件 | 关键参数/变量 |
| --- | --- | --- |
| PR/主干质量门禁 | `.github/workflows/quality-gate.yml` | `TEST_DATABASE_URL`、`ALLOW_TEST_DATA_MUTATION` |
| 接待域定向检查 | `npm run check:reception` | `paths` 过滤 |
| 生产发布 | `.github/workflows/deploy-production.yml` | `confirm=deploy-production`、`test_only` |
| PC+后端发布入口 | `/usr/local/sbin/daodaorv-release` | `<SHA> <run-attempt>` |
| H5 发布入口 | `/usr/local/sbin/daodaorv-h5-release` | `<SHA> <run-attempt>` |
| 回滚验证测试 | `deploy/test-server-release.py` | `checksum/migration/health/public-version` |
| Nginx 路由验证 | `deploy/test-wechat-nginx-route.mjs` | 微信回调精确 location |
| 测试数据护栏 | `backend/src/lib/test-data-mutation-guard.js` | `NODE_ENV`、`ALLOW_TEST_DATA_MUTATION`、`_test` |

理解了发布链路后，建议继续阅读 [文档协作规范与 Agent 分工](26-wen-dang-xie-zuo-gui-fan-yu-agent-fen-gong) 以了解该仓库在文档与协作层面的规范；若关注发布前验证的具体内容构成，可回顾 [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin) 与 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。