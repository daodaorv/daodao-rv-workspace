小程序端（`miniprogram/`）是面向 C 端租车用户的 uni-app 跨端应用，同时可编译为微信小程序（主投递目标，AppID `wx545d8668053b84a8`）与 H5（用于本地联调与真实 API 冒烟）。本页聚焦于**小程序端自身的工程架构**：应用启动骨架、分层目录组织、网络请求层、状态管理、组合式函数（composables）与组件体系、路由与分包设计，以及贯穿全端的字段命名契约。跨端共享的业务定义边界请参阅[整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)，接口命名空间请参阅 [API 契约体系与路由命名空间](9-api-qi-yi-ti-xi-yu-lu-you-ming-ming-kong-jian)。

Sources: [package.json](miniprogram/package.json#L24-L40), [manifest.json](miniprogram/manifest.json#L55-L73)

## 技术栈与工程基线

小程序端采用 **Vue 3 + uni-app（3.0.0-5020620260917001）+ Pinia + Vite 5** 的组合，UI 组件库选用 **uview-plus ^3.6.18**。框架版本以 uni-app 的 alpha 主版本号固定，Vue 精确锁定在 `3.4.21`，避免构建期依赖漂移。构建与开发脚本通过 npm scripts 暴露：`dev:h5` 调用仓库级 `scripts/serve-h5.mjs`，`build:h5` 调用 `scripts/build-h5.mjs`，均以 `miniprogram` 作为目标参数。

源码使用 TypeScript，`tsconfig.json` 将 `@/*` 路径别名映射到项目根（`./*`），因此全量导入均写作 `@/api/...`、`@/utils/...`、`@/stores/...`。`vueCompilerOptions` 显式声明 `target: 3` 与 `experimentalRuntimeMode: runtime-uni-app`，并将 `uni_modules`、`unpackage`、`dist` 排除出编译范围——这意味着 uview-plus 组件源码不由本项目的 TS 检查覆盖，而是以 easycom 机制按需引入。

| 维度 | 选型 | 说明 |
| --- | --- | --- |
| 跨端框架 | uni-app（Vue 3 模式） | `manifest.json` 中 `vueVersion: "3"` |
| 状态管理 | Pinia 2.1.7 | 通过 `createSSRApp` + `app.use(pinia)` 注入 |
| UI 组件库 | uview-plus | easycom 自动扫描 + `u-`/`up-`/`u--` 前缀映射 |
| 构建工具 | Vite 5.2.8 + `@dcloudio/vite-plugin-uni` | H5 dev server 监听 `0.0.0.0:5174` |
| 语言 | TypeScript（strict） | 别名 `@/*` → 项目根 |
| 依赖第三方 | dayjs、qqmap-wx-jssdk、clipboard | 用于日期、腾讯地图、剪贴板 |

Sources: [package.json](miniprogram/package.json#L30-L41), [tsconfig.json](miniprogram/tsconfig.json#L18-L54), [vite.config.mjs](miniprogram/vite.config.mjs#L1-L11), [pages.json](miniprogram/pages.json#L613-L626)

## 应用启动骨架

启动入口由 `main.js` 与 `App.vue` 共同构成。`main.js` 采用 uni-app 条件编译区分平台：在 MP-WEIXIN 下先调用 `patchSocketCloseForMiniProgram()` 修补套接字关闭码，随后在 `VUE3` 分支用 `createSSRApp` 创建应用，注入 Pinia 与 uview-plus。套接字修补是必要的规避措施——微信会拒绝携带 `1006` 等保留状态码的主动关闭操作，`utils/socket-close.ts` 将非法关闭码归一为 `1000`，避免开发期 uni 运行时日志通道触发异常。

`App.vue` 的 `onLaunch` 承担全局初始化：调用 `userStore.init()` 从本地存储恢复会话，注册 `AUTH_EXPIRED_EVENT` 监听器将全局登出事件桥接到 store 的 `logout()`，并以非阻塞方式调用 `checkAndUpdateLoginStatus()` 校验 Token 有效性。整个启动流程的设计原则是**启动不被网络阻塞**：网络校验失败仅记录日志，不阻断页面渲染。

```mermaid
flowchart TD
    A["main.js 执行"] --> B{"平台判断"}
    B -->|MP-WEIXIN| C["patchSocketCloseForMiniProgram()"]
    B -->|其他| D["跳过修补"]
    C --> E["createSSRApp(App)"]
    D --> E
    E --> F["app.use(pinia)"]
    F --> G["app.use(uviewPlus)"]
    G --> H["App.vue onLaunch"]
    H --> I["userStore.init() 恢复本地会话"]
    H --> J["注册 AUTH_EXPIRED_EVENT 监听"]
    H --> K["checkAndUpdateLoginStatus() 异步校验"]
    I --> L["页面渲染开始"]
    J --> L
    K -.不阻塞.-> L
```

Sources: [main.js](miniprogram/main.js#L1-L34), [App.vue](miniprogram/App.vue#L1-L34), [socket-close.ts](miniprogram/utils/socket-close.ts#L1-L86)

## 目录分层组织

小程序端采用职责清晰的分层结构，各层单向依赖，杜绝循环引用。核心分层如下：`api/` 封装领域接口、`utils/` 提供无状态工具、`stores/` 承载全局状态、`composables/` 提供页面级复用逻辑、`components/` 沉淀 UI 组件、`config/` 与 `constants/` 集中配置与常量、`types/` 定义类型契约。

```mermaid
graph TD
    Pages["pages/ 页面层"] --> Composables["composables/ 组合式逻辑"]
    Pages --> Components["components/ 组件层"]
    Pages --> Stores["stores/ 全局状态"]
    Composables --> Api["api/ 领域接口层"]
    Stores --> Api
    Components --> Api
    Api --> Request["utils/request.ts 请求核心"]
    Request --> Config["config/api.ts 基址配置"]
    Request --> CaseConv["utils/case-converter.ts 字段转换"]
    Request --> AuthSession["utils/auth-session.ts 会话事件"]
    Stores --> Utils["utils/ 工具层"]
    Pages --> Utils
    Utils --> Constants["constants/ 主题·文案·层级"]
    Components --> Types["types/ 类型定义"]
```

`api/` 层通过 `utils/request.ts` 的 `get/post/put/del` 四个动词函数发起请求；`stores/` 与 `composables/` 均不直接触碰 `uni.request`。这种分层使网络策略（鉴权头、字段转换、错误归一）集中在一处，页面与组件只关心业务语义。

Sources: [request.ts](miniprogram/utils/request.ts#L1-L6), [stores/user.ts](miniprogram/stores/user.ts#L1-L7), [api/order.ts](miniprogram/api/order.ts#L1-L9)

## 网络请求层与字段命名契约

请求层是小程序端最关键的横切关注点，`utils/request.ts` 将 `uni.request` 封装为 `Promise<ResponseData<T>>`，并内聚六大策略：**鉴权头注入、字段命名转换、空值清理、本地后端离线短路、鉴权失效广播、错误归一**。

其一是**鉴权头注入**：`withAuthHeader` 从 `uni.getStorageSync('token')` 读取令牌，若存在则写入 `Authorization: Bearer <token>`。其二是**字段命名契约**：后端返回值经 `convertKeysToCamel` 递归将 `snake_case` 键转为 `camelCase`，使前端类型声明可统一使用驼峰命名。其三是**空值清理**：请求体经 `omitUndefinedFields` 深度剔除 `undefined` 字段（数组中的 `undefined` 亦被过滤），避免后端收到无意义的空键。其四是**本地后端离线短路**：当基址指向 `127.0.0.1:3001/api` 且近期发生连接失败时，`localApiOfflineUntil` 时间窗（5 秒）内的请求直接拒绝并给出"本地后端未启动"提示，避免开发期反复等待超时。其五是**鉴权失效广播**：当响应 `401` 或后端返回"账号不存在"（`statusCode===404 && code===404`）时，调用 `emitAuthExpired` 清除本地会话并广播 `auth-expired` 事件，`App.vue` 的监听器据此登出。其六是**错误归一**：所有失败均构造为带 `code`/`statusCode`/`raw`/`isNetworkUnavailable` 的 `RequestError`，网络不可用类错误由 `isRequestNetworkFailure` 依据 `request:fail`、`ERR_CONNECTION_REFUSED`、`timeout` 模式识别。

| 策略 | 实现位置 | 触发条件与效果 |
| --- | --- | --- |
| 鉴权头注入 | `withAuthHeader` | 本地存在 token 时追加 `Authorization: Bearer` |
| 字段驼峰转换 | `convertKeysToCamel` | 成功响应 `code===0` 时递归转换 data |
| 空值清理 | `omitUndefinedFields` | 深度移除请求体中的 `undefined` |
| 离线短路 | `isLocalApiOffline`/`markLocalApiOffline` | 本地基址 + 5 秒冷却窗内直接拒绝 |
| 鉴权失效广播 | `emitAuthExpired` | 401 或"账号不存在"时清会话并发事件 |
| 错误归一 | `createRequestError` | 统一携带 code/statusCode/raw 字段 |

Sources: [request.ts](miniprogram/utils/request.ts#L40-L180), [case-converter.ts](miniprogram/utils/case-converter.ts#L1-L38), [request-data.ts](miniprogram/utils/request-data.ts#L1-L26), [auth-session.ts](miniprogram/utils/auth-session.ts#L1-L14), [network-error.ts](miniprogram/utils/network-error.ts#L1-L17)

请求基址通过 `config/api.ts` 的 `getEnvApiBaseUrl()` 解析：优先读取 `import.meta.env.VITE_API_BASE_URL` 并裁掉尾部斜杠，读取失败或未配置时回退到 `http://127.0.0.1:3001/api`。领域 API 层在此基础上拼接 RESTful 路径，例如订单模块使用 `/v1/orders`、`/v1/orders/{id}/cancel`、`/v1/orders/{id}/renewal` 等命名空间路径，并对外暴露函数与聚合对象两种形态（如 `orderApi`）。

Sources: [api.ts](miniprogram/config/api.ts#L1-L21), [order.ts](miniprogram/api/order.ts#L45-L183)

## 状态管理与会话模型

全局状态由 Pinia 管理，目前划分 `user`、`vehicle`、`address`、`contact` 四个 store。**用户 store** 是会话唯一真源，采用组合式 API（setup store）定义，持 `token`、`refreshToken`、`userInfo`、`userRoles` 四个状态，派生出 `isLoggedIn`（token 非空）与 `isPlusMember`（角色含 `plus`）两个计算属性，并暴露 `hasRole(roleCode)` 进行角色判定。

会话持久化策略为**双写内存与本地存储**：`init()` 从 `uni.getStorageSync` 恢复，登录成功（`doLogin`/`doWechatLogin`/`fetchUserInfo`）时同步写入 `token`/`refreshToken`/`userInfo`/`userRoles`，登出时逐一清理。为防御脏缓存，`parseStoredUserInfo` 对字符串形态的 `userInfo` 做 JSON 解析并捕获异常，解析失败即移除该键。

`utils/auth.ts` 与 store 形成职责互补：`auth.ts` 提供面向页面流程的纯函数（`isLoggedIn`、`requireLogin`、`buildRedirectUrl`、`showLoginTip`、`checkAndUpdateLoginStatus`、`logout`），其中 `requireLogin` 会读取当前页面栈计算重定向地址并跳转登录页；而 store 负责响应式的内存态。两者共享 `auth-session.ts` 的 `clearStoredAuthSession` 以保证清理语义一致。

```mermaid
flowchart LR
    subgraph 会话读写
        U["user store"] -->|登录成功| W["uni.setStorageSync 双写"]
        U -->|init| R["uni.getStorageSync 恢复"]
        U -->|logout| C1["清除 4 个存储键"]
    end
    subgraph 会话失效
        Req["request.ts"] -->|401/账号不存在| E["emitAuthExpired"]
        E --> C2["clearStoredAuthSession + $emit"]
        C2 --> Listener["App.vue 监听器"]
        Listener --> U
    end
```

Sources: [stores/user.ts](miniprogram/stores/user.ts#L1-L158), [stores/index.ts](miniprogram/stores/index.ts#L1-L10), [auth.ts](miniprogram/utils/auth.ts#L1-L200), [auth-session.ts](miniprogram/utils/auth-session.ts#L1-L14)

## 组合式函数与页面复用逻辑

`composables/` 目录沉淀了页面级可复用逻辑，并通过 `index.ts` 统一导出。目前包含分享（`useShare`、`useShareAchievement`）、认证（`useVerificationCode`、`usePageAuth`）、联系人选择（`useContactSelector`）与列表分页（`useListPagination`）四类，另有 `useFormValidation` 提供表单校验。

`usePageAuth` 解决"需登录页面"的通用模式：接收 `pagePath` 与 `onSetup` 回调，在 `onLoad` 时通过 `requireLogin` 拦截未登录访问并保存重定向参数，`onShow` 时若已登录则重试初始化（应对"登录后返回"场景），并以 `pageReady` 标志驱动模板的加载态切换。`useListPagination` 将分页列表的样板代码抽象为 `list/page/total/loading/refreshing` 状态与 `refresh/loadMore/reset` 方法，内部自动注册 `onPullDownRefresh` 与 `onReachBottom` 生命周期，派生 `hasMore`、`isEmpty`、`loadingText` 三个计算属性；同时对并发加载加锁（`if (loading.value || refreshing.value) return`）并对返回结构做防御性归一（`Array.isArray(result?.list) ? result.list : []`）。

| Composable | 职责 | 关键返回 |
| --- | --- | --- |
| `usePageAuth` | 页面登录拦截与初始化编排 | `pageReady`、`redirectUrl`、`checkAuth` |
| `useListPagination` | 分页列表 + 下拉刷新 + 上拉加载 | `list`、`hasMore`、`refresh`、`loadMore` |
| `useShare` | 分享面板、海报生成、复制链接 | `openShareSheet`、`savePoster` |
| `useShareAchievement` | 分享成就进度 | 成就状态与进度 |
| `useVerificationCode` | 验证码发送与倒计时 | 发送状态、倒计时 |
| `useContactSelector` | 常用联系人选择 | 选择结果 |

`useShare` 特别处理了微信小程序的平台约束：无法通过 JS 直接唤起转发对话框，只能依赖右上角菜单或 `open-type="share"` 按钮，因此其分享动作收敛为"生成海报"与"复制链接"两项，并内建分享频次校验（`checkShareLimit`）与登录前置（`requireLogin`）。

Sources: [composables/index.ts](miniprogram/composables/index.ts#L1-L19), [usePageAuth.ts](miniprogram/composables/usePageAuth.ts#L1-L121), [useListPagination.ts](miniprogram/composables/useListPagination.ts#L1-L200), [useShare.ts](miniprogram/composables/useShare.ts#L1-L200)

## 组件体系与 UI 规范

组件按抽象层级划入四类目录：`base/`（无业务语义的基础件：`ConfirmDialog`、`EmptyState`、`ErrorBoundary`、`ErrorState`、`NoticeBanner`）、`business/`（业务组件：`BookingForm`、`CityStorePicker`、`RentDatePicker`、`ServiceGrid`、车辆卡片与筛选器）、`common/`（通用增强件：`AnnouncementBar`、`LazyImage`、`OptimizedList`、`TextExpandable`）、`share/`（`InviteSheet`、`PosterPreview`、`ShareButton`、`ShareSheet`）。`common/index.ts` 提供具名导出便于批量引入。

UI 一致性由两条纽带保证。其一是**主题色常量双轨定义**：`constants/theme.ts` 的 `THEME_COLORS` 将主色 `#FF9F29` 等色彩以 JS 常量形式暴露，与 `uni.scss` 的样式变量保持一致，使模板内联样式与 SFC 样式共享同一色彩来源。其二是**easycom 自动引入**：`pages.json` 配置 `autoscan: true` 及 `^u-([^-].*)` 等前缀映射，使模板中 `<u-swiper>`、`<u-icon>` 等标签无需手动 import 即可解析到 `uni_modules/uview-plus`。

`components/business/BookingForm.vue` 是业务组件复杂度的典型样本：首页悬浮的租车表单集成取还车城市/门店选择、异地还车切换、日期选择等交互（全文约 835 行），并通过 `@search`、`@open-date-picker` 等事件向页面暴露意图，保持与父页面的松耦合。

Sources: [components/common/index.ts](miniprogram/components/common/index.ts#L1-L14), [constants/theme.ts](miniprogram/constants/theme.ts#L1-L47), [pages.json](miniprogram/pages.json#L613-L626), [BookingForm.vue](miniprogram/components/business/BookingForm.vue#L1-L40)

## 路由与分包设计

路由配置集中在 `pages.json`，采用**主包 + 分包**策略控制微信小程序首屏体积。主包仅保留 5 个 tabBar 页面（`index`、`community`、`hosting`、`mall`、`profile`）与高频页面（登录、注册、绑手机、重置密码、车辆列表/详情共 11 个页面）。

分包按业务域划分为 8 组：`mall`（商城）、`contracts`（电子合同）、`community`（社区）、`hosting`（托管与众筹）、`order`（订单与支付）、`profile`（个人中心）、`business`（营地/旅游/企业/特惠/会员/评价/帮助/门店等公共业务）、以及无 name 的 `pages/mall-sub` 与 `pages/contracts`。这种划分使下单、托管、众筹等低频重业务不进入首屏加载路径。

```mermaid
graph TD
    subgraph 主包
        T1["index 首页"]
        T2["community 社区"]
        T3["hosting 托管中心"]
        T4["mall 房车商城"]
        T5["profile 我的"]
        A1["auth 登录注册"]
        V1["vehicle 列表/详情"]
    end
    subgraph 分包
        S1["mall-sub 商城详情"]
        S2["contracts 电子合同"]
        S3["community-sub 发布/详情"]
        S4["hosting-sub 托管/众筹 15+ 页"]
        S5["order 订单/支付 10 页"]
        S6["profile-sub 个人中心"]
        S7["business 公共业务 22 页"]
    end
    T4 --> S1
    T2 --> S3
    T3 --> S4
    T5 --> S6
```

每个分包页面在 `pages.json` 中声明 `navigationBarTitleText`，部分页面采用 `navigationStyle: "custom"` 实现沉浸式导航（首页、社区、托管详情、订单详情等），列表类页面启用 `enablePullDownRefresh` 以配合 `useListPagination` 的下拉刷新。全局样式在 `globalStyle` 中统一设置导航栏文字色为 `black`、背景 `#FFFFFF`。

| 分包 root | name | 页面数（约） | 主要业务 |
| --- | --- | --- | --- |
| `pages/mall-sub` | mall | 4 | 商城详情、寄售、进度 |
| `pages/contracts` | — | 2 | 电子合同列表与签署 |
| `pages/community-sub` | community | 3 | 社区发布/详情/个人主页 |
| `pages/hosting-sub` | hosting | 15+ | 托管、静态停放、众筹全流程 |
| `pages/order` | order | 10 | 下单、支付、续租、验收 |
| `pages/profile-sub` | profile | 17+ | 钱包、优惠券、推广、分润 |
| `pages/business` | business | 22 | 营地、旅游、企业、会员、评价等 |

Sources: [pages.json](miniprogram/pages.json#L1-L200), [pages.json](miniprogram/pages.json#L280-L590), [pages.json](miniprogram/pages.json#L590-L626)

## 横切工具与可观测性

`utils/` 目录除请求核心外，还沉淀了多类横切能力。**日志系统** `logger.ts` 实现分级日志（DEBUG/INFO/WARN/ERROR），通过 `shouldLog` 依据环境与最低级别过滤，并在错误级别时向 `{API_BASE_URL}/v1/logs/error` 上报（`reportErrors` 默认开启，生产环境仅上报 ERROR），上报失败静默处理以避免循环错误。

**图片 URL 解析** `image-url.ts` 提供 `resolveImageUrl/resolveAvatarUrl/resolveVehicleImageUrl`，将空值与占位主机（`example.com`）统一替换为本地兜底图，保证列表渲染不出现空白。**上传层** `api/upload.ts` 基于 `uni.uploadFile` 封装 `uploadAssetResult`，统一解析 `{code, data:{assetId, url}}` 结构，并区分公开资源（返回 URL）与私有媒体（仅返回 `assetId`，避免空 URL 或公开 URL 写入业务字段）。**文案常量** `constants/messages.ts` 集中维护通用、表单验证、订单等提示语，避免硬编码散落。

测试位于 `tests/`，分三层：`unit/`（工具与纯逻辑单测，如 `request-auth-session.test.ts`、`network-error.test.ts`）、`ui/`（页面渲染逻辑，如 `payment-review.test.ts`）、`contract/`（P0/P1/P2 契约测试，校验 API 契约一致性）。此结构与仓库整体测试策略一致，详见[测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。

| 工具模块 | 核心能力 |
| --- | --- |
| `logger.ts` | 分级日志 + 错误上报，生产仅报 ERROR |
| `image-url.ts` | 占位图兜底、头像/车辆图解析 |
| `upload.ts` | 上传结果归一，区分公开/私有媒体 |
| `case-converter.ts` | snake_case → camelCase 递归转换 |
| `socket-close.ts` | 套接字关闭码归一（微信兼容） |
| `messages.ts` | 集中式错误提示文案 |

Sources: [logger.ts](miniprogram/utils/logger.ts#L1-L200), [image-url.ts](miniprogram/utils/image-url.ts#L1-L38), [upload.ts](miniprogram/api/upload.ts#L1-L82), [messages.ts](miniprogram/constants/messages.ts#L1-L40), [tests](miniprogram/tests#L1-L30)

## 小结与延伸阅读

小程序端架构遵循**分层单向依赖 + 集中横切策略**的原则：请求层将鉴权、字段转换、错误归一与离线短路内聚于 `utils/request.ts`，使页面与组件只暴露业务语义；Pinia 的 user store 是会话唯一真源，与 `utils/auth.ts` 的流程函数形成"响应式内存态 + 无状态流程"的互补；`composables/` 将登录拦截、分页、分享等页面级样板逻辑抽象为可组合单元；`pages.json` 的主包/分包划分则将低频重业务隔离出首屏路径。

若需理解小程序如何与后端接口对齐、命名空间如何组织，请继续阅读 [API 契约体系与路由命名空间](9-api-qi-yi-ti-xi-yu-lu-you-ming-ming-kong-jian)；若关注跨端业务定义的一致性边界，请参阅[整体架构与跨端契约设计](6-zheng-ti-jia-gou-yu-kua-duan-qi-yue-she-ji)；对比 PC 管理端与移动管理端的实现差异，可参阅 [PC 管理端前端架构](20-pc-guan-li-duan-qian-duan-jia-gou) 与 [移动管理端现场履约](22-yi-dong-guan-li-duan-xian-chang-lu-yue)；测试如何覆盖本端契约，详见[测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi)。