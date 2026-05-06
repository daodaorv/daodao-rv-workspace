# AI 协作接手指南：Daodao RV 四端同步开发

更新时间：2026-05-03  
适用对象：Claude Code、Codex、其它可读写本工作区的 AI 编码工具

## 1. 接手前先读这几条

- 当前工作区 `E:\daodaorv` 已经不是“文档仓库”，而是包含 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端源码、测试、Docker 和联调脚本的一体化工作区。
- 小程序端是业务锚点。字段名、状态码、接口路径和页面真实行为必须优先以小程序现状和小程序 API 契约为准，再同步 backend、PC 管理端和移动管理端。
- 不允许只做页面壳、mock 或占位接口就声明完成。一个节点完成必须同时满足：真实 backend 可用、相关端真实接入、自动化测试通过、Docker/本地服务可复现、文档同步。
- 当前推荐节奏是“小节点、红绿测试、真实 smoke、文档同步”。不要长时间分叉做大而全重构。
- 根目录 `npm test` 是最终闸门之一，里面已经包含 Docker base image guard、backend contract、admin-console 单测/E2E、mobile-admin scaffold/smoke/真实 API smoke、miniprogram smoke/contract 等链路。
- 根目录 `CLAUDE.md` 是 Claude Code 入口，`AGENTS.md` 是其它 AI 编码工具入口；两者都只做轻量指针，本文件和 `docs\contract-sync.md` 才是持续接手主文档。

## 2. 单一事实源

开发前必须优先核对以下文件，避免四端各造一套契约：

- `E:\daodaorv\跨端共享业务定义.md`
- `E:\daodaorv\miniprogram\types\enums.ts`
- `E:\daodaorv\miniprogram\docs\小程序端API.md`
- `E:\daodaorv\backend\docs\小程序端联调清单-v1.0.md`
- `E:\daodaorv\backend\docs\三端后端总体规划-v1.0.md`
- `E:\daodaorv\admin-console\PC管理端产品需求与设计文档.md`
- `E:\daodaorv\admin-console\PC管理端前端技术方案.md`
- `E:\daodaorv\mobile-admin\移动管理端需求文档-v3.0.md`
- `E:\daodaorv\docs\contract-sync.md`

`docs\contract-sync.md` 是当前跨端闭环进度和验证证据的滚动同步文档。每完成一个节点都要追加同步记录。

## 3. 四端结构与职责

### 3.1 miniprogram：C 端小程序

- 路径：`E:\daodaorv\miniprogram`
- 技术：uni-app / Vue / uview-plus / 小程序运行环境。
- 职责：用户认证、车辆浏览、收藏、库存锁定、下单、支付/转账凭证、驾驶证/联系人、首页内容、社区、租车须知、托管/众筹/钱包/营地/旅游等用户侧流程。
- 关键目录：
  - `pages\index`：首页。
  - `pages\vehicle`：车辆列表/详情。
  - `pages\order`：订单、支付、转账凭证、确认页。
  - `pages\community`、`pages\community-sub`：社区。
  - `pages\profile`、`pages\profile-sub`：用户资料、联系人、钱包等。
  - `pages\hosting`、`pages\hosting-sub`：托管中心。
  - `utils`：请求、网络错误、数据清洗等。
  - `tests\unit`、`tests\contract`、`scripts\real-api-smoke.mjs`：自动化验证。

注意：`uni.request` 曾把 `undefined` 序列化成真实 query 值并触发后端 enum 错误，现有 guard 是 `miniprogram\utils\request-data.ts::omitUndefinedFields`，后续新增请求也要复用类似策略。

### 3.2 backend：模块化单体后端

