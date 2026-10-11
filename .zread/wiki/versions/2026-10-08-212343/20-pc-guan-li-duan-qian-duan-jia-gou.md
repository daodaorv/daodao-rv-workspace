PC 管理端（`admin-console`）是叨叨房车四端体系中承担**高密度运营后台**职责的 Vue 3 单页应用。它不面向终端消费者，而是面向平台运营人员、门店主管、财务与系统管理员，集中处理跨业务线的审核、履约、配置与资金流转。本页聚焦其**前端工程结构**：技术选型、目录组织、路由与权限模型、HTTP 会话层、模块化页面模式，以及配套的质量门禁。理解这些结构性约束，是后续阅读各业务域实现与跨端契约设计的前置条件。

本页属于"前端实现"分组，与 [小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou)、[移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue) 构成三端对照。若尚未了解后端契约与四端职责划分，建议先阅读 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie) 与 [整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)。

## 技术选型与构建产物

管理端采用 **Vue 3.5 + TypeScript 5.8 + Vite 6** 的现代组合，UI 层以 **Element Plus 2.9** 为组件基座，状态由 **Pinia 3** 管理，路由由 **vue-router 4** 承载。HTTP 层刻意不引入 Axios 封装 SDK（尽管 `axios` 保留在依赖中以备扩展），而是基于原生 `fetch` 自建轻量请求器，从而精确掌控鉴权注入与 401 刷新逻辑。构建脚本将类型检查前置：`build` 先执行 `vue-tsc --noEmit` 再跑 `vite build`，使类型错误成为发布阻断项。

