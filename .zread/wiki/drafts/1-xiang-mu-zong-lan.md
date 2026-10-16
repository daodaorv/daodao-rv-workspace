本文档是“快速开始”系列的第一页，面向刚接触仓库的初学者。仓库将 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端放在同一个工作区同步开发和验证；当前事实以源码、运行结果和结果文档为准，历史计划与验收记录只用于追溯，不作为现行接口事实源。

Sources: [README.md](README.md#L5-L5)

## 仓库是什么

这是一个叨叨房车四端同步工作区：用户在小程序发起业务，PC 管理端负责审核、配置与运营，移动管理端负责现场执行，后端统一承接用户端、管理端和现场端接口。`README` 已把当前文档入口集中维护，包括项目现状、文档索引、跨端契约、开发环境、需求计划和共享业务定义。

Sources: [README.md](README.md#L9-L25)

### 顶层结构

```text
daodaorv/
├── backend/       # Fastify + Prisma 统一后端
├── admin-console/ # Vue 3 + Element Plus PC 管理端
├── miniprogram/   # uni-app 用户小程序
├── mobile-admin/  # uni-app 移动管理端
├── docs/          # 现状、契约、模块记录
├── scripts/       # 根级启动与验证编排
└── package.json   # 四端统一命令入口
```

Sources: [README.md](README.md#L5-L5)

## 四端职责

| 端 | 工程目录 | 主要职责 | 可核验入口 |
| --- | --- | --- | --- |
| 用户小程序 | `miniprogram` | 用户发起和查看业务，包含首页、社区、托管、商城、我的等入口 | [miniprogram/pages.json](miniprogram/pages.json#L2-L120) |
| PC 管理端 | `admin-console` | 审核、配置、调度、财务和运营，使用 Vue 3、Element Plus、Vite、Playwright | [admin-console/package.json](admin-console/package.json#L6-L24) |
| 移动管理端 | `mobile-admin` | 工作台、租赁执行、托管任务、整备维修工单、销售交付等现场动作 | [mobile-admin/pages.json](mobile-admin/pages.json#L2-L50) |
| 后端 | `backend` | 统一 API、鉴权、业务状态机、上传和数据库访问 | [backend/src/app.ts](backend/src/app.ts#L105-L161) |

Sources: [README.md](README.md#L5-L5), [miniprogram/pages.json](miniprogram/pages.json#L2-L120), [mobile-admin/pages.json](mobile-admin/pages.json#L2-L50), [admin-console/package.json](admin-console/package.json#L6-L24)

## 后端路由边界

后端在同一个 Fastify 应用中按三类前缀挂载路由，端侧不维护平行状态机：

| 前缀 | 消费方 | 覆盖范围 |
| --- | --- | --- |
| `/api/v1` | 小程序、公开用户接口 | 认证、车辆、订单、支付、托管、会员、社区、内容、上传等 |
| `/api/admin/v1` | PC 管理端 | 用户、车辆、订单、财务、合作、内容、系统权限、媒体库等 |
| `/api/ops/v1` | 移动管理端 | 现场履约、服务工单、静态停放现场、销售交付等 |

Sources: [backend/src/app.ts](backend/src/app.ts#L167-L204), [backend/src/app.ts](backend/src/app.ts#L213-L262), [backend/src/app.ts](backend/src/app.ts#L264-L276)

后端由 `buildApp` 装配 Fastify、CORS、限流、上传、Prisma、鉴权和响应插件，再注册三类路由插件。服务监听与启动放在 `server.ts`，环境变量和端口由配置层读取。

Sources: [backend/src/app.ts](backend/src/app.ts#L105-L161), [backend/src/server.ts](backend/src/server.ts#L1-L11)

## 架构总览

读图前提：箭头表示调用或数据依赖方向；三类端通过不同 API 前缀访问同一个后端，后端再通过 Prisma 访问数据库，并通过统一上传能力接收文件。

```mermaid
flowchart LR
  MP[小程序端 uni-app] --> V1["/api/v1 用户接口"]
  PC[PC 管理端 Vue] --> ADM["/api/admin/v1 管理接口"]
  MA[移动管理端 uni-app] --> OPS["/api/ops/v1 现场接口"]
  V1 --> BE[Fastify 后端]
  ADM --> BE
  OPS --> BE
  BE --> DB[(PostgreSQL / Prisma)]
  BE --> UP[上传与媒体存储]
```

Sources: [backend/src/app.ts](backend/src/app.ts#L273-L276), [backend/src/app.ts](backend/src/app.ts#L145-L161)

## 验证与数据边界

根目录 `package.json` 已提供统一的 `lint`、`typecheck`、`test` 和构建入口。其中 `npm test` 会串联后端、PC 管理端、移动管理端、小程序和隔离 HTTP 测试，适合作为仓库级验证的起点。

Sources: [package.json](package.json#L25-L30)

验证基线还强调数据库隔离：`daodao_dev` 是唯一长期保留的项目开发库，写入型自动化测试每次创建并回收 `daodao_test_run_*` 临时库，不得迁移、播种或改写开发库。跨端契约文档也固定了同样的临时库边界。

Sources: [README.md](README.md#L31-L38), [docs/contract-sync.md](docs/contract-sync.md#L3-L3)

## 建议阅读顺序

| 顺序 | 页面 | 目的 |
| --- | --- | --- |
| 1 | [快速启动](2-kuai-su-qi-dong) | 了解如何把四端跑起来 |
| 2 | [本地环境与工具链](3-ben-di-huan-jing-yu-gong-ju-lian) | 核对 Windows 开发环境 |
| 3 | [常用开发与验证命令](5-chang-yong-kai-fa-yu-yan-zheng-ming-ling) | 掌握日常验证入口 |
| 4 | [四端同构与分工](7-si-duan-tong-gou-yu-fen-gong) | 深入理解端侧职责 |
| 5 | [后端接口架构与路由边界](8-hou-duan-jie-kou-jia-gou-yu-lu-you-bian-jie) | 理解三类 API 边界 |
| 6 | [数据库模型与共享业务对象](9-shu-ju-ku-mo-xing-yu-gong-xiang-ye-wu-dui-xiang) | 理解数据与业务对象 |
| 7 | [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan) | 理解跨端契约维护规则 |