- 路径：`E:\daodaorv\backend`
- 技术：Node 24、Fastify、Prisma、PostgreSQL、Zod、JWT、Vitest。
- 职责：为小程序、PC 管理端、移动管理端提供真实 API、鉴权、迁移、种子数据、上传、本地 Docker 部署。
- 关键目录：
  - `src\routes`：业务路由，包括 `fulfillment.ts`、`payment-review.ts`、`wallet-withdrawals.ts`、`hosting-*`、`crowdfunding-projects.ts`、`campsites.ts`、`tours.ts`、`health.ts`。
  - `src\modules`、`src\services`、`src\plugins`、`src\utils`：领域逻辑、服务、插件、工具。
  - `prisma`：schema、migration、seed。
  - `tests`：contract tests，目前覆盖认证、城市/门店、车辆、订单、支付、上传、社区、support、履约、托管、钱包、众筹、营地、旅游等。
- 后端原则：模块化单体，清晰领域边界，后续可拆；不能写成本地玩具服务。

### 3.3 admin-console：PC 管理端

- 路径：`E:\daodaorv\admin-console`
- 技术：Vue 3、TypeScript、Vite、Element Plus、Pinia、Vue Router、Axios、Vitest、Playwright。
- 职责：平台运营管理、订单/支付审核、履约派发、门店/内容配置、托管/众筹/钱包/营地/旅游等 PC 职责内的审核和工作台。
- 关键模块：
  - `src\modules\dashboard`
  - `src\modules\orders`
  - `src\modules\fulfillment`
  - `src\modules\stores`
  - `src\modules\content`
  - `src\modules\hosting`
  - `src\modules\crowdfunding`
  - `src\modules\wallet`
  - `src\modules\campsite`
  - `src\modules\tour`
- 近期重点已经大量补齐 page-flow、payload、display、action guard。新增页面优先延续“页面逻辑 helper + 单测 + Vue 只接入 helper”的模式。

### 3.4 mobile-admin：移动管理端

- 路径：`E:\daodaorv\mobile-admin`
- 技术：uni-app / Vue / Node 原生 test / HBuilderX 和微信开发者工具 smoke。
- 职责：现场履约执行，不承接 PC 审核职责。当前真实页面包括：
  - `pages\login`
  - `pages\workbench`
  - `pages\tasks`
  - `pages\hosting`
  - `pages\mine`
- 关键工具：
  - `utils\api-logic.mjs`
  - `utils\task-page-logic.mjs`
  - `utils\task-action-logic.mjs`
  - `utils\hosting-logic.mjs`
  - `utils\hosting-page-logic.mjs`
  - `scripts\validate-scaffold.mjs`
  - `scripts\real-api-smoke.mjs`
- 页面必须注册在 `pages.json`，未注册页面会被 scaffold 测试拦截。不要保留未联调的孤儿页面。

## 4. 当前进度快照

### 4.1 基建状态

已落地：

- 根目录工作区脚本：`lint`、`typecheck`、`test`、`test:contract`、`test:smoke`、`docker:prepare`、`docker:up`、`docker:down`。
- Docker Compose：`postgres` + `backend`。
- backend migration/seed：Prisma migration、`prisma:seed`。
- backend health/readiness：`/ready`。
- admin-console 单测与 Playwright E2E。
- mobile-admin scaffold、unit、toolchain smoke、页面 smoke、真实 API smoke。
- miniprogram UI/unit、contract、真实 API smoke。
- `.omx\plans` 下为每个节点保留 `prd-*.md` 和 `test-spec-*.md`。
- `docs\contract-sync.md` 滚动记录每个闭环节点的计划、改动、验证和风险。

### 4.2 P0 已闭环

以下 P0 已具备真实 backend、前端接入和自动化验证：

- 认证与用户资料。
- 城市/门店。
- 车辆列表、详情、收藏、库存锁定。
- 订单创建、价格试算、列表、详情、取消、删除、状态刷新。
- 支付创建、支付状态回查、转账凭证上传。
- 驾驶证/核心资料上传。

### 4.3 P1 已闭环或正在强化

已闭环：

