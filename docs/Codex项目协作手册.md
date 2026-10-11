# Codex 项目协作手册

更新日期：2026-10-06

本手册给 Codex、Claude 和其它 AI 编码工具使用。`AGENTS.md` 负责短规则，本文件负责把长期开发线程中已经验证过的项目经验沉淀成可执行口径。

## 1. 项目定位

- 当前 Windows 11 工作副本根目录是 `E:\codex-xm\daodaorv`，不是示例仓库；旧文档中的 `E:\daodaorv` 只作为历史路径引用，执行命令前必须先确认 `pwd` / `Get-Location`。
- CRMEB 和其它开源项目只能作为参考，不是迁移目标，也不能替换叨叨房车现有架构。
- 当前项目已经进入“结果文档沉淀 + 真实环境验证”阶段，不再以堆叠过程性计划文档为主要产出。
- GitNexus 图谱用于辅助确认修改范围和跨端相关性；使用方法见 `docs/GitNexus代码图谱使用指南.md`。
- 四端职责固定：
  - `miniprogram`：用户侧真实业务锚点。
  - `backend`：统一状态机、接口、上传、seed、合同测试。
  - `admin-console`：审核、配置、调度、财务、运营、权限。
  - `mobile-admin`：取车、还车、自有车现场核验等现场履约动作。

## 2. 权威事实源

遇到需求、缺口、字段或状态争议时按这个顺序找证据：

1. 当前代码：小程序 `pages.json`、页面实现、后端路由、管理端路由、测试。
2. `docs/contract-sync.md`
3. `docs/项目现状总览.md`
4. `跨端共享业务定义.md`
5. `miniprogram/docs/小程序端API.md`
6. `docs/development-environment.md`
7. `docs/测试数据初始化与验收清单.md`
8. `docs/四端用户培训FAQ.md`

不要把已删除的历史 PRD、旧 README、旧测试计划或聊天记忆当作当前事实源。记忆只能提示你去查哪里，结论以当前文件和验证结果为准。

