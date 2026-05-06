# 移动管理端（uni-app）

## 项目用语规范

- 本项目是中文运营系统，面向用户、运营、现场执行员可见的标题、按钮、tabBar、toast、空状态、确认弹窗和错误提示必须使用中文。
- 英文仅保留在代码标识、接口路径、状态码、脚本命令、测试名称和第三方专有名词中。
- 移动管理端统一称为“移动管理端”；首页称为“工作台”；任务页称为“任务中心”；托管页称为“托管任务”；账号页称为“我的”。
- `hosting_verify` 面向页面和弹窗时统一显示为“自有车现场核验”，不得显示 `Owner-car verification`。
- PC 管理端派发任务、移动管理端现场执行。涉及跨端说明时使用“PC 管理端”“移动管理端”“小程序端”三类端名。

当前目录已从“文档-only”切换为“文档 + uni-app 工程骨架”。本项目**必须通过 HBuilder X 管理编译链路**，不能按普通 Web/Vite 项目替代。

## 当前已补齐

- `App.vue` / `main.js`：修成可启动的 uni-app Vue3 入口
- `pages.json`：补齐登录、工作台、任务中心、托管核验、我的 5 个页面与 4 个 tabBar 入口
- `manifest.json`：补齐 `mp-weixin` / `h5` 基础配置
- `pages/*`：形成移动管理端最小工作台骨架
- `scripts/*`：补齐结构检查、路由 smoke、HBuilder X / 微信开发者工具提示与 toolchain smoke

## 本地命令

- `npm run lint`：检查 uni-app 基础结构、路由和 manifest 配置
- `npm run test:toolchain`：校验 HBuilderX 可执行文件版本信息与微信开发者工具 `cli.bat -h`
- `npm run test:unit`：执行 `login / mine / workbench / tasks / hosting` 页面 flow 与工具函数单测
- `npm run test`：执行结构检查 + 页面单测 + toolchain smoke + real API smoke
- `npm run test:smoke`：执行 toolchain smoke + 结构 smoke + real API smoke
- `npm run dev`：输出 HBuilder X 执行提示（不替代 HBuilder X 编译）
- `npm run build`：输出 HBuilder X 编译提示（不替代 HBuilder X 编译）

## 微信开发者工具 `webapi_getwxaasyncsecinfo` 提示

如果运行到微信开发者工具时出现：

```text
SystemError (appServiceSDKScriptError)
{"errMsg":"webapi_getwxaasyncsecinfo:fail "}
Error: timeout
```

先按下面顺序排查：

1. 确认 `manifest.json` 的 `mp-weixin.appid` 已填写真实小程序 AppID。当前项目使用 `wx545d8668053b84a8`；为空时，HBuilderX 会生成 `touristappid`，微信开发者工具内部安全信息接口可能出现 `webapi_getwxaasyncsecinfo` 或 timeout 日志。
2. 确认微信开发者工具右上角已登录，并且当前微信号拥有 `wx545d8668053b84a8` 的开发者、体验者或管理员权限。没有权限时，即使配置了 AppID，开发者工具内部安全信息接口仍可能超时。
3. 微信开发者工具执行“工具 -> 清除缓存 -> 清除全部”，关闭开发者工具后重新从 HBuilderX 运行到微信小程序。
4. 当前移动管理端已在 `manifest.json -> mp-weixin.libVersion` 和生成产物 `project.config.json` 中锁定基础库 `3.10.2`，避免开发者工具自动使用最新基础库 `3.15.1` 时触发内部 SDK 噪声。若仍报错，请在微信开发者工具详情面板确认实际调试基础库是否已切到 `3.10.2`。
5. 检查本机网络、代理和微信开发者工具版本；这个报错来自 `WAServiceMainContext.js`，不是移动管理端业务代码主动调用的接口。
6. 如果页面能正常进入、接口请求正常，这类日志可作为开发者工具环境噪声处理；发布、预览和真机验证前必须使用真实 AppID 和有权限的微信号。

## 2026-04-24 toolchain smoke 补齐

- 新增 `scripts/toolchain-smoke.lib.mjs`，统一沉淀 Windows 常见安装路径、路径解析、微信 CLI help 解析与错误提示。
- 新增 `scripts/toolchain-smoke.mjs`，在不打开 HBuilderX / 微信开发者工具窗口的前提下，直接校验：
  - `HBUILDERX_PATH` 解析结果存在，且可读取文件版本元数据
  - `WECHAT_DEVTOOLS_PATH` 解析结果指向 `cli.bat`
  - `cli.bat -h` 输出包含 `Commands:`、`open`、`preview`、`upload`
- `npm run test` 与 `npm run test:smoke` 已前置接入 `npm run test:toolchain`，真实 API smoke 前会先暴露本机工具链缺口。
- 若 `WECHAT_DEVTOOLS_PATH` 误配成 GUI exe，脚本会直接失败并提示改回 `cli.bat`，不会尝试打开 IDE。

## 2026-04-24 task / hosting 动作防重入补齐