- 首页核心内容位：`banners`、`notices`，小程序读取真实接口，PC 管理端 `/content/home` 可配置。
- 社区主链路：列表、详情、点赞、评论、收藏、发布、用户主页、关注、图片上传。
- 租车须知：`GET/PUT /api/v1/rules/rental`，小程序订单确认页读取真实接口，PC 管理端 `/content/rental-rules` 可配置。
- 联系人：`GET/POST/PUT/DELETE /api/v1/contacts`，联系人驾驶证正反面已先上传再保存。
- 门店详情：`GET /api/v1/stores/{id}`，已补 `openingDate`。
- 支付审核闭环：小程序提交转账凭证，PC 管理端 `/orders/review` 可通过/驳回，小程序列表/详情/转账页/收银台显示审核结果并支持重传。
- 履约协同最小闭环：PC 派发 `pickup`/`return`，mobile-admin 工作台/任务中心读取并推进任务，完成后联动订单状态。
- owner-car 现场核验：PC 审核自有车托管申请后生成 `hosting_verify` 任务，mobile-admin 托管页可完成核验并让申请进入 `verified`。

近期强化完成：

- `admin-console` 店铺列表 display guards。
- `admin-console` 首页内容 display guards。
- `admin-console` 租车须知 display guards。
- `mobile-admin` 任务中心 identity/display guards。

### 4.4 P2 已有最小 MVP 闭环

虽然原始优先级是 P2，但当前仓库已经实现了多个 P2 最小闭环，后续只做主链路必要修补，不做炫技扩展：

- 钱包/提现：小程序余额、流水、提现；PC 提现审核；backend 记账和回补。
- 托管中心：热门车型、车型详情、新车申请、车型预约、自有车托管申请、PC 审核、现场核验、托管收益/提现最小链路。
- 众筹中心：车型池、项目创建、项目列表/详情、认购、我的项目/份额/统计、PC 项目审核。
- 营地：营地列表/详情/预订/支付跳转/订单详情，PC 营地预订工作台。
- 旅游：旅游批次/预订/支付/取消，PC 旅游预订工作台。

## 5. 标准开发工作流

每个功能节点必须按以下顺序推进：

1. 从小程序真实页面、API、types、stores 中确认字段和行为。
2. 校对共享业务定义、状态字典和小程序 API 文档。
3. 在 `.omx\plans` 写入本节点 `prd-YYYY-MM-DD-*.md` 和 `test-spec-YYYY-MM-DD-*.md`。
4. 先写失败测试，确认红灯失败原因是目标缺口，而不是测试语法错误。
5. 实现 backend 模型、接口、校验、鉴权、迁移、种子数据和 Docker 运行能力。若该节点 backend 已存在，则不要重复造接口，只补缺口。
6. 把小程序接到真实 backend，避免 mock。
7. 只在 PC 管理职责内开发 admin-console 页面/动作，只在现场执行职责内开发 mobile-admin 页面/动作。
8. 补齐单元测试、接口/contract 测试、必要的页面流/E2E/smoke。
9. 跑 targeted test、端内全量测试、根目录 lint/typecheck/test。
10. 更新 `docs\contract-sync.md`，记录计划、修改文件、红绿测试、真实 smoke 证据和剩余风险。

## 6. TDD 和 guard 模式

近期最稳定的开发模式：

- 把页面逻辑抽到 `*-page-logic.ts` 或 `*-page-logic.mjs`。
- 测试逻辑 helper，而不是只测 Vue 模板。
- 页面只做 `computed` 接入和事件调用，减少模板里直接读原始 payload。
- 对真实 backend payload 做三层防线：
  - API helper：请求参数 trim、空白/异常值丢弃、必填项请求前抛错。
  - page-flow helper：加载防重入、鉴权失效、普通错误、状态写入、动作 busy。
  - display helper：row key、展示标题、兜底文案，避免模板直接消费脏字段。
- 动作入口必须先做 id/status guard，再弹确认框，再发真实 API。
- 列表数据写入页面状态前要过滤非对象项、缺少稳定 id 的项，字段统一 trim。

## 7. 常用命令

