本页面向已经能启动四端的中级开发者，只解释“四端为什么像、四端为什么不同”：工程形态、共享契约、API 命名空间、职责边界和典型协作流程。具体接口清单、数据表和单一事实源细节留给后续页面，本页不做展开。

Sources: [README.md](README.md#L5-L6), [跨端共享业务定义.md](跨端共享业务定义.md#L77-L88)

## 一、仓库形态与总体架构

“四端同构”不是让四个 UI 复用同一套代码，而是让它们在同一个仓库里保持工程骨架、契约、状态语义和验证入口一致。仓库把 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 放在同一工作区，并由根 `package.json` 聚合 `lint`、`typecheck`、`test` 和构建命令，避免各端各自形成一套事实。

Sources: [README.md](README.md#L5-L6), [package.json](package.json#L25-L30)

读图前提：箭头表示调用或数据依赖方向；三类前端通过不同 API 命名空间访问同一个后端，后端通过 Prisma 访问数据库，并额外启动异步 Worker 处理合同、订单超时、通知和媒体清理。

```mermaid
flowchart LR
    MP["小程序端<br/>uni-app · Vue 3"] -->|"/api/v1/*"| BE["Fastify 后端<br/>backend"]
    PC["PC 管理端<br/>Vue 3 + Vite"] -->|"/api/admin/v1/*"| BE
    MA["移动管理端<br/>uni-app · Vue 3"] -->|"/api/ops/v1/*"| BE
    BE --> DB[("PostgreSQL / Prisma")]
    BE --> W["异步 Worker<br/>合同 · 通知 · 订单超时 · 媒体"]
    BE --> OSS["OSS / 媒体存储"]
    DEF["共享契约<br/>enums · vehicle-types · 跨端共享业务定义"] -.同步/校验.-> MP
    DEF -.同步/校验.-> PC
    DEF -.同步/校验.-> MA
    DEF -.同步/校验.-> BE
```

Sources: [backend/src/app.ts](backend/src/app.ts#L273-L277), [backend/src/index.ts](backend/src/index.ts#L10-L20), [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L6-L27)

四端定位可以用一句话概括：**小程序端负责用户发起与用户可见结果，PC 管理端负责审核、配置、结算和风控，移动管理端负责现场执行与证据，后端负责状态机、幂等、权限和数据库约束**。

| 端 | 工程目录 | 技术栈 | 主要用户 | 核心职责 | 主要 API |
| --- | --- | --- | --- | --- | --- |
| 小程序端 | `miniprogram` | uni-app + Vue 3 | 租车用户、车主、众筹用户、社区用户 | 业务发起、流程查看、结果回显 | `/api/v1/*` |
| PC 管理端 | `admin-console` | Vue 3 + Vite + Element Plus + Pinia | 平台运营、门店、财务、审核、调度 | 配置、审核、结算、风控、内容运营 | `/api/admin/v1/*` |
| 移动管理端 | `mobile-admin` | uni-app + Vue 3 | 现场执行员、取还车人员、核验人员 | 现场执行、证据上传、任务推进 | `/api/ops/v1/*` |
| 后端 | `backend` | Fastify + Prisma + PostgreSQL | 全部端共用 | 统一 API、状态机、权限、数据库约束 | 定义方 |

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L98-L102), [miniprogram/package.json](miniprogram/package.json#L2-L15), [admin-console/package.json](admin-console/package.json#L6-L24), [mobile-admin/pages.json](mobile-admin/pages.json#L2-L50)

## 二、同构层：哪些约定必须一致

同构首先体现在验证入口。根命令用 `--prefix` 串联四个独立工程，仓库级 `npm run typecheck` 同时检查后端、PC 管理端和移动管理端，`npm test` 继续串联后端、管理端、小程序和隔离 HTTP 测试。这样单个端私改类型或状态，不会只在本地通过。

Sources: [package.json](package.json#L25-L30)

同构其次体现在请求契约。所有接口共享响应信封 `{ code, message, data }`，成功以 `code === 0` 判定；三端请求层都读取同一个 `/api` 基址，并统一注入 `Authorization: Bearer <token>`。差异只在于存储位置、401 处理和返回数据是否转换驼峰，不改变接口语义。

Sources: [backend/src/plugins/response.ts](backend/src/plugins/response.ts#L34-L46), [miniprogram/utils/request.ts](miniprogram/utils/request.ts#L83-L130), [admin-console/src/api/http.ts](admin-console/src/api/http.ts#L3-L95), [mobile-admin/utils/request-core.mjs](mobile-admin/utils/request-core.mjs#L8-L53)

共享状态码也有强制事实源。`miniprogram/types/enums.ts` 文件头明确写明它是跨端共享枚举的当前代码源，移动管理端和 PC 管理端必须保持一致；订单、车辆、托管、众筹、支付等状态都不能在某一端另造一套枚举。

Sources: [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L9), [跨端共享业务定义.md](跨端共享业务定义.md#L108-L111)

稳定字典进一步采用“单一源 + 自动生成 + 校验”的强同步路径。房车类型字典以 `miniprogram/types/vehicle-types.ts` 为源，`npm run sync:vehicle-types` 生成后端、PC 管理端和移动管理端副本，`npm run check:vehicle-types` 接入根级 lint。

Sources: [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L6-L27), [跨端共享业务定义.md](跨端共享业务定义.md#L49-L54)

| 同构维度 | 事实来源 | 同步或校验方式 |
| --- | --- | --- |
| 共享状态码与枚举 | `miniprogram/types/enums.ts` | 三端引用，修改时同步文档与接口契约 |
| 稳定字典 | `miniprogram/types/vehicle-types.ts` | `sync:vehicle-types` 生成，`check:vehicle-types` 校验 |
| 请求与响应契约 | 后端响应插件 + 三端请求层 | `code === 0`、Bearer token、统一 `/api` 基址 |
| 仓库验证 | 根 `package.json` | `lint`、`typecheck`、`test` 聚合四端 |

Sources: [package.json](package.json#L6-L41), [miniprogram/types/enums.ts](miniprogram/types/enums.ts#L1-L9), [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L18-L27)

## 三、分工层：谁推进状态，谁只读结果

职责边界写在共享定义里：移动管理端服务于小程序端履约，不重复发明业务实体、状态码和字段命名；小程序端负责发起和用户可见结果，PC 管理端负责审核、配置、结算与风控。这决定了移动端不能因为“现场需要”就平行创建一套订单或车辆状态。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L98-L102), [docs/四端用户培训FAQ.md](docs/四端用户培训FAQ.md#L19-L36)

典型租赁流程最能说明分工：用户在小程序创建订单并支付，PC 做库存决策和订单确认，移动端完成现场取车和还车，后端在每个节点推进共享订单状态。前端只提交现场事实和操作意图，最终状态由后端校验后写入。

```mermaid
sequenceDiagram
    participant MP as 小程序端
    participant BE as 后端
    participant PC as PC 管理端
    participant MA as 移动管理端
    MP->>BE: 创建订单、支付
    PC->>BE: 库存决策、订单确认
    BE-->>MP: 订单变为已确认/待取车
    MA->>BE: 现场取车完成
    BE-->>MP: 订单进入使用中
    MA->>BE: 还车验收与证据
    BE-->>MP: 订单完成、费用闭环
    MP->>BE: 异常申报
    PC->>BE: 派发售后/现场任务
    MA->>BE: 执行并回传证据
    PC->>BE: 验收与结算
```

Sources: [docs/contract-sync.md](docs/contract-sync.md#L99-L105), [docs/contract-sync.md](docs/contract-sync.md#L152-L159)

订单语义也由后端统一保护。例如 `inventoryDecisionStatus` 独立表示后台库存决策，不能用支付状态替代；`paymentDeadline` 只表示支付截止时间；PC 负责库存决策和改价，小程序展示最新金额，移动管理端只消费可履约订单。状态字段一旦跨端共享，任何端都不能自定义“处理中”“挂起”之类的新含义。

Sources: [docs/contract-sync.md](docs/contract-sync.md#L99-L105), [跨端共享业务定义.md](跨端共享业务定义.md#L119-L125)

## 四、API 命名空间是分工的硬边界

后端把路由按端职责挂到三个命名空间：`/api/v1/*` 给小程序和用户侧，`/api/admin/v1/*` 给 PC 管理端，`/api/ops/v1/*` 给移动管理端。第三方回调和上传路径在根实例直接注册或走白名单静态策略，不混入端侧命名空间。

Sources: [backend/src/app.ts](backend/src/app.ts#L213-L262), [backend/src/app.ts](backend/src/app.ts#L264-L277), [backend/src/app.ts](backend/src/app.ts#L162-L165)

| 命名空间 | 挂载插件 | 主要消费端 | 分工含义 |
| --- | --- | --- | --- |
| `/api/v1` | `registerV1RoutesPlugin` | 小程序端、公开用户接口 | 用户发起、查询、支付、上传 |
| `/api/admin/v1` | `registerAdminRoutesPlugin` | PC 管理端 | 审核、配置、财务、调度、内容、系统 |
| `/api/ops/v1` | `registerOpsRoutesPlugin` | 移动管理端 | 现场履约、服务工单、静态停放、交付 |

Sources: [backend/src/app.ts](backend/src/app.ts#L273-L277)

移动管理端横跨两个命名空间是刻意设计：现场执行走 `/api/ops/v1/*`，但登录、个人资料、城市门店和订单只读仍复用用户侧 `/api/v1/*`，避免现场端重新发明一套登录和订单模型。

Sources: [mobile-admin/utils/request-core.mjs](mobile-admin/utils/request-core.mjs#L8-L53), [mobile-admin/pages.json](mobile-admin/pages.json#L2-L50)

## 五、统一服务与托管核验中的四端配合

服务履约是另一个能验证“同构与分工”的例子：服务目录由 PC 配置，合作能力只能引用目录项；小程序负责预约与进度展示，PC 负责派单、验收和结算，移动管理端负责执行和证据，后端负责状态机、来源幂等和数据库约束。统一工单 `ServiceWorkOrder` 是执行链路锚点，合作服务收费、执行应付、售后费用和分润仍分别记账。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L95-L98), [docs/contract-sync.md](docs/contract-sync.md#L152-L159)

自有车托管核验也遵循同一模式：小程序提交申请，PC 审核资料，后端生成 `hosting_verify` 现场核验任务，移动管理端回传核验结果，后端再把申请推进到 `verified`。移动端只负责现场节点，不自行决定申请是否通过。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L139-L143)

## 六、改代码前先判断改动落在哪一端

| 需求特征 | 主要改动端 | 判断依据 |
| --- | --- | --- |
| 用户新增入口、页面、支付展示、个人结果 | 小程序端 | 用户发起与用户可见结果 |
| 审核、配置、结算、派单、内容、权限管理 | PC 管理端 | 后台治理与运营 |
| 现场任务、证据、验收签署、任务推进 | 移动管理端 | 现场执行与证据 |
| 状态机、幂等、权限、数据库、Worker、外部回调 | 后端 | 唯一契约中心 |
| 共享枚举、共享字段、共享字典 | 单一事实源 + 三端 | 一处定义，多处同步 |

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L98-L102), [scripts/sync-vehicle-types.mjs](scripts/sync-vehicle-types.mjs#L18-L27)

判断时要先问：这个改动是否改变共享对象？如果是，不能只改消费端，必须同步后端校验、接口契约和共享枚举；如果只是某端页面交互，才把改动限制在该端模块内。

Sources: [跨端共享业务定义.md](跨端共享业务定义.md#L102-L102), [README.md](README.md#L5-L6)

## 七、下一步阅读

继续理解后端路由边界可阅读 [后端接口架构与路由边界](8-hou-duan-jie-kou-jia-gou-yu-lu-you-bian-jie)；需要把共享对象落到表和字段，进入 [数据库模型与共享业务对象](9-shu-ju-ku-mo-xing-yu-gong-xiang-ye-wu-dui-xiang)；想深入枚举、字典和契约变更规则，阅读 [跨端契约与单一事实源](10-kua-duan-qi-yue-yu-dan-shi-shi-yuan)。如果尚未启动过四端，先回到 [快速启动](2-kuai-su-qi-dong)。