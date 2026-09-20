# GitHub 自动发布与宝塔部署方案

更新日期：2026-09-20

## 1. 目标和边界

GitHub `main` 是 PC 管理端和后端的唯一发布源。每次本地提交并推送到 `main` 后，由 GitHub Actions 完成检查、构建、上传和线上验收。

小程序 `miniprogram` 仍由 HBuilderX/微信开发者工具独立构建和发布，不上传到宝塔站点，也不由本工作流自动提交微信平台。

当前生产结构：

```text
zulin.daodaorv.com
├── Nginx 静态站点
│   └── /www/wwwroot/zulin.daodaorv.com
└── /api/* 反向代理
    └── 后端 Docker 服务 127.0.0.1:3101

/opt/daodaorv-prod
└── 生产 Docker Compose 项目、后端代码和环境配置
```

生产 `.env`、支付私钥、君子签凭证、数据库、Redis 和私有媒体不进入 GitHub。

## 2. 发布链路

```text
本地开发
  -> npm run lint / typecheck / test
  -> git push origin main
  -> GitHub Actions
       -> 检查代码和构建 PC 管理端
       -> 打包后端源码及迁移
       -> SSH 上传临时发布包
       -> 服务器备份当前版本
       -> 发布前端版本并切换 current
       -> 备份数据库并执行 prisma migrate deploy
       -> 重建后端容器
       -> 检查容器 /ready 和首页
       -> 失败自动回滚前端，保留后端失败现场
```

前端和后端在同一工作流中发布，但发布目录、健康检查和回滚边界分开。前端发布不重启 Nginx、PostgreSQL 或 Redis；后端只有在后端文件或迁移发生变化时才重建容器。

## 3. GitHub Actions 配置

仓库工作流文件为 `.github/workflows/deploy-production.yml`。初始只允许 `workflow_dispatch` 手动触发，完成服务器接入和预发验证后再打开 `push` 触发。

使用现有 GitHub 账号即可，不需要新建 GitHub 发布账号。GitHub 账号只负责仓库和 Actions 权限；服务器连接使用现有宝塔服务器 SSH 账号和密钥。即使使用现有服务器账号，也应限制其只能执行发布脚本，不能把宝塔面板密码、数据库密码或 root 私钥放入 GitHub。

需要配置的 Actions Secrets：

| Secret | 用途 |
| --- | --- |
| `DEPLOY_HOST` | 宝塔服务器公网 IP 或 SSH 域名 |
| `DEPLOY_PORT` | SSH 端口，通常为 `22` |
| `DEPLOY_USER` | 当前已有的服务器 SSH 用户 |
| `DEPLOY_KEY` | 该用户的 SSH 私钥 |
| `DEPLOY_KNOWN_HOSTS` | 服务器 SSH 主机指纹，禁止在工作流中盲目接受未知主机 |
| `DEPLOY_PATH` | 固定为 `/opt/daodaorv-prod` |
| `ADMIN_SITE_PATH` | 固定为 `/www/wwwroot/zulin.daodaorv.com` |

生产环境变量继续保留在服务器 `/opt/daodaorv-prod/.env`，工作流不上传 `.env`。

## 4. 服务器发布规则

服务器需要预先安装 Docker Compose、Docker 基础镜像 `daodao-backend-base:24-alpine` 和 `rsync`，并放置 `deploy/server-release.sh` 的受控副本。生产 Compose 使用固定镜像 `daodaorv-prod-backend:release`，脚本会从发布源码构建该镜像后再执行迁移。脚本必须：

1. 校验发布包中的 commit、前端 `index.html`、`assets/` 和后端 `package.json`。
2. 创建前端和后端的带 commit 版本目录。
3. 备份当前 `current` 指向、Docker Compose 配置、数据库和私有媒体卷。
4. 先执行 `docker compose config`，失败立即停止。
5. 执行 `prisma migrate deploy`，禁止使用 `migrate dev` 或 `db push`。
6. 重建并启动后端，等待容器地址 `/ready` 返回 `status=ready`；公网 `/api/ready` 会被 Nginx 去掉前缀，不作为容器健康检查地址。
7. 将 Nginx 静态根目录切换到新的前端 `current` 目录，并检查首页返回 200。
8. 只保留最近若干个发布版本，保留一个明确的上一版本用于回滚。

数据库迁移失败时不得自动删除数据或回滚迁移。应保留失败发布目录、容器日志和数据库备份，人工处理后再继续。

## 5. Nginx 发布前置修复

现有检查结果记录了以下事项，必须在首次自动发布前单独确认：

- `error_page 497` 中存在异常的 PowerShell 对象字符串，需要备份后改为 `https://$host$request_uri`，执行 `nginx -t` 后再重载。
- 全局 `/api/` 代理会去掉 `/api` 前缀。君子签回调需要保留完整路径，应增加精确 location，不能直接改写全局规则。
- `/static/logo.png`、`/static/场景推荐2.jpg`、`/static/images/campsite-1.jpg` 等资源需要在源码中统一为 `src/assets` 或 `public/static`，并加入构建产物检查。
- `/api/v1/auth/login` 的 405 需要核对前端请求地址、Nginx 转发后的路径和后端实际路由。健康接口正常不能证明登录正常。

这些配置修复不由 GitHub Actions 自动猜测或覆盖。应先在服务器备份 Nginx 配置，人工确认后再纳入受控配置文件。

## 6. 触发和回滚

第一阶段：仅手动触发工作流，使用测试站点或维护窗口验证。

第二阶段：确认以下条件后，开启 `main` push 自动发布：

- GitHub Secrets 已配置且权限最小化。
- 服务器发布脚本已在维护窗口执行过回滚演练。
- `/ready`、管理端登录、核心列表页和静态资源检查通过。
- 数据库备份和私有媒体备份已确认可恢复。

回滚顺序：

1. 前端：把 Nginx 根目录切回上一版本 `current`。
2. 后端：停止当前容器，恢复上一后端版本并重启。
3. 数据库：只有在确认迁移可逆且完成备份后，按迁移专用恢复流程处理；不通过自动脚本猜测回滚。

## 7. 验收标准

工作流成功不等于业务上线验收完成。每次发布至少记录：

- Git commit SHA。
- 前端首页 HTTP 状态和资源加载结果。
- 容器 `/ready` 返回 `status=ready`。
- 管理端登录和一个只读核心页面。
- 后端容器状态、迁移结果和日志摘要。
- 发布前后版本目录及回滚点。

小程序真机、微信支付、电子签真实签署、实体打印和第三方生产回调仍需独立验收。

## 8. 相关文档

- [项目文档索引](文档索引.md)
- [本地环境与验证](development-environment.md)
- [项目现状总览](项目现状总览.md)
- [跨端契约现状](contract-sync.md)
- [正式支付准备清单](小程序正式支付准备清单.md)

## CI 独立测试数据库

Actions 每次运行创建临时 PostgreSQL 16 服务，数据库为 `daodaorv_ci_test`，仅通过 runner 的 `127.0.0.1:5432` 访问。`TEST_DATABASE_URL` 仅配置在测试步骤，不读取生产数据库 Secret。公开的 CI 密码只用于该临时服务，任务结束后服务随 runner 销毁。

`npm test` 调用现有 `scripts/run-backend-tests.mjs`，按顺序检查测试库名、执行 `prisma migrate deploy` 初始化表结构、填充测试种子，再运行测试。禁止跳过测试或使用生产连接替代。

手动工作流的 `test_only` 默认是 `true`：执行检查、测试及构建，但跳过 SSH、上传和生产发布。正式发布需显式设置 `test_only=false`，同时输入 `confirm=deploy-production`。
