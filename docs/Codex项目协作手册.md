# Codex 项目协作手册

更新日期：2026-12-26

本手册给 Codex、Claude 和其它 AI 编码工具使用。`AGENTS.md` 负责短规则，本文件负责把长期开发线程中已经验证过的项目经验沉淀成可执行口径。

## 1. 项目定位

- 工作副本可位于任意目录。先在当前工作副本的根目录或子目录打开终端，再执行 `git rev-parse --show-toplevel` 确认根目录，并从该根目录使用本文的相对路径。此命令不能从仓库外自动发现项目；若终端位于仓库外，先通过当前工作副本位置进入项目，不要照搬旧文档中的绝对路径。
- CRMEB 和其它开源项目只能作为参考，不是迁移目标，也不能替换叨叨房车现有架构。
- 当前项目已经进入“结果文档沉淀 + 真实环境验证”阶段，不再以堆叠过程性计划文档为主要产出。
- `codebase-index` 用于先收敛相关实现并复核索引状态；GitNexus 图谱可补充分析跨端影响，使用方法见 `docs/GitNexus代码图谱使用指南.md`。
- 四端职责固定：
  - `miniprogram`：用户侧真实业务锚点。
  - `backend`：统一状态机、接口、上传、seed、合同测试。
  - `admin-console`：审核、配置、调度、财务、运营、权限。
  - `mobile-admin`：取车、还车、自有车现场核验等现场履约动作。

## 2. 权威事实源

先确认当前工作树和用户已批准的范围，再按问题查阅[文档索引](文档索引.md)所列资料。只读取本次需要的部分。

| 要判断的问题 | 首查位置 | 如何核实 |
| --- | --- | --- |
| 产品目标、排除项、业务去留 | [统一需求与开发计划](后续开发目标与执行计划.md)的现行范围、[项目现状总览](项目现状总览.md) | 从小程序用户入口追到履约、财务等受影响端。区分已确认需求、当前实现和待验结果 |
| 设计和交互 | [共享样式](../shared/ui/direction-b.css)、[样式变量](../shared/ui/_direction-b-values.scss)、对应端组件和已确认的设计方案 | 核查简体中文、空态、加载、错误恢复、权限差异与实际操作截图 |
| 身份、资金、上传、敏感数据 | 本手册第 9 节、[跨端契约](contract-sync.md)及实际注册的处理器 | 追踪身份、租户、资源归属、状态变更和审计，使用隔离 HTTP 验证拒绝路径 |
| 字段、状态、单位和端间责任 | [共享业务定义](../跨端共享业务定义.md)、[跨端契约](contract-sync.md)、[小程序 API](../miniprogram/docs/小程序端API.md)及受影响端接口说明 | 对照路由、校验器、共享类型、调用方和契约测试，检查重试与异常响应 |
| 技术验证和真实业务验收 | [仓库规则](../AGENTS.md)、[本地环境与验证](development-environment.md)、[测试数据与验收清单](测试数据初始化与验收清单.md) | 由 `daodaorv-verify` 执行技术检查，`daodaorv-acceptance` 按身份核实业务结果。报告分别列出证据和缺口 |

现状以当前代码和可复核的运行结果为准。旧 PRD、聊天记忆、过往通过数字仅用于追溯。若实现与已确认需求不同，记录差异和影响，不把现状自动升级为需求。涉及业务规则、权限或资金决策的歧义仅暂停受影响部分。

