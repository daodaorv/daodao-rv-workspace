# 本地环境与验证

## 统一验收隔离编译验证（2026-09-17）

客户小程序及移动管理端新增签字页面已通过HBuilderX 5.24的微信构建。独立编译须使用安装目录`plugins/node/node.exe`，工作目录为`plugins/uniapp-cli-vite`，调用`node_modules/@dcloudio/vite-plugin-uni/bin/uni.js build -p mp-weixin`；设置`UNI_INPUT_DIR`为目标工程、`UNI_OUTPUT_DIR`为新建临时输出位置。直接使用系统Node或从项目目录调用会出现依赖解析、缓存字节码不兼容，不能据此修改业务依赖。

测试新增验收界面时设置`VITE_UNIFIED_ACCEPTANCE_ENABLED=true`，后端需对应开发开关；所有开关默认关闭。编译验证不代表微信开发者工具交互、真机签字或实体打印完成；原有调试产物不覆盖。

### 电子合同运行配置

新增迁移`20260918010000_electronic_contracts`，须先迁移目标数据库再启动当前后端。沙箱凭证仅在忽略的环境文件中配置。`JUNZIQIAN_SIGNING_ENABLED`默认false；启用前须企业审核通过、准备真实测试签署人，并配置`JUNZIQIAN_CALLBACK_URL=https://实际后端域名/api/integrations/junziqian/callback`。小程序需配置君子签签署页面对应业务域名。

`CONTRACT_PRIVATE_DIR`保存PDF及证据ZIP，禁止设为公开uploads目录；Docker使用独立`daodao-contract-private`卷，数据库和该卷应一起备份。`JUNZIQIAN_DOWNLOAD_HOSTS`仅填官方实际返回且核实过的下载主机，默认`s.junziqian.com`，禁止通配；不跟随重定向。后台30秒同步，归档失败可在PC台账重试同步；发起待核实不得新建替代合同，应先核对供应商台账。未做生产部署、供应商真实签署或真机验证。

## 君子签沙箱（2026-09-17）

根`.env`使用`JUNZIQIAN_ENVIRONMENT=sandbox`、`JUNZIQIAN_APP_KEY`、`JUNZIQIAN_APP_SECRET`、`JUNZIQIAN_ORGANIZATION_EMAIL`。真实值禁止提交；已配置的本地根`.env`由Git忽略。`npm.cmd run contract:check:sandbox`显式读取根`.env`，仅检查鉴权及企业审核，不发合同或通知。

Docker Compose已透传上述环境变量；已有容器须按常规构建/重建流程才能读取新代码及环境。本轮未重建当前Docker后端；使用3012隔离进程验证新诊断路由，不能把测试结果解释为3001旧容器已升级。

本地从根目录启动时须同时读取后端基础环境与根公共环境；验证进程应显式采用隔离测试库。PC检查路由见跨端契约，需要管理员及系统设置权限。君子签采用appSecret摘要鉴权，不要求RSA私钥；`third-party:readiness`指定`CONTRACT_PROVIDER=junziqian`时检查君子签凭证，其他渠道仍保留原检查规则。readiness通过不代表证书、企业授权、模板、HTTPS回调、签署或归档完成。

更新日期：2026-07-27

## 当前可运行工程

- `backend`：Fastify + Prisma + PostgreSQL，负责统一后端接口与合同测试
- `miniprogram`：uni-app 小程序工程，已接真实 API 与合同/冒烟验证
- `admin-console`：Vue 3 + Vite PC 管理端，已接真实管理端接口
- `mobile-admin`：uni-app 移动管理端，已接真实履约与托管核验接口

## 环境前置

- Node.js 18+
- npm
- Docker Desktop（Linux 容器可用）
- HBuilderX
- 微信开发者工具 CLI

当前 Windows 11 工作副本根目录为 `E:\codex-xm\daodaorv`。旧文档或历史记录中的 `E:\daodaorv`、`/Users/...`、`/Applications/...` 只作为迁移前路径参考；复制命令前先用 `Get-Location` 确认当前位置，避免把验证跑到旧目录或 MacBook 路径。

Windows 终端读取中文文档时优先显式指定 UTF-8，例如：

```powershell
Get-Content -Raw -Encoding UTF8 docs\development-environment.md
```

