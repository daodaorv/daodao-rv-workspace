# 本地环境与验证

更新日期：2026-05-17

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
cd E:\daodaorv\backend; npm install
cd E:\daodaorv\admin-console; npm install
cd E:\daodaorv\mobile-admin; npm install
cd E:\daodaorv\miniprogram; npm install
```

### 2. 启动数据库与后端

```powershell
cd E:\daodaorv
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
cd E:\daodaorv
npm run db:reset:test-data
```

说明：

- 该命令会清空本地开发库 `daodao_dev`
- 自动执行 Prisma migrate reset、基础 seed 与人工验收 seed
- 所有人工验收数据统一带 `[TEST]`、`TEST-`、`test_` 标记
- 重置完成后会自动等待 `http://127.0.0.1:3001/ready`

详细覆盖范围见 [测试数据初始化与验收清单](测试数据初始化与验收清单.md)。

### 3. 前端与端内验证

- `admin-console`：`npm run dev`
- `mobile-admin`：使用 HBuilderX 打开 `E:\daodaorv\mobile-admin`
- `miniprogram`：使用 HBuilderX 打开 `E:\daodaorv\miniprogram`

如果 HBuilderX 重新生成或覆盖了小程序端 `unpackage/dist/dev/mp-weixin`，在导入微信开发者工具前执行一次：

```powershell
cd E:\daodaorv
npm --prefix miniprogram run patch:mp-weixin
```

该脚本只修补开发期生成产物：关闭 8090 HBuilderX 日志 socket 噪声、修正微信不允许的 `1006` close code，并把旧产物里页面装修 `example.com` 占位图透传恢复成本地静态图兜底。业务接口仍以 `/api/v1/*` 和当前源码为准。

## 推荐验证命令

### 仓库级总闸门

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
```

### 其他常用入口

```powershell
cd E:\daodaorv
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

`npm run payment:reconciliation-diff -- --internal <finance.csv> --channel-statement <statement.csv|statement.xlsx> --provider wechat` 用于对比 PC 财务 reconciliation 导出 CSV 与微信/支付宝渠道账单样例，当前可识别已匹配、金额不一致、内部缺失、渠道缺失和渠道交易号重复，并为每条差异输出中文 `reviewAction` 处理建议；渠道账单支持 CSV/TXT/XLSX 和文本/HTML 形式 `.xls`。它不下载真实渠道账单，也不写入差异台账。

### 分端入口

```powershell
cd E:\daodaorv\backend
npm run typecheck
npm test
```

```powershell
cd E:\daodaorv\admin-console
npm run typecheck
npm test
npm run test:e2e
```

```powershell
cd E:\daodaorv\mobile-admin
npm run typecheck
npm test
```

```powershell
cd E:\daodaorv\miniprogram
npm run test:contract
npm run test:smoke
```

### Readiness 体检

```powershell
cd E:\daodaorv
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

- 真机、小程序 IDE、HBuilderX 运行表现仍需人工复核
- 真实支付渠道、真实消息渠道和生产环境配置需要按环境继续联调
- `docker compose ps` 在受限执行上下文中可能出现噪声告警，交互式 shell 复核结果优先
