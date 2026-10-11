**移动管理端**（`mobile-admin`）是叨叨房车四端体系中专为**现场作业人员**设计的 uni-app 移动工程。它解决的核心问题是：当订单进入线下执行阶段（取车交付、还车回收、整备清洁、托管核验、合作车辆交接等），PC 管理端无法在现场完成证据采集与节点推进，因此需要一套以**任务（Task）为最小执行单元**、以**任务状态机**驱动流转、以**结构化完成结果**沉淀现场事实的轻量移动应用。

本页聚焦 `mobile-admin` 工程的架构、任务模型、现场工具箱与统一验收机制，属于"前端实现"章节的第三个专题。阅读前建议先理解 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)（本端复用同一套 Ops Token）与 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian)（本端主要通过 `/ops/v1/*` 命名空间通信）。若需了解后端履约服务如何生成任务，可参阅 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)。

## 四端定位与移动管理端边界

移动管理端在四端中扮演"**现场手脚**"的角色，与 PC 管理端（管理决策）、小程序端（C 端用户）、后端服务（业务中枢）形成互补。其技术栈基于 uni-app 3.0 + Vue 3.4，可编译为微信小程序（默认 `UNI_PLATFORM=mp-weixin`）或 H5，UI 组件库采用 `uview-plus`。工程通过 `pages.json` 声明了 9 个页面与 4 个 tabBar 标签，其中 tabBar 固定为"工作台 / 租赁执行 / 托管 / 我的"四个入口，非 tabBar 页面（看车接待、销售交付、静态托管现场、合作车辆现场服务、整备与维修工单）通过 `navigateTo` 进入。

| 页面路径 | 标题 | 归属域 | 入口方式 |
| --- | --- | --- | --- |
| `pages/workbench/index` | 工作台 | 聚合概览 | tabBar |
| `pages/tasks/index` | 租赁执行 | 租赁履约 | tabBar |
| `pages/hosting/index` | 托管任务 | 自有车托管 | tabBar |
| `pages/mine/index` | 我的 | 账户 | tabBar |
| `pages/mall/appointments` | 看车接待 | 商城/接待 | navigateTo |
| `pages/mall/deliveries` | 销售交付 | 商城/交付 | navigateTo |
| `pages/hosting/static-parking` | 静态托管现场 | 静态停放 | navigateTo |
| `pages/cooperation/index` | 合作车辆现场服务 | 合作履约 | navigateTo |
| `pages/service-work-orders/index` | 整备与维修工单 | 服务工单 | navigateTo |