控制台显示乱码不等于文件损坏；涉及业务契约、中文界面文案或结果文档时，先用 UTF-8 重新读取后再下结论。

如果 PowerShell 报 `无法加载文件 ...\npm.ps1，因为在此系统上禁止运行脚本`，优先在当前会话使用 `npm.cmd` 执行同一命令，例如 `npm.cmd run toolchain:readiness`。不要因为这个执行策略错误去改业务脚本或判断项目依赖损坏。

根级 `.env.example` / `.env` 维护跨工程公共变量：

- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_PORT`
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

默认本地 API 基址为 `http://127.0.0.1:3001/api`。

## 推荐启动方式

### 1. 安装依赖

```powershell
cd E:\codex-xm\daodaorv\backend; npm install
cd E:\codex-xm\daodaorv\admin-console; npm install
cd E:\codex-xm\daodaorv\mobile-admin; npm install
cd E:\codex-xm\daodaorv\miniprogram; npm install
```

### 2. 启动数据库与后端

```powershell
cd E:\codex-xm\daodaorv
npm run docker:up
docker compose ps
Invoke-RestMethod http://127.0.0.1:3001/ready
```

说明：

- `npm run docker:up` 会先准备 backend base image，再启动 `postgres` 和 `backend`
- backend 容器内固定监听 `3001`
- 不要把 backend Docker 默认基镜像改回公共 `node:24-alpine`

### 2.5 清空并重建本地测试库

```powershell
cd E:\codex-xm\daodaorv
npm run db:reset:test-data
```

说明：

- 该命令会清空根级 `.env` 中 `TEST_DATABASE_URL` 指向的隔离测试库；当前 Windows 验证环境使用 `daodao_test`，不会清空 `daodao_dev`
- 自动执行 Prisma migrate reset、基础 seed 与人工验收 seed
- Windows 下通过当前 npm CLI 的 Node 入口执行 Prisma 与 seed，避免直接 `spawn npm` / `spawn npm.cmd` 的 `ENOENT` 或 `EINVAL`
- 所有人工验收数据统一带 `[TEST]`、`TEST-`、`test_` 标记
- 重置完成后会自动等待 `http://127.0.0.1:3001/ready`

详细覆盖范围见 [测试数据初始化与验收清单](测试数据初始化与验收清单.md)。

### 3. 前端与端内验证

- `admin-console`：`npm run dev`
- `mobile-admin`：使用 HBuilderX 打开 `E:\codex-xm\daodaorv\mobile-admin`
- `miniprogram`：使用 HBuilderX 打开 `E:\codex-xm\daodaorv\miniprogram`

移动管理端与用户端小程序不能在微信开发者工具中复用同一个 AppID。当前 `mobile-admin` 使用独立 AppID `wx22adb9162e896132`；不要将其清空为 `touristappid`，否则开发者工具会拒绝加载页面。若两个项目误用同一 AppID，微信开发者工具也可能显示页面路径正常但模拟器白屏。

HBuilderX 会在每次热编译时覆盖移动管理端生成运行时。运行移动管理端前另开终端持续执行：

```powershell
cd E:\codex-xm\daodaorv
npm --prefix mobile-admin run watch:mp-weixin-patch
```

监听器会在每次生成完成后自动关闭可选日志 socket，并恢复 Vue 运行时空值保护，避免出现“编译成功、页面路径正确、控制台无错误但 Page DOM 为空”的白屏。只需单次修补时可执行 `npm --prefix mobile-admin run patch:mp-weixin`。移动管理端的 `postinstall` 同时会给 `uview-plus` 补上 `harmony`、`harmonyos`、`ohos` 平台识别，避免依赖重新安装后恢复鸿蒙兼容告警。

如果 HBuilderX 重新生成或覆盖了小程序端 `unpackage/dist/dev/mp-weixin`，在导入微信开发者工具前至少执行一次：

```powershell
cd E:\codex-xm\daodaorv
npm --prefix miniprogram run patch:mp-weixin
```

HBuilderX 开启自动编译时会反复覆盖生成产物，应另开一个本地终端持续运行：

```powershell
npm --prefix miniprogram run watch:mp-weixin-patch
```