Sources: [package.json](admin-console/package.json#L1-L37)

Vite 配置中定义了两个关键约定。其一是 `@` 别名映射到 `./src`，这是全项目导入路径的统一基准。其二是 `manualChunks` 分块策略——将 `element-plus`、Vue 运行时（vue/vue-router/pinia）与 HTTP 工具（axios/dayjs）分别打包为独立 chunk，避免 UI 库体积拖累首屏，同时提升长缓存命中率。开发服务器固定监听 `5175` 端口并绑定 `0.0.0.0`，与四端并行启动脚本协同。

Sources: [vite.config.ts](admin-console/vite.config.ts#L1-L30)

## 目录组织：分层与模块双维度

管理端源码目录（`src/`）同时沿两条正交的维度切分：**按技术职责分层**（`api`、`stores`、`router`、`layouts`、`shared`、`styles`）与**按业务域分模块**（`modules/*`）。这种双维结构让横切关注点（认证、请求、样式令牌）集中管控，而业务页面及其页面逻辑则内聚在各自模块内。

```
admin-console/src/
├── api/            # 后端契约的薄封装（按域分文件）+ types/ 类型契约
├── config/         # 应用级常量（版本号等）
├── layouts/        # AppShell 主壳、AppLayout、导航定义
├── modules/        # 业务模块（页面 + 页面逻辑 + 私有组件）
├── router/         # 路由表、导航守卫、权限判定函数
├── shared/         # 跨模块复用的组件与工具
├── stores/         # Pinia 全局状态（认证、会话）
├── styles/         # 全局 CSS 设计令牌
└── views/          # 顶层视图占位
```

其中 `modules/` 是最重要的组织单元。每个业务模块遵循**页面逻辑分离**约定：纯函数式的 `*-page-logic.ts` 承载数据归一化、查询构造、状态计算等可测逻辑，而 `.vue` 页面组件只负责渲染与交互编排。例如订单模块将列表归一化、请求追踪、风险队列计算全部下沉到 `order-list-page-logic.ts`，页面组件仅消费其导出函数。这一模式使核心逻辑可在 jsdom 环境中被单元测试直接覆盖，无需挂载组件。

Sources: [admin-console/src](admin-console/src#L1-L40)

Sources: [order-list-page-logic.ts](admin-console/src/modules/orders/order-list-page-logic.ts#L1-L90)

## 应用启动与错误边界

应用入口 `main.ts` 装配 Pinia、Router 与 Element Plus 三个插件，随后在挂载前**同步恢复认证状态**（`authStore.hydrate()`），确保首帧渲染时权限集已就绪。挂载后注册 `daodao-admin-auth-expired` 全局事件监听：一旦 HTTP 层判定会话彻底失效，即把当前受保护路由重定向到登录页并携带 `redirect` 回跳参数，避免用户操作后丢失上下文。同时，应用就绪后异步执行 `restoreSession()`——向服务端校验本地 token 有效性并刷新用户档案，失败则回退登录。

Sources: [main.ts](admin-console/src/main.ts#L1-L55)

顶层 `App.vue` 仅渲染 `<RouterView />`，将布局职责完全交给路由层——登录页与主壳是两条独立的组件树，登录页不套用 AppShell，这一设计由路由表中的父子结构决定。

Sources: [App.vue](admin-console/src/App.vue#L1-L14)

## 路由与元信息契约

路由表采用**单父壳 + 扁平子路由**结构：根路径 `/` 挂载 `AppShell.vue`，所有受保护页面作为其 `children`，而 `/login` 作为独立顶层路由（`meta.public: true`）。每个受保护子路由的 `meta` 携带四个**契约字段**，它们同时驱动导航守卫与菜单可见性：

| 元字段 | 语义 | 示例 |
| --- | --- | --- |
| `requiresAuth` | 是否需要登录态 | `true` |
| `moduleCode` | 归属业务模块标识 | `orders`、`finance` |
| `actionCode` | 进入所需的主动作权限码 | `orders.view` |
| `anyActionCodes` | 满足其一即可的权限码集合（多入口页） | `['finance.view', 'mall.listings.view', ...]` |
| `dataScopeType` | 数据可见范围语义（前端标注） | `platform`、`store_or_above`、`self` |

其中 `anyActionCodes` 是多角色共用一个页面的关键机制——例如商城管理页（`/mall`）允许财务、车源、线索、预约、寄售等多种权限中任一持有者进入，`permission.ts` 中的 `canAccessRoute` 会优先判定该数组。大量历史路径（如 `finance/cooperation`、`finance/commission`）以 `redirect` 形式收敛到统一的 `/finance/settlements` 并携带 `tab` 查询参数，实现了后端能力演进过程中的 URL 兼容。

Sources: [routes.ts](admin-console/src/router/routes.ts#L1-L150)

Sources: [permission.ts](admin-console/src/router/permission.ts#L1-L29)

## 三层导航守卫模型

路由守卫在 `router/index.ts` 中通过单个 `beforeEach` 实现，形成**认证校验 → 权限校验 → 反向重定向**三层逻辑。第一层拦截未登录访问受保护路由，跳转登录页并保留 `redirect`。第二层调用 `canAccessRoute` 比对权限集：若当前账号无权访问目标页，则调用 `getFirstAccessibleRouteLocation` 在全部子路由中查找**第一个有权访问的页面**作为落地页，避免管理员进入空白死路。第三层处理反向场景——已登录用户访问 `/login` 时自动跳转工作台。

Sources: [index.ts](admin-console/src/router/index.ts#L1-L31)

该守卫依赖 `useAuthStore` 暴露的 `permissionSet`（一个由档案 `permissions` 数组构造的 `Set`），使权限判定具备 O(1) 复杂度。判定所需数据流为：登录 → 拉取档案 → 归一化权限数组 → 构造权限集 → 驱动路由与菜单。

```mermaid
flowchart TD
    A[访问受保护路由] --> B{requiresAuth?}
    B -->|否| Z[放行]
    B -->|是| C{已登录?}
    C -->|否| D[跳转 /login?redirect=...]
    C -->|是| E{canAccessRoute 命中权限?}
    E -->|anyActionCodes 任一命中| Z
    E -->|actionCode 命中| Z
    E -->|否| F[查找首个可访问子路由]
    F --> G[重定向到落地页]
```

## 左侧导航与权限驱动菜单

导航菜单的定义与路由表**平行维护**在 `app-shell-navigation.ts` 中，这看似冗余，实则是刻意的职责分离——路由表决定"能否进入"，菜单定义决定"如何呈现"。菜单以**分组（group）→ 条目（item）** 两级组织，共约 16 个业务分组，覆盖工作台、租赁运营、房车商城、托管中心、财务资金、系统管理等完整业务域。每个菜单条目同样携带 `actionCode` 或 `anyActionCodes`，`buildAuthorizedMenuGroups(permissionSet)` 按权限过滤后返回可见菜单树。

Sources: [app-shell-navigation.ts](admin-console/src/layouts/app-shell-navigation.ts#L1-L112)

值得注意的还有**环境开关驱动的功能裁剪**：`cooperationEnabled` 与 `commissionEnabled` 读取 `VITE_*` 环境变量，若显式设为 `'false'`，对应菜单条目会在构建期从数组中被剔除，实现了无需改代码的合作/分润模块灰度下线。空分组会被 `.filter(group => group.items.length > 0)` 自动移除，保证导航不会出现无内容的分组标题。

Sources: [app-shell-navigation.ts](admin-console/src/layouts/app-shell-navigation.ts#L20-L27)

`AppShell.vue` 则负责将这些定义渲染为可折叠的侧边栏。它维护 `expandedGroupKeys` 集合管理展开状态，并通过 `activeMenuPath` 计算当前高亮项——该计算包含前缀匹配与按长度降序排序，确保 `/orders/aftersale`、`/order-detail` 等子路径能正确回指到其父菜单。`onErrorCaptured` 钩子在页面组件抛错时捕获并渲染错误面板，配合路由变化清除错误，构成**局部错误边界**。`navigationSectionMap` 将 16 个分组归并为五大区段标签（工作台、交易运营、资源中心、财务与合作、客户与内容），形成视觉分区。

Sources: [AppShell.vue](admin-console/src/layouts/AppShell.vue#L1-L200)

Sources: [AppShell.vue](admin-console/src/layouts/AppShell.vue#L200-L230)

## HTTP 会话层：Token 注入与并发刷新

`api/http.ts` 是整个前端与后端契约的唯一出口，导出的 `request<T>`、`requestText`、`requestBlob` 三个函数分别对应 JSON、文本与二进制响应场景。请求器从 `localStorage` 的 `daodao-admin-auth` 键读取 token 并注入 `Authorization: Bearer` 头。其核心复杂度在于 **401 自动刷新**：当响应为 401 时，若本地存有 `refreshToken`，则调用 `/v1/auth/refresh-token` 换取新令牌对并重发请求；刷新失败则触发 `notifyAuthExpired` 清除会话并派发全局事件。

Sources: [http.ts](admin-console/src/api/http.ts#L1-L107)

一个关键工程细节是 **`refreshInFlight` 单飞锁**：多个并发请求同时收到 401 时，只有首个请求真正发起刷新，其余请求复用同一个 `Promise`，从而避免刷新风暴导致老令牌被提前作废。此外，刷新成功后新令牌对被写回 `localStorage`（保留原有 `profile`），保证后续请求无需重启即可使用新凭证。

Sources: [http.ts](admin-console/src/api/http.ts#L22-L52)

## 认证状态与档案归一化

`stores/auth.ts` 中的 `useAuthStore` 是认证的唯一真源。它暴露 `token`、`refreshToken`、`profile` 三个状态，以及 `isAuthenticated`、`displayName`、`permissionSet` 三个派生计算属性。核心方法构成完整生命周期：`hydrate`（从本地存储恢复）、`login`（登录取令牌后立即拉档）、`refreshProfile`（刷新档案）、`restoreSession`（应用启动时的服务端校验）、`logout`（清空内存与存储）。

Sources: [stores/auth.ts](admin-console/src/stores/auth.ts#L1-L150)

`refreshProfile` 中有一段重要注释揭示了一个**竞态陷阱**：共享 HTTP 层可能在拉取档案时顺带轮换了刷新令牌。因此该方法在写入新档案前会重新读取一次本地会话，同步被轮换的 token 对，防止 store 用 已作废的旧令牌覆盖新令牌。这一细节体现了"HTTP 层与 store 层各自持有存储读写权"时需要显式协调的架构约束。

Sources: [stores/auth.ts](admin-console/src/stores/auth.ts#L78-L95)

档案数据在 `api/auth.ts` 的 `normalizeProfile` 中被严格归一化：`assertProfilePayload` 先做类型断言，再对 `permissions` 数组去重、去空、去非字符串，最终产出确定形状的 `UserProfile`。这保证了即便后端返回脏数据，`permissionSet` 也不会被污染。登录接口 `POST /v1/auth/login` 与档案接口 `GET /v1/users/profile` 均走统一响应包 `{ code, message, data }`。

Sources: [api/auth.ts](admin-console/src/api/auth.ts#L1-L70)

Sources: [types/shared.ts](admin-console/src/api/types/shared.ts#L1-L8)

## API 层：契约封装与参数守卫

`api/` 目录按业务域拆分为约 40 个文件，每个文件是对某一域后端接口的薄封装——不过度抽象，仅负责路径拼接、参数校验与类型标注。类型契约集中在 `api/types/*.ts`，与应用后端契约体系一一对应。

Sources: [api](admin-console/src/api#L1-L40)

参数处理沉淀在 `api/params.ts` 中，提供一组**防御式守卫函数**：`normalizeRequiredStringParam` 对空值抛 `TypeError`，`normalizeOptionalStringParam` 返回 `undefined` 而非空串，`encodeRequiredPathParam` 对路径参数做 `encodeURIComponent`，`normalizeReviewActionParam` 则把审核动作约束为 `'approve' | 'reject'` 枚举。以订单接口为例，`buildOrderQuery` 会校验 `archiveStatus` 必须属于 `active/archived/all`，非法值直接抛出异常，从而把接口契约校验前移到调用点。

Sources: [params.ts](admin-console/src/api/params.ts#L1-L77)

Sources: [api/order.ts](admin-console/src/api/order.ts#L1-L80)

## 设计令牌与 UI 规范

全局样式 `styles/main.css` 以 CSS 自定义属性建立**设计令牌系统**，前缀统一为 `--dd-*`，涵盖背景、表面、文字层级、边框、强调色、语义色（成功/警告/危险）与圆角、阴影。这套令牌在 `main.ts` 中被引入，是 Element Plus 之外的管理端自有视觉语言底座。

Sources: [main.css](admin-console/src/styles/main.css#L1-L30)

管理端 UI 规范被**固化为测试**（`ui-standards.spec.ts`），这在工程上形成强约束：测试直接读取源码文本，断言圆角令牌必须为 `8px`、禁止出现 `24px`/`999px` 等圆角、必须包含容器查询 `@container admin-content (max-width: 1080px)` 与自适应网格 `repeat(auto-fit, minmax(min(180px, 100%), 1fr))`。这意味着任何试图引入超规格圆角或硬编码布局宽度的改动都会在 CI 中被拦截，确保高密度运营后台的视觉一致性不被逐步侵蚀。

Sources: [ui-standards.spec.ts](admin-console/tests/ui-standards.spec.ts#L1-L40)

## 页面逻辑分离模式：以订单处理台为例

管理端最具代表性的模式是 **"可测逻辑 + 视图组件"** 的严格分离。以订单列表为例，`order-list-page-logic.ts` 超过 1000 行，但其中不含任何 Vue 依赖，全部是纯函数：`buildOrderListRequestQuery` 构造查询参数、`createOrderListLoadTracker` 生成请求序号追踪器（用于丢弃过期响应）、`normalizeOrderListPayload` 对后端返回做防御式归一化、`buildOrderOperationsOverview` 与 `buildOrderRiskQueue` 从原始订单派生运营概览与风险队列。

Sources: [order-list-page-logic.ts](admin-console/src/modules/orders/order-list-page-logic.ts#L1-L120)

对应的 `OrderListPage.vue` 则专注于视图：渲染状态标签页、运营概览卡片、风险面板与表格，并调用上述逻辑函数获得数据。测试文件 `order-list-page-flow.spec.ts` 正是这一模式的收益体现——它既可以直接导入逻辑函数做单元断言，又能读取 `.vue` 源码做结构性守卫，形成"逻辑可测 + 视图可验"的双重保障。

Sources: [order-list-page-flow.spec.ts](admin-console/tests/order-list-page-flow.spec.ts#L1-L50)

## 模块全景与跨模块复用

`modules/` 下约 27 个业务模块，覆盖售后、营地、社区、内容、合作、优惠券、众筹、客服、工作台、企业、财务、履约、托管、媒体、会员、通知、订单、分享邀请、特惠、门店、系统、旅游、用户、增值费用、车辆、钱包等完整业务面。多数模块采用 `pages/` 子目录收纳主页面，并配有同级 `*-page-logic.ts`；复杂模块（如 `orders`、`vehicles`）额外带有 `components/` 私有组件目录。

Sources: [modules](admin-console/src/modules#L1-L40)

真正跨模块复用的能力被提升到 `shared/`：`FullPagePanel.vue` 提供全屏对话框容器（用于表格行详情扩展），`RichContentEditor.vue` 封装富文本编辑器并复用车辆模块的 `use-rich-text-editor` composable，而 `rich-content.ts`、`vehicle-spec.ts`、`vehicle-types.ts` 则承载跨页面共享的领域解析逻辑。这种"就近私有、需要则上提"的组织原则，避免了过早抽象导致的隐性耦合。

Sources: [shared](admin-console/src/shared#L1-L6)

Sources: [RichContentEditor.vue](admin-console/src/shared/components/RichContentEditor.vue#L1-L19)

## 测试策略与覆盖率门禁

管理端测试分三层：`tests/` 下的 Vitest 单元与页面流测试（jsdom 环境）、`tests/e2e/` 下的 Playwright 端到端测试，以及 `scripts/real-api-smoke.mjs` 的真实接口冒烟。Vitest 配置在 `vitest.config.ts` 中统一了 `@` 别名，覆盖率使用 v8 provider 并输出 text/json-summary/html 三种报告，`test:coverage` 脚本在生成报告后串联 `check-admin-coverage.mjs` 做阈值校验。

Sources: [vitest.config.ts](admin-console/vitest.config.ts#L1-L25)

从测试文件命名可见其覆盖面——几乎每个业务域都有 `*-page-flow.spec.ts`（页面逻辑流）与 `*.api.spec.ts`（接口封装）配对，另有 `router.spec.ts`、`auth.store.spec.ts`、`ui-standards.spec.ts` 等横切测试。契约测试的完整方法论详见 [测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。

Sources: [admin-console/tests](admin-console/tests#L1-L40)

## 阅读延伸

至此，PC 管理端的结构骨架已清晰：**Vue 3 + Element Plus 的组件基座、双维目录组织、元信息驱动的路由与权限、单飞锁保护的会话层、页面逻辑分离的模块模式、以及固化为测试的 UI 规范**。若要横向对比其他前端的架构取舍，建议继续阅读 [小程序端前端架构](21-xiao-cheng-xu-duan-qian-duan-jia-gou) 与 [移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue)；若要理解前端消费的接口契约来源，请转向 [API 契约体系与路由命名空间](9-api-qi-yue-ti-xi-yu-lu-you-ming-ming-kong-jian) 与 [认证、会话与权限模型](10-ren-zheng-hui-hua-yu-quan-xian-mo-xing)。