合同模板专项硬规则：以 [`docs/contract-sync.md`](contract-sync.md#2026-09-19-合同与协议统一-pdf-模板) 和项目现状总览的最新校正记录为唯一口径。所有电子签合同、用户协议和隐私协议必须引用系统管理中已发布的 PDF 模板；禁止新增或恢复 HTML 动态正文、`createHtmlContract`、`renderContract` 或旧模板编号（包括 `rental-v1`、`hosting-operation-v1`）。合同只传必要业务字段，验车事实必须留在统一验收单。历史文档中的旧方案只能作为迁移背景，不能作为实现依据。

## 3. 跨端边界

- `/api/v1/*`：小程序和用户侧共享接口。
- `/api/admin/v1/*`：PC 管理端接口。
- `/api/ops/v1/*`：移动管理端现场执行接口。
- 逐字段核对金额单位。企业主单 `confirmedAmount` 与结算复核 `expectedTotalCents` 均按整数分提交。界面以元展示时只在显示层转换，不把展示值直接回传。
- PC 管理端支付审核归入“财务资金”语义，不要混成普通订单页功能。
- 移动管理端以现场履约为主。涉及财务、审核、配置和运营能力时，逐项核对管理端路由、权限和跨端契约，不默认沿用 PC 授权。
- 页面装修当前统一由 PC 管理端 `/content/home` 管理，小程序通过 `GET /api/v1/content/pages/{pageKey}` 读取，当前 `pageKey` 包括 `home`、`coupon_mall`、`membership`、`community`、`hosting`、`promotion_center`。

## 4. 开发纪律

- 不用 mock、假成功态、静态页面壳或本地算法伪装真实闭环。
- 新增或修改跨端能力时，同步考虑后端合同、前端接入、真实 API smoke、结果文档。
- 先补或运行能锁定行为的测试，再改共享边界。
- 清理/重构只清任务范围内文件，优先删除过期代码和重复逻辑，不引入无必要抽象。
- 旧实现的清理与兼容条件统一执行[仓库规则](../AGENTS.md)中的直接调整原则，先确认真实依赖、历史数据及回滚边界。
- 不新增依赖，除非用户明确要求或现有工具无法合理完成任务。
- 不写明文 seed 密码、真实密钥、真实第三方凭据到文档或测试。
- 可见界面文案必须中文化，代码标识、接口名、枚举 code 和第三方专名可以保留英文。
- 修改代码、接口、路由、共享类型或测试前，先用 `codebase-index` 的 `index_status` 确认索引就绪，再用 `codebase_context` 或 `codebase_edit_context` 收敛目标及直接调用关系；必要时以 GitNexus 图谱补充跨端影响分析。
- 索引和图谱结论必须用当前源码、测试和运行结果复核；关键词搜索可能混入相邻业务域，不允许仅凭摘要决定删除范围。
- 索引服务不可用时记录原因，用 Git 检索、直接调用方和相关测试补查，标清未覆盖范围。服务可用时，每次代码修改后调用 `codebase-index` 的 `index_codebase` 刷新，并再次用 `index_status` 复核当前分支和索引结果；若同时使用 GitNexus，再执行其 `analyze` 与 `detect-changes` / `status`。

## 4.1 专业 Agent 选择与协作

按[仓库规则](../AGENTS.md)确定是否需要专业 Agent。下表仅用于匹配当前可用能力。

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

### 协作交接

先确认唯一主责，再按独立成果安排协作。交接时记录目标、工作树与提交、允许改动的路径、范围外事项、依赖、预期结果和验证命令。独立评审只读检查交审版本。实际调用、采纳依据和验证边界随交付报告给出。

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

### 5.5 本地连接被拒绝

从仓库根运行 `npm.cmd run dev:status`。区分数据库连接或迁移失败、后端未启动、PC 未启动及客户端仍指向旧地址。按照[本地环境与验证](development-environment.md)核对本次地址和进程归属。隔离测试失败只排查本次编排器与临时库，不把请求转到开发服务。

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

HBuilderX 生成的 `unpackage/dist/dev/mp-weixin` 属于可再生构建产物，不作为业务源码或接口事实源。旧的 `patch:mp-weixin`、`patch-runtime-socket.mjs` 产物补丁流程已停用，不能再写入现行操作步骤；如果生成产物出现运行时异常，应先回到源码、依赖版本和 HBuilderX 编译日志定位，并用微信开发者工具或真机复核。

### 5.9 Windows 与中文路径

- 优先用 PowerShell `-LiteralPath`。
- `rg.exe` 如遇 `Access is denied`，换 PowerShell `Get-ChildItem` / `Select-String` / 直接读目标文件。
- 控制台乱码不等于文件损坏；需要时用 UTF-8 方式读文件验证。
- 读取中文文档时优先显式使用 `Get-Content -Encoding UTF8`，避免 PowerShell 控制台代码页把中文事实源显示成乱码后误判契约。
- HBuilderX 使用 `HBUILDERX_PATH` 指向 `HBuilderX.exe`；微信开发者工具使用 `WECHAT_DEVTOOLS_PATH` 指向安装目录下的 `cli.bat`，不要配置成 GUI `exe`。
- 从其他设备迁移过来的 `.env`、IDE 配置和快捷命令若含旧设备安装目录或旧仓库路径，先从当前工作副本内用 `git rev-parse --show-toplevel` 定位项目根目录，将项目路径改为基于该根目录的相对路径；HBuilderX、微信开发者工具等外部程序则通过各自环境变量指定本机安装位置，再运行桌面自动化。

## 6. 推荐验证命令

[本地环境与验证](development-environment.md)维护可执行命令和故障处理。交付必须遵循[仓库硬规则](../AGENTS.md)，包括 PC 构建。单项回归只能补充门禁。写入型测试由编排器创建并清理本次隔离库，不直接运行 PC E2E，不向开发库播种或重置数据。

## 7. 继续推进和故障处理

沿用本次已授权的事项、工作树和未完成验收项，先核对最新差异。CI 报错时定位失败检查对应的提交、步骤和首条有效错误，使用 `gh-fix-ci` 辅助诊断。区分代码缺陷、环境故障和未授权服务。在允许范围内复现、修复根因并重跑失败项和必要门禁。报告本地和远端各自的结果，禁止用重新运行掩盖偶发失败。发布、外部写入及真实第三方操作按授权边界执行。

## 8. 输出与文档同步

新增需求和验收条件统一维护在[统一需求与开发计划](后续开发目标与执行计划.md)。统一车辆验收、A4 打印和双模式签字查第 9.7 节及后续已确认变更。文档改动按根规则同步 `docs/modules/<module>/CHANGELOG.md`，不得另建长期重复规格。

完成任务后的报告要短，但必须包含：

- 改动文件。
- 解决了哪个真实问题。
- 跑了哪些验证，结果是什么。
- 哪些边界仍需人工真机、第三方或生产环境验证。

如果改动影响跨端契约或当前完成度，更新 `docs/contract-sync.md` 或 `docs/项目现状总览.md`。如果只影响培训口径，更新 `docs/四端用户培训FAQ.md`。不要新增长期过程文档来替代这些结果文档。

合同管理入口校正（2026-09-22）：唯一入口为“合同与协议中心”，模板/签署记录/电子签对接为内部页签；不能恢复独立重复配置或文本协议写入。当前实现及验收边界以contract-sync.md同日记录为准。

## 9. 安全边界与回归要求

客户端、第三方回调、文件和外部文本均属于不可信输入。以服务端校验的身份与资源权限决定读写范围。跨租户、跨账号、过期会话、重复回调等拒绝场景还应检查数据库、资金与审计是否符合契约。日志和截图脱敏，禁止暴露令牌、凭据及客户隐私。

- 安全审计必须从应用注册入口追踪到实际处理器；未注册旧代码列清理项，不当作已暴露生产漏洞。公告命中、可复现漏洞与实际资金转账分别记录。
- 验证码登录、注册和密码重置必须验证服务端一次性凭证；缺第三方配置时拒绝，不以默认账号或假成功兜底。
- 客户写接口必须测试跨账号请求；财务写接口必须测试状态、金额上限、幂等、并发和审计。客户端不得决定PAID或批准退款。
- 公共上传必须统一类型/魔数白名单，私有证据不得通过公开静态地址访问。
- 安全修复必须含真实HTTP负向测试；lint/typecheck和schema测试不能代替接口授权测试。
- 依赖升级先核验锁定版本及可触达条件；发布检查必须包含四端版本一致性和迁移后旧代码兼容性。
- [2026-10-02 整改计划](superpowers/plans/2026-10-02-security-and-reliability-remediation.md)仅作追溯。逐项核实实际覆盖，不能仅凭计划判定通过。

### 幂等响应契约防回归（2026-10-02）

创建、并发重试、顺序重放必须返回同一契约的字段和状态。测试必须断言每个并发响应及明确的顺序重放，不依赖Promise.all数组中第一个响应恰好执行创建分支。带关联数据的原始数据库记录必须经过与首次创建相同的响应映射；不得通过降低断言或反复重跑CI掩盖竞态问题。