小程序内置的 `uview-plus` 已对鸿蒙版微信显式识别 `harmony`、`harmonyos` 和 `ohos`。`miniprogram/scripts/sync-uview-plus.js` 会在依赖同步后自动保留这项兼容修复，避免 HBuilderX 报“platform/UA 检测逻辑可能未适配鸿蒙系统”。重新安装依赖后若再次出现该告警，应先确认 `postinstall` 已成功完成，不要直接点击“忽略”。

同一同步脚本也会把 `u-markdown` 的 HTML 标签样式转换为语义 class，避免小程序编译器对 `p`、`h1` 等标签选择器发出不支持告警。业务页面和三方组件新增样式时也应使用 class，禁止重新加入 HTML 标签选择器。

帮助文章和营地详情等 `rich-text` 页面会在富文本节点中写入语义 class，并只通过 class 选择器设置排版。排查类似告警时必须同时扫描 `unpackage/dist/dev/mp-weixin/**/*.wxss`；仅搜索 Vue 源码中的普通 CSS 选择器可能漏掉 `:deep(p)` 编译展开后的标签选择器。

监听器会在生成目录发生变化后自动重跑补丁，避免 8090 日志 WebSocket、非法 `1006` 关闭码或在线图标字体在热编译后重新出现。它只用于本地开发，退出 HBuilderX 后可一并结束。

补丁只修改开发期生成产物：关闭 8090 HBuilderX 日志 socket 噪声、修正微信不允许的 `1006` close code，给生成运行时的空值数组解构和 props 遍历增加防御，把旧产物里页面装修、订单确认页图片 `example.com` 占位图透传恢复成本地静态图兜底，并让旧支付页产物以订单详情中的后端应付金额为准。业务接口仍以 `/api/v1/*` 和当前源码为准。

微信会拒绝 CSS 中直接引用 `/static/*.ttf` 的本地字体路径，在线阿里 CDN 字体也可能出现 `ERR_CACHE_MISS`。当前补丁读取随包文件 `miniprogram/static/uicon-iconfont.ttf`，并在生成的 `u-icon.wxss` 中转换为 Base64 Data URL，因此运行时不再依赖外部字体网络。若图标统一显示为方框，应先确认监听器正在运行，并检查生成产物中是否仍含 `at.alicdn.com`，不要改动各页面的图标名称。

## 推荐验证命令

### 仓库级总闸门

```powershell
cd E:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm test
```

### 其他常用入口

```powershell
cd E:\codex-xm\daodaorv
npm run doctor
npm run test:contract
npm run test:smoke
npm run db:reset:test-data
npm run payment:readiness
npm run third-party:readiness
npm run toolchain:readiness
npm run payment:reconciliation-diff
```

`npm run payment:readiness` 用于预发/生产联调前检查真实支付和供应商付款准备度。当前会读取 `CHANNEL_CALLBACK_SECRETS`、`WECHAT_PAY_PRIVATE_KEY_PATH`、`SUPPLIER_PAYOUT_PRIVATE_KEY_PATH` 以及通过 `--settings` 传入的微信、支付宝、线下转账和 `supplierPayout` 配置；微信/支付宝启用时还会检查 `wechat.reconciliationStatementSamplePath` / `alipay.reconciliationStatementSamplePath` 指向的账单样例文件是否可读取、非空且扩展名受控，`.csv` / `.txt` / `.xlsx` 样例还必须包含交易号、金额和状态三类表头字段。文本/HTML 形式 `.xls` 可读，老式二进制 `.xls` 需先转为 `.xlsx`、`.csv` 或 `.txt`。开发环境缺真实商户、付款通道参数或渠道账单样例时返回 blocked 属于预期结果。

`npm run third-party:readiness` 用于预发/生产联调前检查地图、短信、微信订阅消息、客服通知和电子合同准备度。可通过 `--settings <json>` 读取 PC 系统配置导出的 `settings[]` 或直接读取 `{ map, notification, wechat, contract }` 结构；同时读取 `AMAP_WEBSERVICE_KEY` / `TENCENT_MAP_WEBSERVICE_KEY`、`SMS_GATEWAY_ACCESS_KEY_ID`、`SMS_GATEWAY_ACCESS_KEY_SECRET`、`WECHAT_SUBSCRIBE_APP_SECRET`、`CONTRACT_PROVIDER_PRIVATE_KEY_PATH` 和 `CHANNEL_CALLBACK_SECRETS`。当前开发环境缺真实供应商凭证或 HTTPS 回调时返回 blocked 属于预期结果，不代表代码基线失败。