合同模板专项硬规则：以 [`docs/contract-sync.md`](contract-sync.md#2026-09-19-合同与协议统一-pdf-模板) 和项目现状总览的最新校正记录为唯一口径。所有电子签合同、用户协议和隐私协议必须引用系统管理中已发布的 PDF 模板；禁止新增或恢复 HTML 动态正文、`createHtmlContract`、`renderContract` 或旧模板编号（包括 `rental-v1`、`hosting-operation-v1`）。合同只传必要业务字段，验车事实必须留在统一验收单。历史文档中的旧方案只能作为迁移背景，不能作为实现依据。

## 3. 跨端边界

- `/api/v1/*`：小程序和用户侧共享接口。
- `/api/admin/v1/*`：PC 管理端接口。
- `/api/ops/v1/*`：移动管理端现场执行接口。
- 金额内部以“分”存储，对外接口展示“元”。
- PC 管理端支付审核归入“财务资金”语义，不要混成普通订单页功能。
- 移动管理端只承接现场动作，不承接支付审核、提现审核、内容配置、众筹审核、会员运营等 PC 管理职责。
- 页面装修当前统一由 PC 管理端 `/content/home` 管理，小程序通过 `GET /api/v1/content/pages/{pageKey}` 读取，当前 `pageKey` 包括 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`。

## 4. 开发纪律

- 不用 mock、假成功态、静态页面壳或本地算法伪装真实闭环。
- 新增或修改跨端能力时，同步考虑后端合同、前端接入、真实 API smoke、结果文档。
- 先补或运行能锁定行为的测试，再改共享边界。
- 清理/重构只清任务范围内文件，优先删除过期代码和重复逻辑，不引入无必要抽象。
- 当前项目尚未正式投入运营。最新需求替换旧设计时，若不存在真实线上数据、外部消费者或正式运营依赖，应直接删除旧接口、旧路由、旧字段、旧表结构、旧迁移逻辑和旧代码，不新增兼容别名、废弃入口、双写、隐式回退或补丁式适配。
- 直接删除前要核对四端调用方、共享类型、API 文档、测试、seed/fixture、数据库迁移和权限配置，并在同一批次完成清理与验证。数据库变更必须同步 schema、迁移、数据转换、测试和结果文档，不能只留下新 schema 或在业务代码中继续写入旧字段。
- 只有真实线上数据、已知外部调用方、第三方回调、不可回滚的正式运营记录或用户明确要求，才允许保留兼容层；兼容层必须记录保留原因、清理条件、目标版本和验证边界。确需保留历史数据时优先做一次性迁移，不能把旧业务实现继续留在主流程中。
- 不新增依赖，除非用户明确要求或现有工具无法合理完成任务。
- 不写明文 seed 密码、真实密钥、真实第三方凭据到文档或测试。
- 可见界面文案必须中文化，代码标识、接口名、枚举 code 和第三方专名可以保留英文。
- 修改代码、接口、路由、共享类型或测试前，先用 GitNexus `status` 确认图谱新鲜，再用 `query`、`context`、`impact --include-tests` 明确影响面；若图谱 stale，先重建。
- GitNexus 结果必须用真实代码和测试复核；关键词搜索可能混入相邻业务域，不允许只凭搜索摘要决定改动范围。
- 修改后若影响业务代码、API、路由、共享类型、测试或长期文档，交付前重新 `analyze` 并用 `detect-changes` / `status` 确认图谱已更新。

## 4.1 专业 Agent 选择与协作

每次新需求或修改开始前，先判断是否需要专业 Agent。默认由一个最匹配的主责 Agent 提供领域指导，Codex 负责把指导转成项目改动并独立验收。纯格式调整或单行文字修改可以记录为无需专业 Agent，但不能跳过对任务类型的判断。

### 选择口径

| 工作范围 | 主责 Agent | 常见协作 Agent |
| --- | --- | --- |
| 后端路由、服务、Prisma、数据库 | Backend Architect / Database Optimizer | API Tester、Security Architect |
| 小程序页面、微信 API、HBuilderX | WeChat Mini Program Developer / Frontend Developer | API Tester、Test Automation Engineer |
| PC 管理端 Vue 页面与交互 | Frontend Developer / UI Designer | Accessibility Auditor、API Tester |
| 移动管理端现场流程 | Mobile App Builder | UX Architect、Test Automation Engineer |
| 跨端契约、共享类型、状态机 | Software Architect | Backend Architect、Frontend Developer、API Tester |
| 认证、权限、支付、上传、敏感配置 | Security Architect | Identity & Access Engineer、Payments & Billing Engineer、Compliance Auditor |
| 测试、浏览器验收、回归 | Test Automation Engineer | Evidence Collector、Reality Checker |
| 性能、Docker、发布、运行环境 | DevOps Automator / SRE | Infrastructure Maintainer、Security Architect |
| 需求拆解、范围和验收标准 | Product Manager / Workflow Architect | Technical Writer、Test Automation Engineer |
| 契约和变更记录 | Technical Writer | 对应业务主责 Agent |

表中的名称是能力类别映射，实际调用时必须以当前环境真正可用的 Agency Agents 名称和能力为准；名称不一致时先记录映射，不得凭名称假设能力存在。

### 何时启用多个 Agent

满足以下任一条件时，必须评估多 Agent 并行参与同一个需求：

- 同时修改后端和一个或多个前端；
- 影响共享 API、数据库 schema、枚举、状态机或权限；
- 涉及认证、支付、隐私、上传、财务或生产配置；
- 需要同时完成实现、安全审查、浏览器验收或性能验证；
- 需求存在明显的业务、技术、体验或测试争议；
- 单一 Agent 无法覆盖完整风险面。

每个协作任务必须先写清：

```text
主责 Agent：
职责：
负责文件/模块：
输出：

协作 Agent：
职责：
负责文件/模块：
输出：

Codex：负责需求收敛、冲突处理、最终实现、集成验证和交付。
```

并行分析可以同时进行；同一文件不得由多个 Agent 无协调地同时修改。Agent 输出至少要包含事实、影响范围、推荐方案、风险边界和验证方式。意见冲突时，以真实代码、测试和契约文档为依据，由 Codex 整合；会改变需求范围、数据结构、外部接口或发布边界的冲突必须提交用户确认。

### 调用证据

交付报告必须记录实际调用的 Agent、各自职责、采纳或拒绝的关键结论及原因、验证结果和未覆盖边界。没有可用 Agent 时，必须说明能力缺口和降级方案，不得假称已完成专业调用。

## 5. 常见坑与固定处理口径

### 5.1 401 / token 过期

不要只删除 storage token。认证过期必须清理完整会话并通知运行中的 app/store。当前共享口径：

- `miniprogram/utils/auth-session.ts`
- `AUTH_EXPIRED_EVENT`
- `miniprogram/utils/request.ts`
- `miniprogram/App.vue`

### 5.2 `object null is not iterable`

优先在 API 边界归一化数组，避免 `v-for` 直接吃到 `null`。社区链路当前归一化口径在 `miniprogram/utils/community-normalize.ts`。

### 5.3 请求参数 `undefined`

小程序请求参数边界使用 `miniprogram/utils/request-data.ts`，递归移除 `undefined`，保留 `null`。不要在页面里散落临时过滤。

### 5.4 上传

评价、社区、支付凭证等上传要走真实 multipart 和 `Authorization: Bearer <token>`。已有共享上传逻辑时复用，不要直接复制 `uni.uploadFile` 分叉实现。

### 5.5 `ERR_CONNECTION_REFUSED 127.0.0.1:3001`

先查服务栈，不先改前端：

```powershell
npm run docker:up
docker compose ps
Invoke-RestMethod http://127.0.0.1:3001/ready
```

### 5.6 HBuilderX / Vue 模板结束标签错误

先检查具体报错行附近是否有编码损坏、`?/text>`、`?/view>` 之类异常闭合。不要扩大成全页面重写。

### 5.7 uview-plus 字体

微信小程序 WXSS 不接受本地 `@font-face` 文件路径。使用当前脚本链：

```powershell
npm --prefix miniprogram run postinstall
```

脚本会执行 `miniprogram/scripts/fix-uview-font.js` 并同步 `uni_modules/uview-plus`。

### 5.8 HBuilderX 开发日志 WebSocket

微信开发者工具里若出现 `closeSocket:fail ... code must be either 1000, or between 3000 and 4999. 1006 is neither`，先区分它和业务接口错误。`ws://*:8090/mp-weixin__*` 属于 HBuilderX/uni-app 开发日志通道，不是 `/api/v1`、`/api/admin/v1` 或 `/api/ops/v1` 业务接口。

小程序端当前通过以下脚本修补 HBuilderX 生成到 `miniprogram/unpackage/dist/dev/mp-weixin` 的开发期产物：

1. 把 `common/vendor.js` 里开发日志通道超时关闭码从微信不允许的 `1006` 改为允许的 `1000`。
2. 禁用 `common/vendor.js` 里可选的 `initRuntimeSocketService()` 启动调用，避免 8090 开发日志 socket 失败继续污染微信开发者工具。
3. 给 `common/vendor.js` 中 `instance.propsOptions` 解构、`normalizePropsOptions(...)` 递归返回值解构和 `_export_sfc` props 遍历增加空值防御，避免 HBuilderX 生成运行时在渲染层对 `null` 做数组解构或遍历后抛出 `object null is not iterable`。
4. 修补旧生成产物 `api/content.js` 中页面装修图片直接透传的问题，确保 `example.com` 占位图仍被归一化为本地静态图，并保留 `hosting` 装修 404 时的空装修兜底。
5. 修补旧生成产物 `pages/order/confirm.js` 和 `pages/order/pay.js` 中的订单确认/支付页逻辑：车辆和证件图片占位 URL 走本地兜底，支付金额以创建订单响应或订单详情中的后端应付金额为准。

```powershell
（已停用）npm --prefix miniprogram run patch:mp-weixin
```

如果在 HBuilderX GUI 中重新运行并覆盖了 `miniprogram/unpackage/dist/dev/mp-weixin`，需要在重新导入微信开发者工具前再执行一次上述脚本。源码侧仍以 `miniprogram/api/content.ts`、`miniprogram/utils/image-url.ts`、`miniprogram/utils/socket-close.ts`、`miniprogram/pages/order/confirm.vue` 和 `miniprogram/pages/order/pay.vue` 为准；脚本只负责把已生成但未刷新到最新源码逻辑的开发产物补齐。

当前移动管理端通过以下脚本修补并关闭 HBuilderX 生成产物中的开发期日志通道问题：

1. 把开发日志通道超时关闭码从微信不允许的 `1006` 改为允许的 `1000`。
2. 给 `mp-weixin/common/vendor.js` 中的 `instance.propsOptions` 访问、`normalizePropsOptions(...)` 递归返回值解构增加空值防御，避免工具链生成运行时在渲染层对 `null` 做数组解构后抛出 `object null is not iterable`。
3. 给 `mp-weixin/common/vendor.js` 中的开发日志转发参数增加数组防御，并清理 `mp-weixin/app.js` 里由旧 `App.vue` 生命周期日志生成的转发调用，避免日志通道失败时从 `app.js` 启动栈触发渲染层异常。
4. 禁用 `mp-weixin/common/vendor.js` 里可选的 `initRuntimeSocketService()` 启动调用。移动管理端业务链路不依赖这个 8090 开发日志 socket，禁用后微信开发者工具不应再出现 `开发模式下日志通道建立 socket 连接失败` 这组日志，也不会再由该通道引发渲染层 `object null is not iterable`。
5. 给生成运行时 `_export_sfc` 的 `props` 遍历增加数组与条目防御，避免 HBuilderX/插件传入 `null` 或异常 props 条目时在渲染层继续抛同一类可迭代错误。

```powershell
npm --prefix mobile-admin run dev
# 或在 HBuilderX 重新生成后单独执行
（已停用）node mobile-admin/scripts/patch-runtime-socket.mjs
```

如果直接在 HBuilderX GUI 中重新运行并覆盖了 `unpackage/dist/dev/mp-weixin`，需要在重新导入微信开发者工具前再执行一次上述脚本；脚本会同时处理 `common/vendor.js` 和 `app.js`。

页面渲染层若同时出现 `object null is not iterable`，先分两步排查：业务页列表数据仍按数组边界处理，确认 `mobile-admin` 的工作台、租赁执行和托管任务页把后端 `null` 列表归一化成空数组；若页面边界已经有回归覆盖，再检查 HBuilderX 重新生成后的 `vendor.js` 是否已经执行上述运行时补丁。

### 5.9 Windows 与中文路径

- 优先用 PowerShell `-LiteralPath`。
- `rg.exe` 如遇 `Access is denied`，换 PowerShell `Get-ChildItem` / `Select-String` / 直接读目标文件。
- 控制台乱码不等于文件损坏；需要时用 UTF-8 方式读文件验证。
- 读取中文文档时优先显式使用 `Get-Content -Encoding UTF8`，避免 PowerShell 控制台代码页把中文事实源显示成乱码后误判契约。
- HBuilderX 使用 `HBUILDERX_PATH` 指向 `HBuilderX.exe`；微信开发者工具使用 `WECHAT_DEVTOOLS_PATH` 指向安装目录下的 `cli.bat`，不要配置成 GUI `exe`。
- 从 MacBook 迁移过来的 `.env`、IDE 配置和快捷命令若含 `/Applications/...`、`/Users/...` 或旧仓库路径，先按 `docs/development-environment.md` 改成本机 Windows 11 路径后再运行桌面自动化。

## 6. 推荐验证命令

仓库级总闸门：

```powershell
npm run lint
npm run typecheck
npm test
```

环境检查：

```powershell
npm run doctor
npm run docker:up
docker compose ps
Invoke-RestMethod http://127.0.0.1:3001/ready
```

测试数据：

```powershell
npm run db:reset:test-data
```

分端常用验证：

```powershell
npm --prefix backend run typecheck
npm --prefix backend test
npm --prefix admin-console run typecheck
npm --prefix admin-console test
npm --prefix admin-console run test:e2e
npm --prefix mobile-admin test
npm --prefix miniprogram run test:contract
npm --prefix miniprogram run test:smoke
```

选择验证时按风险缩放：小改动跑 targeted test；跨端、状态机、权限、支付、数据清理、页面装修等改动要跑相关端验证，必要时跑总闸门。

## 7. 下一步开发优先级

当用户只说“继续推进”或“按建议继续”时，优先从当前结果文档中的下一步判断，而不是重新发散：

1. 真机与工具链复核：HBuilderX、微信开发者工具、真机权限和基础库行为。
2. 第三方渠道真实联调：支付、短信、订阅消息、客服、电子合同、地图。
3. 运营规则和报表数据治理：真实费率、审批策略、渠道配置、结算口径、审计报表。

若用户要求继续补 PC 管理端能力，优先关注长期线程里反复提到的运营成熟度模块：RBAC、优惠券、通知、会员、分享邀请、内容运营、客服反馈。执行时仍以当前代码和契约为准。

## 8. 输出与文档同步

自2026-09-17起，新增需求、优化方案、开发顺序和验收条件统一维护在[统一需求与开发计划](后续开发目标与执行计划.md)，保持原文件路径。不得再独立维护合作车辆、商城、验收单等完整规格副本。该文件第9章是本轮需求，第9.7节是各类车辆统一验收、A4打印和双模式签字的唯一需求定义；实际完成情况仍须验证后写入现状及契约文档。历史审计和外部方案只保留参考身份，已采纳事项归入统一需求。

完成任务后的报告要短，但必须包含：

- 改动文件。
- 解决了哪个真实问题。
- 跑了哪些验证，结果是什么。
- 哪些边界仍需人工真机、第三方或生产环境验证。

如果改动影响跨端契约或当前完成度，更新 `docs/contract-sync.md` 或 `docs/项目现状总览.md`。如果只影响培训口径，更新 `docs/四端用户培训FAQ.md`。不要新增长期过程文档来替代这些结果文档。

合同管理入口校正（2026-09-22）：唯一入口为“合同与协议中心”，模板/签署记录/电子签对接为内部页签；不能恢复独立重复配置或文本协议写入。当前实现及验收边界以contract-sync.md同日记录为准。

## 安全整改复发预防规则（2026-10-02）

- 安全审计必须从应用注册入口追踪到实际处理器；未注册旧代码列清理项，不当作已暴露生产漏洞。公告命中、可复现漏洞与实际资金转账分别记录。
- 验证码登录、注册和密码重置必须验证服务端一次性凭证；缺第三方配置时拒绝，不以默认账号或假成功兜底。
- 客户写接口必须测试跨账号请求；财务写接口必须测试状态、金额上限、幂等、并发和审计。客户端不得决定PAID或批准退款。
- 公共上传必须统一类型/魔数白名单，私有证据不得通过公开静态地址访问。
- 安全修复必须含真实HTTP负向测试；lint/typecheck和schema测试不能代替接口授权测试。
- 依赖升级先核验锁定版本及可触达条件；发布检查必须包含四端版本一致性和迁移后旧代码兼容性。
- 执行入口：`docs/superpowers/plans/2026-10-02-security-and-reliability-remediation.md`。本规则是后续验收要求，尚未新增自动化门禁。

### 幂等响应契约防回归（2026-10-02）

创建、并发重试、顺序重放必须返回同一契约的字段和状态。测试必须断言每个并发响应及明确的顺序重放，不依赖Promise.all数组中第一个响应恰好执行创建分支。带关联数据的原始数据库记录必须经过与首次创建相同的响应映射；不得通过降低断言或反复重跑CI掩盖竞态问题。