### 7.1 根目录

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
npm run test:contract
npm run test:smoke
npm run docker:prepare
npm run docker:up
npm run docker:down
```

### 7.2 backend

```powershell
cd E:\daodaorv\backend
npm run build
npm run lint
npm run typecheck
npm test
npm run prisma:migrate
npm run prisma:deploy
npm run prisma:seed
```

### 7.3 admin-console

```powershell
cd E:\daodaorv\admin-console
npm test
npm run test:e2e
npm run test:smoke
npm run lint
npm run typecheck
npm run build
```

### 7.4 mobile-admin

```powershell
cd E:\daodaorv\mobile-admin
npm test
npm run test:unit
npm run test:toolchain
npm run test:smoke
npm run lint
npm run typecheck
```

### 7.5 miniprogram

```powershell
cd E:\daodaorv\miniprogram
npm test
npm run test:ui
npm run test:contract
npm run test:smoke
npm run postinstall
```

注意：不要用 `npx --prefix miniprogram tsc --noEmit` 当小程序验证标准；该项目的小程序验证入口是 `test:ui`、`test:contract`、`test:smoke`。

## 8. Docker 与本地服务

根目录 `docker-compose.yml` 启动：

- `postgres:16-alpine`
- `backend`

默认端口：

- PostgreSQL：`${POSTGRES_PORT:-5432}`
- backend：`${BACKEND_PORT:-3001}`

关键环境变量见根目录 `.env.example`：

- `BACKEND_BASE_IMAGE=daodao-backend-base:24-alpine`
- `BACKEND_BASE_IMAGE_SOURCE=node:24-alpine@sha256:...`
- `BACKEND_BASE_IMAGE_TAR=`
- `ADMIN_CONSOLE_API_BASE_URL=http://127.0.0.1:3001/api`
- `MOBILE_ADMIN_API_BASE_URL=http://127.0.0.1:3001/api`
- `MINIPROGRAM_API_BASE_URL=http://127.0.0.1:3001/api`

Docker Hub 拉取 `node:24-alpine` 不稳定的问题已经做过工程化防护：

- compose 不再默认直接用 public `node:24-alpine`，而是默认用本地 alias `daodao-backend-base:24-alpine`。
- `npm run docker:prepare` 会基于 `BACKEND_BASE_IMAGE_SOURCE` 或 `BACKEND_BASE_IMAGE_TAR` 准备本地 base image。
- 根目录 `npm test` 包含 guard：
  - `docker compose no longer defaults backend build arg to public node image`
  - `backend Dockerfile defaults to the local backend base image alias`

如果后续仍遇到拉取问题，优先把 `.env` 里的 `BACKEND_BASE_IMAGE_SOURCE` 换成内网/私有镜像仓库地址或提供 `BACKEND_BASE_IMAGE_TAR`，不要把 compose 默认值改回公共镜像。

## 9. 本地联调与故障排查

### 9.1 小程序报 `ERR_CONNECTION_REFUSED 127.0.0.1:3001`

先查服务，不要先改前端：

```powershell
cd E:\daodaorv
docker compose ps
docker compose up -d postgres backend
Invoke-RestMethod http://127.0.0.1:3001/ready
```

原因通常是 Docker Desktop 或 postgres/backend 容器没起来。

### 9.2 WeChat WXSS 字体报 `do-not-use-local-path`

不要切成本地 font path。已验证修复路径是：

```powershell
cd E:\daodaorv\miniprogram
npm run postinstall
```

它会运行 `scripts\fix-uview-font.js` 和 `scripts\sync-uview-plus.js`，用 data URI 同步 uview font。

### 9.3 中文乱码/模板损坏

历史上 HBuilderX/Vue 报 `Element is missing end tag` 曾由 mojibake 损坏闭合标签导致，例如 `?/text>`、`?/view>`。遇到类似问题先做 UTF-8 aware 读取和局部扫描，不要盲目重写页面。

### 9.4 PowerShell 与搜索

优先用 `rg`，但 Windows 下偶尔会 `Access is denied`。遇到时用 `Get-ChildItem`、`Get-Content`、`Select-String` 替代，不要卡住。

## 10. 测试闸门和完成标准

小改动最少要跑：

- 目标文件对应 targeted test。
- 所属端 `npm test` 或等价端内全量。