`npm run toolchain:readiness` 用于 HBuilderX/微信开发者工具和真机冒烟前的代码侧准备度检查。它会检查 `HBUILDERX_PATH`、`WECHAT_DEVTOOLS_PATH`、微信开发者工具 CLI 的 `open/preview/upload` 帮助输出、小程序与移动管理端 `mp-weixin` 生成产物补丁是否已生效、端侧 API 基址是否以 `/api` 结尾，以及对应后端 `/ready` 状态。本地 `127.0.0.1` / `localhost` API 基址会被标记为 `manual`，表示适合开发者工具但真机仍需切换为同网段可访问地址或 HTTPS 预发域名；脚本通过不等于真机权限、基础库和实际扫码/定位/拍照已完成。

如果你希望把浏览器、微信开发者工具和现有验证串成一条入口，可直接使用：

```powershell
cd E:\codex-xm\daodaorv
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
- 微信开发者工具 CLI 有时会在退出码为 0 时输出 `[error]` 或 `× Automatic Preview`，`desktop:wechat` 会把这类语义失败也标记为失败，并写入 `{command}-report.json`。
- `auto-preview` 会自动追加 `--trust-project`，已验证小程序端和移动管理端可顺序生成 `auto-preview-info.json`；不要并发运行两个微信 CLI 自动化命令，因为本地 IDE 自动化服务默认共用 `127.0.0.1:24680`，并发容易互相抢占。
- 如需指定微信开发者工具自动化端口，可追加 `--port <端口>`；如果 IDE 已经在另一个端口启动，需要先退出微信开发者工具再指定新端口。
- `auto-replay` 适合执行微信开发者工具录制出的自动化用例，可追加 `--replay-all --replay-config-path <配置文件>`；仓库不会伪造录制文件，首次需要在微信开发者工具内录制或维护真实回放配置。
- `desktop:mini` 使用官方 `miniprogram-automator` 深度连接微信开发者工具自动化端口，当前最佳实践是 `--connect-only`：先由仓库已验证的微信 CLI 打开 `auto --auto-port`，再连接 `ws://127.0.0.1:<端口>`，避免 Windows 中文路径下 SDK 直接 `spawn(cli.bat)` 不稳定。
- `desktop:mini -- miniprogram patrol --connect-only --auto-port 9420` 已验证会真实 `reLaunch` 小程序端核心页面：`pages/index/index`、`pages/vehicle/list`、`pages/community/index`、`pages/hosting/index`、`pages/profile/index`、`pages/auth/login`，报告写入 `output/mini-automator/miniprogram/patrol-report.json`。
- `desktop:mini -- mobile-admin patrol --connect-only --auto-port 9421` 已验证会真实 `reLaunch` 移动管理端核心页面：`pages/login/index`、`pages/workbench/index`、`pages/tasks/index`、`pages/hosting/index`、`pages/mine/index`，报告写入 `output/mini-automator/mobile-admin/patrol-report.json`。
- `desktop:workflow` 先检查，再运行仓库测试、PC 浏览器 E2E、微信开发者工具预览，并对小程序端和移动管理端执行 `desktop:mini` 页面巡检。
- 在 Codex in-app Browser 做 PC 管理端本地视觉验收时，优先打开 `http://localhost:5173/`；部分浏览器安全/拦截策略会对 `http://127.0.0.1:5173/` 返回 `ERR_BLOCKED_BY_CLIENT`，但同一 Vite 服务通过 `localhost` 可正常加载。后端 API 基址仍可按环境配置继续使用 `http://127.0.0.1:3001/api`。
- 临时交互式浏览器操作可使用已安装的 `agent-browser`：先 `agent-browser open <url>`，再 `agent-browser snapshot -i` 获取元素引用，随后 `click`、`fill`、`screenshot`。批量巡检仍优先用仓库脚本。
- 这套入口依赖本机已安装的 HBuilderX、微信开发者工具 CLI、`agent-browser`、`miniprogram-automator` 和仓库现有 Playwright 依赖，不会替代真机拍照、扫码、定位和人工审核。

