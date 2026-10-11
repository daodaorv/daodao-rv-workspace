本页是叨叨房车四端仓库的全局导览，面向刚接触本项目、尚不熟悉工程结构与业务边界的开发者。目标是在阅读其他深入文档之前，先建立一张"这是什么系统、由哪几块组成、代码放在哪里、彼此怎么连接"的心智地图。本页只负责勾勒整体轮廓与阅读路径，具体到某个业务域的规则、字段与状态机，请沿本页末尾的阅读顺序进入对应章节。

## 项目是什么

叨叨房车是一个面向房车租赁、托管、销售与营地旅游的**中文业务平台**，代码以"四端同步开发与验证工作区"的形态组织在一个仓库中。仓库只保留当前仍然有效的结果文档，历史过程性的 PRD、测试计划与临时协作文档已从仓库移除，因此你在仓库里看到的一切都应被理解为"当前事实"，而不是历史演进。

Sources: [README.md](README.md#L1-L5)

整个平台以**小程序端为业务锚点**：所有跨端共享的业务对象、状态码与接口字段，都以小程序端的真实实现与契约为基准，后端、PC 管理端、移动管理端必须与之保持同步。

Sources: [AGENTS.md](AGENTS.md#L28-L31)，[跨端共享业务定义.md](跨端共享业务定义.md#L92-L97)

项目当前**尚未正式投入运营**。这意味着仓库奉行一条与常见维护型项目截然不同的原则：对尚未形成真实线上数据、外部消费者或正式运营依赖的旧接口、旧路由、旧字段、旧表结构，最新需求确定后应**直接删除或改写**，不得为"兼容"堆砌补丁、别名与兜底逻辑；只有在存在真实线上数据、已知外部调用方或用户明确要求时才允许引入兼容层。

Sources: [AGENTS.md](AGENTS.md#L38-L44)

## 四端协作模型

"四端"指四个独立运行、协同交付的前后端工程。它们共享同一套业务对象与契约，但各自承担不同的职责与受众。下表是四端的结构总览：

| 端 | 目录 | 技术栈 | 核心职责 | 主要使用者 |
| --- | --- | --- | --- | --- |
| 小程序端 | `miniprogram/` | uni-app + Vue 3 + Pinia | 用户发起业务、用户可见结果 | 客户（C 端用户） |
| PC 管理端 | `admin-console/` | Vue 3 + Vite + Element Plus | 审核、配置、结算与风控 | 平台运营 / 财务 / 管理员 |
| 移动管理端 | `mobile-admin/` | uni-app + Vue 3 + Pinia | 现场执行、核验与证据回传 | 现场执行人员 |
| 后端 | `backend/` | Fastify + Prisma + PostgreSQL | 统一接口、状态机、数据约束 | 上述三端统一调用 |

Sources: [docs/development-environment.md](docs/development-environment.md#L96-L101)，[backend/package.json](backend/package.json#L24-L39)，[admin-console/package.json](admin-console/package.json#L17-L24)，[miniprogram/package.json](miniprogram/package.json#L23-L31)，[mobile-admin/package.json](mobile-admin/package.json#L19-L26)

四端的职责边界在共享业务定义中被明确锁定：**小程序端负责用户发起与用户可见结果，移动管理端负责现场执行，PC 管理端负责审核、配置、结算与风控**。移动管理端服务于小程序端的履约，不得重复发明新的业务实体、状态码与字段命名；跨端共享对象一旦变更，必须同步更新三端文档、接口契约与枚举定义。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L77-L88)

业务术语在界面上也被统一约定：端名固定为"小程序端""移动管理端""PC 管理端""后端"，不要混用 `mobile-admin`、`admin-console` 等工程名；`hosting` 显示为"托管"，`workbench` 显示为"工作台"或"履约工作台"。所有面向用户、运营人员、现场执行员可见的界面文案必须使用中文，英文仅允许用于代码标识、接口路径、枚举 code、脚本命令等。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L63-L69)

## 架构总览

下列图示描绘了四端、后端、基础设施之间的关系，以及后端内部四种路由命名空间的划分。你可以把它当作"读完本页后就应该记住的那张图"。

```mermaid
graph TB
    subgraph Clients["四端客户端"]
        MP["小程序端<br/>uni-app / 微信小程序 / H5"]
        PC["PC 管理端<br/>Vue3 + Element Plus"]
        MA["移动管理端<br/>uni-app / 微信小程序 / H5"]
    end

    subgraph Backend["后端 backend（Fastify）"]
        direction TB
        V1["/api/v1/*<br/>客户端业务接口"]
        ADMIN["/api/admin/v1/*<br/>后台管理接口"]
        OPS["/api/ops/v1/*<br/>现场执行接口"]
        INTEG["/api/integrations/*<br/>第三方回调"]
    end

    subgraph Infra["基础设施"]
        DB[("PostgreSQL 16<br/>Prisma 数据模型")]
        OSS["对象存储 OSS<br/>媒体资产"]
        PRIV["私有存储卷<br/>合同 / 验收 / 财务凭证"]
    end

    MP -->|HTTPS| V1
    MA -->|HTTPS| OPS
    PC -->|HTTPS| ADMIN
    V1 --> DB
    ADMIN --> DB
    OPS --> DB
    V1 --> OSS
    ADMIN --> PRIV
    INTEG -.->|支付/合同/客服回调| DB
```

Sources: [backend/src/app.ts](backend/src/app.ts#L165-L270)，[docker-compose.yml](docker-compose.yml#L1-L70)

后端把接口按调用方清晰隔离为四个命名空间，命名空间即权限边界：`/api/v1/*` 面向前三端的普通用户业务，`/api/admin/*` 面向 PC 管理后台，`/api/ops/*` 面向移动管理端的现场执行，`/api/integrations/*` 承接微信支付、支付宝、君子签电子合同与微信客服等第三方回调。这一分层是理解"某个接口属于哪一端"的第一把钥匙。

Sources: [backend/src/app.ts](backend/src/app.ts#L267-L270)，[backend/src/routes/wechat-customer-message.ts](backend/src/routes/wechat-customer-message.ts#L5-L7)

## 仓库结构

下面是仓库顶层结构的可视化表示（已省略依赖目录与生成产物）。作为初学者，你最先需要建立的就是这张目录地图：四个端各占一个顶层目录，`scripts/` 与 `deploy/` 承载工程脚本与发布脚本，`docs/` 与 `outputs/` 承载文档与产出。

```
daodaorv/
├── miniprogram/          # 小程序端（uni-app，微信小程序 + H5）
│   ├── pages/            # 页面（按业务分子包：mall-sub / hosting-sub / community-sub ...）
│   ├── api/              # 按域封装的接口调用
│   ├── components/       # 基础 / 业务 / 通用 / 分享组件
│   ├── stores/           # Pinia 状态
│   ├── utils/            # request / auth / 业务工具
│   ├── types/            # 跨端共享枚举与类型（共享事实源）
│   └── docs/小程序端API.md  # 小程序端 API 契约
├── admin-console/        # PC 管理端（Vue 3 + Vite + Element Plus）
│   ├── src/modules/      # 按业务域切分的页面模块
│   ├── src/api/          # 接口层（types/ 下按 27 域拆分）
│   ├── src/router/       # 路由与权限守卫
│   ├── src/layouts/      # 应用外壳与菜单定义
│   └── tests/            # 校验 + Playwright 验收
├── mobile-admin/         # 移动管理端（uni-app，现场履约）
│   ├── pages/            # 工作台 / 租赁执行 / 托管 / 看车 / 交付 / 工单
│   └── utils/ *-logic.mjs # 纯逻辑函数（便于单元测试）
├── backend/              # 后端（Fastify + Prisma + PostgreSQL）
│   ├── src/routes/       # 路由：v1 / admin-* / ops-* / integrations
│   ├── src/services/     # 领域服务（业务规则主体）
│   ├── src/lib/          # 通用库（鉴权、响应、上传策略、富文本...）
│   ├── src/plugins/      # Fastify 插件（auth / prisma / response）
│   ├── src/modules/      # 少量模块化领域（auth / health / stores）
│   └── prisma/schema.prisma # 数据模型（约 150+ model）
├── scripts/              # 根级工程脚本（启动、构建、验证、迁移）
├── deploy/               # 生产发布脚本（前端 / 后端 / H5 / nginx 路由）
├── docs/                 # 当前事实文档、模块变更记录、契约材料
├── outputs/              # 评估报告、合同体系、数据库备份等产出
└── 跨端共享业务定义.md    # 跨端共享对象、枚举与职责的权威定义
```

Sources: [backend/src/app.ts](backend/src/app.ts#L1-L101)，[admin-console/src/layouts/app-shell-navigation.ts](admin-console/src/layouts/app-shell-navigation.ts#L20-L100)，[miniprogram/pages.json](miniprogram/pages.json#L1-L88)，[mobile-admin/pages.json](mobile-admin/pages.json#L1-L50)

后端自身采用"路由—服务—库"的三层结构：`routes/` 只负责协议解析、参数校验与权限声明，`services/` 承载真正的业务规则与状态流转，`lib/` 与 `plugins/` 提供跨域复用的基础设施。理解了这一分层，你在排查问题时就能快速判断某段逻辑应该在哪一层被找到。

Sources: [backend/src/index.ts](backend/src/index.ts#L1-L22)，[backend/src/app.ts](backend/src/app.ts#L103-L159)

## 核心业务域

平台业务面相当宽，覆盖从租车到卖车、从现场履约到财务结算的完整链路。下表把主要业务域与它们的承载位置对应起来，帮助你按需索引；每个域都有独立的深入章节，本页仅给出定位。

| 业务域 | 一句话说明 | 主要承载位置 |
| --- | --- | --- |
| 租赁订单 | 平台核心履约对象，跨端共享 `orderId`/`orderNo` | `backend/src/routes/v1/orders.ts`、`services/order-*` |
| 车辆主数据与计价 | 车型字典、车辆台账、租赁价格规则 | `services/vehicle-*`、`miniprogram/types/vehicle-types.ts` |
| 支付与资金流转 | 微信/支付宝渠道、钱包、退款与预授权 | `services/online-payment-*`、`services/wallet-service.ts` |
| 分润与结算 | 收费项快照、分录、结算批次与供应商应付 | `services/commission-*`、`services/supplier-*` |
| 统一接待与咨询 | 客户身份、会话、消息与最小咨询需求 | `services/conversation-inbound.ts`、`routes/admin-conversations.ts` |
| 房车商城与寄售 | 车源、看车预约、销售交付与寄售委托 | `services/mall-*`、`routes/admin-mall.ts` |
| 托管与静态停放 | 自有车/购车托管、现场核验、静态停放套餐 | `services/hosting-*`、`services/cooperation-parking.ts` |
| 媒体资产与 OSS | 上传会话、私有读取、公共与私有资产 | `services/media-*`、`lib/upload-asset.ts` |
| 电子合同与电子签 | 模板登记、合同创建、签署与保全 | `services/electronic-contract-*`、`services/junziqian-*` |
| 钱包、会员与优惠券 | 余额、权益、领取库存与适用范围 | `services/wallet-service.ts`、`services/coupon-service.ts` |

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L103-L191)，[backend/src/app.ts](backend/src/app.ts#L165-L256)

其中值得一提的是**金额口径的统一约定**：数据库一律保存"分"，面向小程序端与管理端的接口展示"元"。这条约定贯穿订单、特惠、营地、旅游、众筹等所有涉及金额的模块，是跨端数据一致性的基础。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L186-L191)，[跨端共享业务定义.md](跨端共享业务定义.md#L181-L182)

## 数据模型与共享事实源

后端数据模型由 Prisma 描述，`backend/prisma/schema.prisma` 是数据库结构的唯一权威来源，包含约 150 个以上的 model，覆盖账号、会话、订单、支付、分润、车辆、托管、商城、内容、社区、合同等全部业务域。数据库迁移位于 `backend/prisma/migrations/`，随代码演进逐版本追加。

Sources: [backend/package.json](backend/package.json#L21-L23)，[backend/prisma/schema.prisma](backend/prisma/schema.prisma#L1-L60)

跨端共享的枚举与状态码以**小程序端代码为当前事实源**：`miniprogram/types/enums.ts` 定义统一枚举，移动管理端与 PC 管理端必须与之保持一致；修改共享枚举时必须同步更新跨端文档与接口契约。车辆类型字典等关键业务分类同样遵循"唯一代码源 + 脚本同步"的模式。

Sources: [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L9)，[跨端共享业务定义.md](跨端共享业务定义.md#L34-L36)

## 运行时与本地环境

后端是标准的 Fastify 应用：`app.ts` 组装插件与路由，`index.ts` 负责启动并拉起若干个后台 worker（电子合同、商城预约、通知、订单超时、媒体上传会话清理）。

Sources: [backend/src/app.ts](backend/src/app.ts#L103-L159)，[backend/src/index.ts](backend/src/index.ts#L9-L22)

后端运行时配置通过 zod 校验环境变量，关键项包括 `NODE_ENV`、`PORT`（默认 3001）、`DATABASE_URL`、`JWT_SECRET`、上传目录与 OSS 配置等。健康探针有两个：`/health` 返回服务存活，`/ready` 会实际查询数据库确认就绪。

Sources: [backend/src/config/env.ts](backend/src/config/env.ts#L6-L26)，[backend/src/routes/health.ts](backend/src/routes/health.ts#L5-L12)

本地开发时，各端有固定的默认端口：PC 管理端固定 `5175`、用户 H5 固定 `5174`、移动管理端 H5 固定 `5173`、后端固定 `127.0.0.1:3001`。数据库与后端可通过 Docker Compose 一键拉起（`npm run docker:up`）。

Sources: [admin-console/vite.config.ts](admin-console/vite.config.ts#L12-L15)，[scripts/serve-h5.mjs](scripts/serve-h5.mjs#L8-L11)，[docs/development-environment.md](docs/development-environment.md#L19-L21)

需要注意：小程序端与移动管理端不通过根启动器生成产物，它们由 HBuilderX 根据当前源码直接重新生成 H5、微信、支付宝端产物；本地自动刷新范围只包括 PC 管理端、后端和本地数据库。

Sources: [docs/development-environment.md](docs/development-environment.md#L3-L7)，[AGENTS.md](AGENTS.md#L61-L62)

## 质量基线与发布

仓库的默认验证命令为 `npm run lint`、`npm run typecheck`、`npm test` 三连；根级 `test` 会依次执行后端、PC 管理端、移动管理端、小程序端的测试。任何节点声称完成前都应通过这三项。

Sources: [README.md](README.md#L26-L33)，[package.json](package.json#L25-L29)

持续集成由两条 GitHub Actions 工作流承载：`quality-gate.yml` 在 PR 与 main 分支推送时运行静态检查、依赖审计、全端测试与 H5 构建，并归档验证证据；`deploy-production.yml` 在 main 推送时构建发布包并部署到生产服务器。发布产物包含 PC 前端、后端压缩包与两端 H5。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L15-L137)，[.github/workflows/deploy-production.yml](.github/workflows/deploy-production.yml#L24-L174)

工程遵循一条文档纪律：每次文档更新必须为对应模块补充或更新 `docs/modules/<module>/CHANGELOG.md` 版本记录，写明版本、日期、变更的文档、代码/schema/API 变更、验证证据与兼容边界。

Sources: [AGENTS.md](AGENTS.md#L33)，[docs/modules/version-management/CHANGELOG.md](docs/modules/version-management/CHANGELOG.md#L1-L11)

## 阅读路径

本页只是入口。建议按"快速上手 → 深入解析 → 核心业务域 → 前端实现 → 工程实践"的顺序推进：从环境搭建与验证基线切入，再理解整体架构与跨端契约，然后按你关心的业务域跳转，最后落到测试、Docker 与发布等工程实践章节。

```mermaid
graph LR
    A["项目总览<br/>（本页）"] --> B["快速开始"]
    B --> C["本地开发环境与四端启动"]
    C --> D["验证基线与质量门禁"]
    D --> E["四端职责与接口边界"]
    E --> F["整体架构与跨端契约设计"]
    F --> G["核心业务域<br/>（按需进入）"]
    F --> H["前端实现"]
    F --> I["工程实践"]
```

- 想先把项目跑起来： [快速开始](2-kuai-su-kai-shi) → [本地开发环境与四端启动](3-ben-di-kai-fa-huan-jing-yu-si-duan-qi-dong) → [验证基线与质量门禁](4-yan-zheng-ji-xian-yu-zhi-liang-men-jin)。
- 想先弄清职责与契约： [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie) → [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)。
- 想理解系统如何运转： [后端服务基础设施与运行时](7-hou-duan-fu-wu-ji-chu-she-shi-yu-yun-xing-shi) → [数据模型与 Prisma 迁移](8-shu-ju-mo-xing-yu-prisma-qian-yi) → [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) → [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)。
- 想深入某块业务（支付、分润、车辆、接待、商城、托管、媒体、合同、会员）：见目录中"核心业务域"分组下的对应章节。
- 想了解某个端的前端实现： [PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou)、[小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou)、[移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue)。