- `utils/task-page-logic.mjs` 现已在 flow 层补上同任务 `advance / complete` 的 in-flight guard，不再只依赖按钮 `disabled`。
- `utils/hosting-page-logic.mjs` 现已在 flow 层补上 `hosting_verify` 完成动作的 in-flight guard。
- 当同一任务已处于 busy 状态时，重复触发不会再次打开确认弹窗，也不会再次提交状态更新请求。
- `npm run test:unit` 新增覆盖：
  - `task page flow ignores duplicate advance while the task is already busy`
  - `task page flow ignores duplicate completion while the task is already busy`
  - `hosting page flow ignores duplicate verification completion while the task is already active`

## 2026-04-24 task / hosting unauthorized 契约补齐

- `utils/task-page-logic.mjs` 现已把任务页加载与动作执行中的 401 场景统一返回为 `{ kind: 'unauthorized', message }`。
- `utils/hosting-page-logic.mjs` 现已把托管核验动作中的 401 场景统一返回为 `{ kind: 'unauthorized', message }`。
- 现有页面副作用保持不变：401 仍会清会话、toast 提示并跳回登录页。
- `npm run test:unit` 新增覆盖：
  - `task page flow returns unauthorized when advance action loses session`
  - `task page flow returns unauthorized when completion action loses session`
  - `hosting page flow returns unauthorized when verification action loses session`

## 2026-04-24 task / hosting 普通错误契约补齐

- `utils/task-page-logic.mjs` 现已把任务页加载与动作执行中的普通失败统一返回为 `{ kind: 'error', message }`。
- `utils/hosting-page-logic.mjs` 现已把托管核验动作中的普通失败统一返回为 `{ kind: 'error', message }`。
- 页面副作用保持不变：普通失败仍会写入 `errorText` 并弹出 toast。
- `npm run test:unit` 新增覆盖：
  - `task page flow returns error message when task list loading fails ordinarily`
  - `task page flow returns error message when advance action fails ordinarily`
  - `task page flow returns error message when completion action fails ordinarily`
  - `hosting page flow returns error message when verification action fails ordinarily`

## 2026-04-24 login / mine page-flow 验证补齐

- `pages/login/index.vue` 已改为复用 `utils/login-page-logic.mjs` 内的 `createLoginPageFlow`，补齐“提交登录 -> 切到工作台 / 失败 toast / loading 防重入”的页面编排测试。
- `pages/mine/index.vue` 已改为复用 `utils/mine-page-logic.mjs` 内的 `createMinePageFlow`，补齐“无 token 跳登录 / 缓存 profile 先回显 / 401 清会话并跳登录 / 主动退出登录”的页面编排测试。
- `pages/mine/index.vue` 已切到 `onShow`，和其他 tab 页保持一致，返回“我的”时会重新执行资料回读流程。
- `npm run test:unit` 新增：
  - `tests/unit/login-page-flow.test.mjs`
  - `tests/unit/mine-page-flow.test.mjs`
- 当前 mobile-admin 五个主页面里，`login / mine / workbench / tasks / hosting` 都已具备页面 flow 级单测或等价验证。

## 2026-05-01 login credential exposure guard

- `pages/login/index.vue` 默认不再预填或展示 seed 联调账号密码，避免开发包或生产包直接暴露固定凭证。
- 如本地开发确实需要预填，可在 `.env` 中显式配置：
  - `VITE_MOBILE_ADMIN_LOGIN_PHONE`
  - `VITE_MOBILE_ADMIN_LOGIN_PASSWORD`
  - `VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT=true`
- `.env.example` 与当前 `.env` 默认保持 `VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT=false`，缺省状态下登录页手机号、密码和提示均为空。
- `scripts/validate-scaffold.mjs` 现在会扫描 `pages/**/*.vue`，若页面源码硬编码 `Passw0rd!` 或内联账号密码提示，会在 `lint/test/build` 前失败。
- `real-api-smoke.mjs` 继续使用 seed 账号完成真实后端联调；seed 凭证允许存在于测试脚本和单测样本中，但不得回流到页面源码或生成包缓存。

## 2026-05-04 微信小程序渲染层 `object null is not iterable`

- 现象：微信开发者工具 / HBuilder X 运行 `mobile-admin` 时，渲染层报错 `object null is not iterable (cannot read property Symbol(Symbol.iterator))`。
- 根因：部分页面模板会把列表数据直接交给 `v-for` / `wx:for`。此前只对后端返回的任务数组做了归一化，但仍有一些“理论上恒为数组”的来源没有统一兜底，例如卡片列表、状态筛选项、托管范围说明、检查清单等。一旦运行时被脏值、缓存、热更新或异常模块状态污染为 `null`，微信渲染层会在列表展开阶段直接崩溃。
- 已修复：
  - 新增 `utils/array-guard.mjs#ensureArray()`，统一把非数组值收口为 `[]`，同时输出带页面标签的 `console.warn`。
  - `pages/workbench/index.vue`、`pages/tasks/index.vue`、`pages/hosting/index.vue` 所有喂给 `v-for` / `wx:for` 的数据源都改为显式数组归一化。
  - 新增 `tests/unit/array-guard.test.mjs`，锁定 `null` / plain object -> `[]` 的行为。