`npm run payment:reconciliation-diff -- --internal <finance.csv> --channel-statement <statement.csv|statement.xlsx> --provider wechat` 用于对比 PC 财务 reconciliation 导出 CSV 与微信/支付宝渠道账单样例，当前可识别已匹配、金额不一致、内部缺失、渠道缺失和渠道交易号重复，并为每条差异输出中文 `reviewAction` 处理建议；渠道账单支持 CSV/TXT/XLSX 和文本/HTML 形式 `.xls`。它不下载真实渠道账单，也不写入差异台账。

### 分端入口

```powershell
cd E:\codex-xm\daodaorv\backend
npm run typecheck
npm test
```

```powershell
cd E:\codex-xm\daodaorv\admin-console
npm run typecheck
npm test
npm run test:e2e
```

```powershell
cd E:\codex-xm\daodaorv\mobile-admin
npm run typecheck
npm test
```

```powershell
cd E:\codex-xm\daodaorv\miniprogram
npm run test:contract
npm run test:smoke
```

### 并发索引迁移失败恢复

本手册只适用于下面两个只含一条 `CREATE INDEX CONCURRENTLY` 的迁移：

- `20260713011000_order_immutability_indexes`
- `20260713012000_order_archive_index`

不要把本流程用于其他迁移。先把 `DATABASE_URL` 指向发生迁移失败的目标库，再确认 Prisma 记录的失败迁移；下面使用 PowerShell，连接串必须替换为目标环境的真实值：

```powershell
cd E:\codex-xm\daodaorv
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
cd E:\codex-xm\daodaorv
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
- 2026-07-26 当前 Docker Desktop 安装在 `C:\Users\daodaorv\AppData\Local\Programs\DockerDesktop`，Linux engine、PostgreSQL 和 backend 已启动并通过 `/ready` 检查。
- 2026-07-26 当前 HBuilderX 为 `C:\Program Files (x86)\HBuilderX\HBuilderX.exe`，微信开发者工具 CLI 为 `C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat`，路径已写入根级 `.env` 并通过 `npm.cmd run toolchain:readiness`。小程序端与移动管理端 `manifest.json` 已按远端权威版本恢复；两端 `mp-weixin` 生成产物仍需在 HBuilderX 中重新生成后再执行对应运行时补丁。
- 2026-07-27 根级 `.env` 已把本机 Docker backend 和真实 API smoke 统一指向隔离库 `daodao_test`；`npm.cmd run db:reset:test-data`、PC 管理端测试、移动管理端真实 API smoke、小程序真实合同测试和仓库级总闸门均已通过。Mac 迁移遗留的 `._*` AppleDouble 文件已在 Git 与 Vitest 收集边界排除。
- `docker compose ps` 在受限执行上下文中可能出现噪声告警，交互式 shell 复核结果优先
- PowerShell 执行策略可能拦截 `npm.ps1`；本机已验证 `npm.cmd run toolchain:readiness` 可绕过该问题并正常返回 Docker/HBuilderX/微信开发者工具 readiness。


## 正式小程序支付接入（2026-09-17）

租车、营地和旅游支付现接入微信 APIv3 / 支付宝 RSA2 正式下单协议，替换 status_refresh 占位参数；缺商户配置拒绝下单。创建支付增加可选 `authCode`（在线支付必需，余额无需），由后端交换付款人身份。回调固定 `/api/v1/payments/notify/wechat`（原始 JSON、验签解密、成功 204）和 `/api/v1/payments/notify/alipay`（form 表单、RSA2 验签、成功纯文本 success），不使用自定义 CHANNEL_CALLBACK_SECRETS。

重复通知在数据库事务中防重；状态回查可向渠道查单补记。取消订单迟到收款只记录待财务核查，不恢复订单。未实现自动关单、渠道退款、公钥自动轮换或完整平台账号绑定。PC 财务沿用现有事实源，移动管理端不新增支付审核功能。正式环境禁用原平台快捷登录的默认测试账号，暂用手机号登录。

材料、配置、Docker 复现和验收边界见[正式支付准备清单](小程序正式支付准备清单.md)；配置检查使用 `npm run payment:online-readiness`。代码对接不等于真实商户联调完成，仍需凭证、公网 HTTPS 回调和两平台真机验收。