Sources: [pages.json](mobile-admin/pages.json#L1-L89), [package.json](mobile-admin/package.json#L1-L34), [.env.example](mobile-admin/.env.example#L1-L12)

## 分层架构与纯函数逻辑抽离

移动管理端的工程结构刻意将**纯业务逻辑**与**端能力调用**分离。每个页面的 `.vue` 只保留视图渲染与 `uni.*` API 的胶水代码，而查询参数构造、状态归一化、卡片展示映射、页面流程编排等可测试逻辑全部下沉到 `utils/*.mjs` 模块。这一设计使得 `tests/unit/` 下的 20 个测试文件可以在 Node 环境下直接运行，无需启动小程序容器。命名规律上，`*-logic.mjs` 承载纯数据变换，`*-page-logic.mjs` 承载"页面流程"（接收 `state` 引用与依赖注入的 `fetch/reLaunch/showToast` 回调），`*-core.mjs` 处理跨页共享的底层能力。

```mermaid
flowchart TD
  subgraph View["视图层 (pages/*.vue)"]
    P1[workbench] --- P2[tasks] --- P3[hosting]
    P4[mall] --- P5[cooperation] --- P6[service-work-orders]
  end
  subgraph Flow["页面流程层 (*-page-logic.mjs)"]
    F1[createTaskPageFlow]
    F2[createWorkbenchPageFlow]
    F3[createHostingPageFlow]
  end
  subgraph Logic["纯逻辑层 (*-logic.mjs)"]
    L1[api-logic]
    L2[task-action-logic]
    L3[hosting-logic]
    L4[onsite-tooling]
  end
  subgraph Core["核心能力层 (*-core.mjs / request)"]
    C1[request-core]
    C2[session-core]
  end
  View --> Flow --> Logic --> Core
  Core -->|uni.request| BE[(后端 /ops/v1)]
```

Sources: [task-page-logic.mjs](mobile-admin/utils/task-page-logic.mjs#L206-L265), [workbench-page-logic.mjs](mobile-admin/utils/workbench-page-logic.mjs#L129-L200), [hosting-page-logic.mjs](mobile-admin/utils/hosting-page-logic.mjs#L1-L24)

请求基础设施由 `request-core.mjs` 的 `createRequest` 工厂统一封装：它从会话中解析 Bearer Token、注入 `Authorization` 头、校验响应体 `code === 0` 契约，并把 `payload.data` 直接 resolve 给调用方，任何 HTTP 4xx/5xx 或业务非零码都会构造带 `statusCode`/`code` 的 `Error` 抛出，供上层识别 401 未授权。基于此，`utils/api.js` 提供了面向各业务域的语义化函数（`fetchOpsTasks`、`updateFulfillmentTaskStatus`、`fetchMallAppointments`、`fetchStaticParkingRecords` 等），所有路径与查询参数构造都委托给 `api-logic.mjs` 中的 `build*` 纯函数，确保路径拼接与编码规则集中可测。

Sources: [request-core.mjs](mobile-admin/utils/request-core.mjs#L3-L54), [api.js](mobile-admin/utils/api.js#L1-L106), [api-logic.mjs](mobile-admin/utils/api-logic.mjs#L577-L622)

## 租赁履约任务：状态机驱动与结构化完成结果

租赁执行页（`pages/tasks/index.vue`）是现场履约的主战场。它以 `domain: 'rental'` 为查询域调用 `GET /ops/v1/tasks`，并按状态分片（全部 / 待接单 / 已接单 / 处理中 / 已完成）过滤。任务推进遵循一条**线性状态机**：`pending → accepted → in_progress → completed`，其中 `STATUS_FLOW` 定义了前进映射，`getNextTaskStatusCode` 决定"记录为下一状态"按钮的可见性，而 `canCompleteTask` 允许在 `pending/accepted/in_progress` 任一阶段直接完成。

```mermaid
stateDiagram-v2
  [*] --> pending: 任务生成
  pending --> accepted: 记录为已接单
  accepted --> in_progress: 记录为处理中
  in_progress --> [*]: 仅可完成
  pending --> completed: 完成任务
  accepted --> completed: 完成任务
  in_progress --> completed: 完成任务
  completed --> [*]
```

Sources: [task-page-logic.mjs](mobile-admin/utils/task-page-logic.mjs#L11-L16), [task-page-logic.mjs](mobile-admin/utils/task-page-logic.mjs#L103-L113), [api-logic.mjs](mobile-admin/utils/api-logic.mjs#L10-L16)

任务类型（`taskType`）进一步决定了"完成"时需要采集哪些现场事实。`task-action-logic.mjs` 用三个集合对任务分类：`FIELD_COMPLETION_TASK_TYPES`（cleaning / repair / maintenance / inspection）与 `MOBILE_INSPECTION_TASK_TYPES`（pickup / return / hosting_verify）合并为 `STRUCTURED_COMPLETION_TASK_TYPES`，只有落在该集合内的任务才要求填写结构化完成结果；而 `REQUIRED_INSPECTION_EVIDENCE_TASK_TYPES`（pickup / return / cleaning）额外强制要求上传现场照片或签字凭证。以下表格汇总了任务类型与完成要求的关系。

| 任务类型 | 中文标签 | 需结构化结果 | 需照片/签字证据 | 结果 resultType |
| --- | --- | --- | --- | --- |
| `pickup` | 取车交付记录 | 是（移动核验） | 是 | `mobile_onsite_inspection` |
| `return` | 还车回收记录 | 是（移动核验） | 是 | `mobile_onsite_inspection` |
| `hosting_verify` | 自有车现场核验 | 是（移动核验） | 否（走独立资产入库） | `mobile_onsite_inspection` |
| `cleaning` | 整备清洁 | 是（现场完成） | 是 | `onsite_task_completion` |
| `repair` / `maintenance` / `inspection` | 维修处理 / 维修保养 / 巡检记录 | 是（现场完成） | 否 | `onsite_task_completion` |
| `incident_followup` | 异常跟进记录 | 否 | 否 | 无 |

Sources: [task-action-logic.mjs](mobile-admin/utils/task-action-logic.mjs#L1-L4), [task-action-logic.mjs](mobile-admin/utils/task-action-logic.mjs#L63-L71), [task-action-logic.mjs](mobile-admin/utils/task-action-logic.mjs#L74-L90), [api-logic.mjs](mobile-admin/utils/api-logic.mjs#L25-L34)

`buildStructuredCompletionResult` 是核心聚合函数，它把页面表单中散乱的输入归一化为后端契约要求的 `completionResult` 结构：顶层包含 `resultType`、`summary`、`note`、`vin`、`assetIds`、`checklist`、`metrics`、`issueReports`；其中签字、定位、扫码、离线草稿、照片水印等零散信息被收纳进 `metrics` 子对象，异常描述则被包装成 `issueReports` 数组，且所有资产编号（照片、签名、异常照片）会去重合并进 `assetIds`。完成提交最终通过 `PUT /ops/v1/tasks/{taskId}/status` 携带 `status`、`note`、`completionResult`（托管核验另带 `assetIntake`）。

Sources: [task-action-logic.mjs](mobile-admin/utils/task-action-logic.mjs#L74-L174), [api-logic.mjs](mobile-admin/utils/api-logic.mjs#L631-L672), [api-logic.mjs](mobile-admin/utils/api-logic.mjs#L578-L583)

## 现场工具箱：拍照、扫码、定位与离线草稿

`ui` 无法测试的端能力被封装在 `onsite-tooling.mjs` 的 `createOnsiteTooling` 工厂中，它通过依赖注入接收 `uniApi`、`apiBaseUrl`、`getAccessToken`，从而在单测中可传入 `uni` 的 mock。工具箱暴露六个能力：`captureEvidencePhoto`（选图后上传并附加水印文案）、`scanVehicleCode`（扫码，来源标记 `vehicle_vin`）、`collectCurrentLocation`（`gcj02` 坐标系，`geocode: true`）、以及 `saveOfflineDraft` / `loadOfflineDraft` / `clearOfflineDraft` 三件套离线草稿管理。

照片上传走 `uni.uploadFile` 到 `/ops/v1/tasks/{taskId}/evidence/upload`，上传成功解析响应中的 `assetId`（兼容 `id` 字段），并把资产编号以逗号追加进草稿的 `assetIds`；同时根据任务号、门店名与当前时间生成水印文案 `叨叨房车现场验车 / 任务 xxx / 门店 xxx / 时间 xxx`。离线草稿以 `mobileAdminOnsiteCompletionDraft:{taskId}` 为 key 存入 `uni.setStorageSync`，并记录 `offlineDraftId` 与 `offlineSavedAt`，实现现场弱网下的断点续填。

| 工具方法 | 依赖 uni API | 产出字段 | 存储键/端点 |
| --- | --- | --- | --- |
| `captureEvidencePhoto` | `chooseImage` + `uploadFile` | `assetIds`、`photoWatermarkText` | `.../evidence/upload` |
| `scanVehicleCode` | `scanCode` | `scanCode`、`scanSource` | 无 |
| `collectCurrentLocation` | `getLocation` | `latitude`、`longitude`、`locationAddress` | 无 |
| `saveOfflineDraft` | `setStorageSync` | `offlineDraftId`、`offlineSavedAt` | `mobileAdminOnsiteCompletionDraft:{id}` |
| `loadOfflineDraft` | `getStorageSync` | 返回草稿对象 | 同上 |
| `clearOfflineDraft` | `removeStorageSync` | 清空 | 同上 |

Sources: [onsite-tooling.mjs](mobile-admin/utils/onsite-tooling.mjs#L113-L266), [onsite-tooling.mjs](mobile-admin/utils/onsite-tooling.mjs#L73-L83), [onsite-tooling.mjs](mobile-admin/utils/onsite-tooling.mjs#L91-L110)

## 托管现场核验：资产入库专用流程

托管页（`pages/hosting/index.vue`）过滤出 `taskType === 'hosting_verify'` 或 `remarks` 以 `hosting-owner-car:` 开头的任务，代表"自有车现场核验"这一垂类。与管理端审核流程的分工是明确的：自有车托管申请由 PC 管理端审核，本端只处理审核通过后生成的现场任务，因此 `HOSTING_SCOPE_ITEMS` 明确界定了范围。核验任务的完成不能走通用 `completionResult`，而需采集一整套**资产入库字段**（`assetIntake`）。

`createHostingAssetIntakeDraft` 从任务上下文带出默认值（车牌、签字人默认取 `contactName`，入库库位默认取 `storeName`），`validateHostingAssetIntakeDraft` 则强制校验九个字段：VIN、车牌、签字人、签字凭证、合同确认、合同归档号、合同归档文件、车辆入库确认、入库库位，其中两个布尔字段必须为 `true`。校验通过后 `buildHostingVerifyCompleteAction` 组装 `assetIntake`（含 `vin`、`licensePlate`、`signatureAssetId`、`contractNo`、`contractFileAssetId`、`contractSignedAt`）并由后端资产化节点写入车辆台账。

| 核验清单项 code | 标签 | 是否必填 |
| --- | --- | --- |
| `exterior` | 外观证据 | true |
| `certificate` | 证件与身份 | true |
| `cabin_equipment` | 车厢与设备 | true |
| `vin` | 正式 VIN | true |
| `signature` | 电子签字 | true |
| `contract_archive` | 合同归档 | true |
| `vehicle_entry` | 车辆入库 | true |

Sources: [hosting-logic.mjs](mobile-admin/utils/hosting-logic.mjs#L3-L66), [hosting-logic.mjs](mobile-admin/utils/hosting-logic.mjs#L192-L204), [hosting-logic.mjs](mobile-admin/utils/hosting-logic.mjs#L283-L387), [hosting-page-logic.mjs](mobile-admin/utils/hosting-page-logic.mjs#L3-L16)

## 统一验收：草稿、冻结与双方电子签署

`VehicleAcceptanceDraft.vue` 是"统一验收"机制的承载组件，在租赁取还车任务与合作交接任务中复用（由环境变量 `VITE_UNIFIED_ACCEPTANCE_ENABLED` 与 `VITE_COOPERATION_MANAGEMENT_ENABLED` 控制开关）。它实现了一条严肃的**版本化验收流水**：加载草稿 → 编辑（里程/油电水、五项检查项、照片、局部损坏、结论）→ 保存草稿（不改订单状态）→ 冻结版本 → 双方签署。组件顶部反复强调"保存不代表完成订单"，体现验收与订单节点解耦的设计意图。

```mermaid
flowchart LR
  A[加载 /ops/tasks/:id/acceptance] --> B{record.status}
  B -->|draft| C[编辑内容 + 拍照上传]
  C --> D[PUT 保存草稿<br/>订单状态不变]
  D --> E[POST freeze 冻结<br/>生成 contentHash]
  E --> F[awaiting_signatures]
  F --> G[工作人员手写签名]
  G --> H[等待客户本人确认]
  H --> I[completed 双签完成]
  I --> J[AcceptancePaperPanel<br/>打印/纸签复核]
  F -.异议.-> K[disputed 建立更正版本]
```

数据契约上，验收草稿包含 `mileage/fuelPercent/batteryPercent/waterPercent` 四个数值字段、`checks`（`exterior`/`tyres`/`interior`/`equipment`/`inventory` 五项，结果为 `unchecked/normal/abnormal/not_applicable`）、`photos`（带 `position` 部位编码）、`damages`（含 `comparison`：待核实/已有损坏/新增或加重，及全景与特写照片引用）、`conclusion`（`pending/normal/exception/refused`）。每次 POST 均携带 `expectedVersion` 做**乐观并发控制**，`readiness` 数组向后端返回未满足的前置条件提示。

Sources: [VehicleAcceptanceDraft.vue](mobile-admin/components/VehicleAcceptanceDraft.vue#L1-L98), [AcceptanceSignaturePad.vue](mobile-admin/components/AcceptanceSignaturePad.vue#L1-L34), [pages/tasks/index.vue](mobile-admin/pages/tasks/index.vue#L79-L80)

签署环节由 `AcceptanceSignaturePad.vue` 独立实现：它在原生 `canvas` 上捕获触摸轨迹，将坐标归一化为 0-1 区间存入 `strokes`，要求勾选"我已核对本版本全部验收资料"后才可提交，并把 `expectedVersion` 与 `contentHash` 一并传给后端的 `/sign` 端点，确保签名严格绑定到被冻结的那一版验收内容（`version` 或 `contentHash` 变化时自动清空签字）。签署状态机区分 `awaiting_signatures`（分为工作人员已签/未签）与 `completed`（双签完成/订单节点闭环）；客户提出异议时进入 `disputed`，页面明确提示需由有权限的 PC 管理人员核实并建立更正版本，移动端本身不办理更正。

Sources: [AcceptanceSignaturePad.vue](mobile-admin/components/AcceptanceSignaturePad.vue#L13-L33), [VehicleAcceptanceDraft.vue](mobile-admin/components/VehicleAcceptanceDraft.vue#L31-L36)

## 横向现场场景：看车、交付、合作与静态停放

除租赁与托管主线外，移动管理端还覆盖四类横向现场场景，它们的实现密度各有不同，但都遵循 `onShow` 触发的加载——刷新——提交三段式。**看车接待**（`appointments.vue`）从 `/ops/v1/mall/appointments` 拉取分配给本人的预约，通过 `/result` 回写看车结论并携带 `expectedVersion`；**销售交付**（`deliveries.vue`）从 `/ops/v1/mall/deliveries` 拉取交付任务，需先 `uploadMallDeliveryEvidence` 上传凭证，再以 `completeMallDelivery` 提交接收人、凭证与说明。

**合作车辆现场服务**（`cooperation/index.vue`）区分 `parking`（静态停放）与 `handover_pair`（取还车交接）两种服务模式，进场/离场或取车/还车操作前均弹出确认框，并强制 `confirmedPhysicalMovement` / `confirmedOnSite` 为真，同时用本地存储的 `requestId` 做**幂等键**防止重复提交；页面文案明确"实际进出场时间由现场确认时记录，不能使用预约时间替代""打印不是必经步骤""本页不办理补录、费用减免或收款"，体现严格的现场操作边界。

**静态托管现场**（`hosting/static-parking.vue`）处理门店验车入场、日常维护/特殊事件记录与事件处理结果，其媒体能力通过 `static-parking-media.mjs` 实现——由于私有媒体需鉴权读取，`requestPrivateMediaPreview` 以 `arraybuffer` 下载后经 `URL.createObjectURL` 生成本地预览，未上传的本地项以 `pending` 标记。**整备与维修工单**（`service-work-orders/index.vue`）则有独立的接单/整改接单/拍照上传/提交完成流程，仅当 `status === 'accepted'` 且 `assigneeId` 等于当前账户时才允许执行，完成前强制要求至少一张证据照片。

| 场景 | 页面 | 主要端点 | 幂等/并发控制 |
| --- | --- | --- | --- |
| 看车接待 | `mall/appointments` | `/ops/v1/mall/appointments/:id/result` | `expectedVersion` |
| 销售交付 | `mall/deliveries` | `/ops/v1/mall/deliveries/:id/complete` | `expectedVersion` |
| 合作服务 | `cooperation/index` | `/cooperation/parking-services/:id/movements` | `requestId` + `expectedVersion` |
| 静态停放 | `hosting/static-parking` | `/ops/v1/hosting/static-parking/*` | 媒体 `pending` 校验 |
| 服务工单 | `service-work-orders` | `/ops/v1/service-work-orders/*` | 状态 + `assigneeId` 校验 |

Sources: [appointments.vue](mobile-admin/pages/mall/appointments.vue#L1-L14), [deliveries.vue](mobile-admin/pages/mall/deliveries.vue#L1-L31), [cooperation/index.vue](mobile-admin/pages/cooperation/index.vue#L1-L51), [static-parking.vue](mobile-admin/pages/hosting/static-parking.vue#L1-L78), [service-work-orders/index.vue](mobile-admin/pages/service-work-orders/index.vue#L1-L200)

## 会话、错误处理与测试策略

移动管理端不在本地维护复杂的权限模型，而是复用统一 Ops 认证：`session-core.mjs` 把会话（`mobileAdminSession`）规范化为 `{ token, profile }`，`getAccessTokenFromStorage` 是全局取 Token 的入口。页面流程层对 401 的处理高度一致——`isUnauthorizedError` 识别 `statusCode === 401 || code === 401`，触发 `clearSession` 并在约 600ms 后 `reLaunch` 回登录页；非 401 错误则以 `showToast` 轻提示并写入 `errorText`。工作台的 `loadWorkbenchPageData` 并行调用 `fetchProfile` 与 `fetchOpsWorkbench`，一次拉取概览计数与最近任务。

测试策略上，`mobile-admin/tests/unit/` 覆盖了三类目标：`*-logic.test.mjs` 验证纯函数（状态映射、参数构造、资产编号清洗）、`*-page-flow.test.mjs` 用注入的假依赖验证页面流程编排（含 401 跳转、忙碌态防重、状态回滚），以及 `onsite-tooling.test.mjs` 验证端能力封装。`npm run test` 会串联脚手架校验、单测、工具链冒烟、结构冒烟与真实 API 冒烟五道关卡，确保移动工程在无 UI 容器时仍能保持逻辑可回归。

Sources: [session-core.mjs](mobile-admin/utils/session-core.mjs#L1-L69), [workbench-page-logic.mjs](mobile-admin/utils/workbench-page-logic.mjs#L104-L128), [task-page-logic.mjs](mobile-admin/utils/task-page-logic.mjs#L241-L282), [package.json](mobile-admin/package.json#L1-L34)

## 小结与延伸阅读

移动管理端以**任务状态机**为骨架、以**结构化完成结果**为血肉、以**统一验收版本化签署**为关键凭证机制，构建了一套可回归、可离线、边界清晰的现场履约工具。它与 [托管与静态停放](16-tuo-guan-yu-jing-tai-ting-fang)、[房车商城与寄售](15-fang-che-shang-cheng-yu-ji-shou)、[电子合同与电子签](18-dian-zi-he-tong-yu-dian-zi-qian)、[媒体资产与 OSS 存储](17-mei-ti-zi-chan-yu-oss-cun-chu) 等后端域紧密协作，也是 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi) 中"逻辑与端能力分离"理念的典型实践。