标准节点完成前必须跑：

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
```

完成汇报必须包含：

- 改了哪些关键文件。
- 跑了哪些命令。
- 红灯失败原因和绿灯通过结果。
- 真实 smoke 输出里的关键业务证据，例如 `orderNo`、`paymentNo`、`pickupTaskNo`、`ownerCarVerifyTaskNo`、`updatedOrderNo`。
- 还剩什么风险或下一步。

backend 测试日志里出现预期的 401/404 negative-path 错误并不代表失败，以命令 exit code 和测试汇总为准。

## 11. 当前测试基线

最近一次已验证基线：

- `admin-console npm test`：34 files / 254 tests passed。
- `mobile-admin npm test`：scaffold、166 unit tests、toolchain smoke、页面 smoke、真实 API smoke 全部通过。
- `backend npm test`：20 files / 56 contract tests passed。
- 根目录 `npm run lint`：backend/admin-console/mobile-admin 通过。
- 根目录 `npm run typecheck`：backend/admin-console/mobile-admin 通过。
- 根目录 `npm test`：通过，并包含 Docker base image guard、真实 API smoke 和四端验证链路。

后续不要引用旧测试数量作为永恒事实；每轮以最新命令输出为准。

## 12. 下一步开发建议

优先继续 P1/P0 主链路的剩余页面级高风险点，而不是跳到 P2 炫技能力：

- mobile-admin 托管页：继续压平任务卡片、核验动作、异常 payload 和展示兜底。
- mobile-admin 工作台：复查最近任务和 summary 是否还有缺少稳定 id/row key 的边缘分支。
- admin-console 履约/托管相关页面：继续对齐 mobile-admin 的任务 payload/display/action guard。
- 小程序真实主链路：若发现运行时新错误，先核对小程序当前页面和真实 API，再同步 backend/admin/mobile。

每次切新节点都要新建：

- `.omx\plans\prd-YYYY-MM-DD-节点名.md`
- `.omx\plans\test-spec-YYYY-MM-DD-节点名.md`

然后按红绿测试推进。

## 13. 给 Claude Code 的执行提示

进入仓库后建议先运行只读检查：

```powershell
cd E:\daodaorv
Get-Content .\docs\AI协作接手指南-Claude-Code.md
Get-Content .\docs\contract-sync.md -Tail 160
Get-ChildItem .\.omx\plans | Sort-Object Name | Select-Object -Last 20
```

如果要开始一个节点：

- 先找小程序真实页面和 API 契约。
- 再找 backend 路由和 contract tests。
- 再找 admin-console/mobile-admin 是否已有对应页面和 page-flow tests。
- 先补测试红灯，再实现。
- 不要跳过 `docs\contract-sync.md`。

如果要并行：

- 拆成不重叠写入范围，例如 backend contract、admin page、mobile page、docs/test verifier。
- 同一批文件不要让多个 agent 同时写。
- 关键判断和最终集成由主 agent 负责。

## 14. 重要禁忌

- 不要把 backend compose 默认值改回 `node:24-alpine` 公共镜像。
- 不要绕过小程序契约新增三端私有状态码。
- 不要为凑四端而硬造页面；PC 只做平台管理职责，mobile-admin 只做现场执行职责。
- 不要把 seed 登录账号密码硬编码回 mobile-admin 登录页面。
- 不要保留未注册、未联调、不可 smoke 的 mobile-admin 页面。
- 不要只跑单端测试就宣称四端闭环。
- 不要用手工改库替代 Prisma migration/seed。
- 不要在未确认服务状态前，把 `ERR_CONNECTION_REFUSED` 当成前端 bug。

## 15. 交接结论

当前项目已经进入“持续小节点闭环强化”阶段，而不是“从零搭骨架”阶段。最安全的后续路径是：

1. 继续以小程序真实主链路为锚。
2. backend 保持 Docker 可复现和 contract test 优先。
3. admin-console 和 mobile-admin 只补各自职责内的最小必要页面/动作。
4. 每个节点都走计划、红灯、实现、绿灯、真实 smoke、文档同步。

如果 Claude Code 只记住一句话：**不要脱离小程序真实契约和根目录 `npm test` 闸门推进开发。**