- 排查口径：
  - 以后新增列表渲染时，不要假定常量数组、计算属性数组或接口归一化结果“天然安全”，统一先过 `ensureArray()`。
  - 如果微信控制台再次出现同类告警，请优先查看日志中的标签，例如 `workbench.cards`、`tasks.taskRows`、`hosting.viewChips`，直接回到对应页面或逻辑层排查。

## 2026-04-23 owner-car seed smoke
- `npm run test:smoke` 已校验 seeded mobile admin `13700000000` 可在 `/ops/v1/tasks?taskType=hosting_verify&status=pending` 看到固定核验任务 `TKSEEDVERIFY1`。
- 固定任务必须包含 `applicationNo=HOCSEEDVERIFY` 与 `remarks=hosting-owner-car:HOCSEEDVERIFY`，用于证明 PC seed、后端履约任务和移动端任务中心三方可见性一致。
- 该 smoke 只读取固定 seed，不会完成或拒绝固定任务；动态自有车核验闭环仍使用运行时新建申请。

## HBuilder X -> 微信开发者工具闭环

1. 用 `HBuilderX` 打开 `E:\daodaorv\mobile-admin`
2. 确认 `pages.json` / `manifest.json` / `.env.example` 与当前环境一致
3. 在 HBuilder X 中执行：
   - 运行到微信小程序
   - 或发行到微信小程序
4. 打开微信开发者工具，导入 HBuilder X 生成的小程序产物
5. 验证：
   - 登录页能进入工作台
   - tabBar 可切换到任务 / 核验 / 我的
   - 返回栈正常
   - 网络请求域名与上传域名配置正确
6. 如需真机验证，在微信开发者工具中继续预览 / 真机调试

## 手动 smoke 清单

- 登录页 -> 工作台跳转正常
- tabBar：工作台 / 任务 / 核验 / 我的 四个入口都可达
- 本地 session 可在“我的”页看到
- `pages.json` 中声明的页面与实际文件一致
- `manifest.json` 中存在 `mp-weixin` 配置
- HBuilder X 与微信开发者工具路径已就绪

## 本机工具路径

- HBuilder X：`D:\Program Files (x86)\HBuilderX\HBuilderX.exe`
- 微信开发者工具：`D:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat`

## 下一步

- 接后端登录 / 待办 / 审核 / 处理接口
- 增加上传、异常提示、弱网与离线同步处理
- 加入真实权限态与消息提醒
## 2026-04-24 task / hosting page refresh state 收口

- `utils/task-page-logic.mjs` 现在会在 `handleAdvance / handleComplete` 成功刷新后同步清空旧 `errorText`，并更新顶部 `lastUpdatedAt`，避免出现“列表已是新数据，但错误卡片和更新时间仍停留在旧状态”的假回显。
- `tasks` 筛选视图下的成功动作现在有页面级单测保护：任务状态推进后，如果 reload 结果里该任务已经离开当前筛选，会同步刷新 `tasks / totalCount / expandedTaskId`。
- `utils/hosting-page-logic.mjs` 现在把动作后的 reload 改为显式刷新 hosting 数据并传播失败；不再把“状态更新成功但后续 reload 失败”误报成成功。
- `hosting` 完成动作现在有页面级单测保护：
  - 成功后刷新 `allHostingTasks / summary / lastUpdatedAt`
  - 保留当前 `activeView`
  - 在 reload 失败时保留旧页面数据，仅返回错误并展示提示
- 新增/更新自动化验证入口：
  - `tests/unit/task-page-flow.test.mjs`
  - `tests/unit/hosting-page-flow.test.mjs`
  - `.omx/plans/test-spec-2026-04-24-mobile-admin-page-refresh-state.md`

## 2026-04-24 task / hosting filter state guards

- `utils/task-page-logic.mjs` 现在会在 `selectStatus` 加载失败时回滚到旧的 `activeStatus`，避免出现“新筛选高亮但仍显示旧列表”的混搭状态。
- `tasks` 页新增页面级单测，锁定“筛选切换失败时保留旧列表、写入错误提示、回滚筛选状态”的行为。
- `utils/hosting-logic.mjs` 新增 view 归一化，`all / open / completed` 之外的非法值会回退到 `all`。
- `utils/hosting-page-logic.mjs` 的 `selectView` 现在复用同一归一化规则，保证 chip 状态、列表过滤和 summary 语义一致。
- `hosting` 过滤边界新增自动化覆盖：
  - `accepted` 计入 `open`
  - `cancelled` 不计入 `open / completed`
  - 非法 view 按 `all` 处理
- 新增/更新自动化验证入口：
  - `tests/unit/task-page-flow.test.mjs`
  - `tests/unit/hosting-logic.test.mjs`
  - `tests/unit/hosting-page-flow.test.mjs`
  - `.omx/plans/test-spec-2026-04-24-mobile-admin-filter-state-guards.md`
