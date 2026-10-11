本页面向刚加入叨叨房车四端仓库的开发者，说明这套仓库里「文档怎么写、谁来写、改动如何被验证与被记录」。这里不是泛泛的写作指南，而是一套已经落地在 `AGENTS.md`、`docs/Codex项目协作手册.md`、`docs/文档索引.md` 等具体文件中的**协作契约**。理解它的目的很实际：当你提交一个需求时，必须知道该读哪些文件、该调哪些专业 Agent、该更新哪些结果文档、由谁最终验收。本页只聚焦"文档与 Agent 协作"这一层，不展开各业务域的细节。

## 一、协作体系的全景：短规则 + 长手册 + 结果文档

这套体系采用**分层治理**：最高层是极短的强制规则，中层是可执行的长手册，底层是逐模块的版本记录。三者互相引用，形成从"一句话原则"到"可验证证据"的完整链路。

`AGENTS.md` 和 `CLAUDE.md` 是两个平行的入口文件，都面向 AI 编码工具。`CLAUDE.md` 只保留最小规则集，核心是"四端契约必须同步""每个完成节点都需真实集成、测试与文档更新""只保留结果文档"。`AGENTS.md` 在此之上增加了完整的**专业 Agent 调用规则**，并额外定义了"未正式运营阶段的直接调整原则"——即项目尚未上线时，旧接口、旧字段、旧表结构应直接删除而非堆叠兼容补丁。这两个文件都要求改动前先阅读一组权威事实源文档，路径以 `README.md`、`docs/文档索引.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`docs/Codex项目协作手册.md` 等为准。

Sources: [AGENTS.md](AGENTS.md#L1-L35), [CLAUDE.md](CLAUDE.md#L1-L34), [AGENTS.md](AGENTS.md#L38-L44)

`docs/Codex项目协作手册.md` 是规则的可执行展开。它明确了自己的定位：`AGENTS.md` 负责短规则，手册负责把长期线程中已验证的经验沉淀成"可执行口径"。手册同时列出四个权威事实源层级和明确的事实源优先级顺序（当前代码 → `contract-sync.md` → `项目现状总览.md` → 跨端共享业务定义 → 小程序 API → 开发环境文档 → 测试数据清单 → 培训 FAQ），并强调"不要拿已删除的历史 PRD、旧 README 或聊天记忆当事实源"。`docs/文档索引.md` 则扮演**唯一导航入口**，把全部有效文档分层组织为"开发前必读""按工作类型查阅""口径规则"三块，并声明"文档只保留当前事实、契约、可执行操作和已确认的需求"。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L1-L11), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L19-L32), [docs/文档索引.md](docs/文档索引.md#L1-L3), [docs/文档索引.md](docs/文档索引.md#L15-L42)

下图展示这套体系的三个层次及各自职责。

```mermaid
graph TD
    A["AGENTS.md / CLAUDE.md<br/>短规则层：强制约束"] --> B["docs/Codex项目协作手册.md<br/>可执行口径层：怎么做"]
    B --> C["docs/contract-sync.md<br/>跨端契约事实"]
    B --> D["docs/项目现状总览.md<br/>实现与完成度事实"]
    B --> E["docs/modules/&lt;module&gt;/CHANGELOG.md<br/>逐模块版本记录"]
    C --> F["docs/文档索引.md<br/>唯一导航入口"]
    D --> F
    E --> F
    F --> G[".github/pull_request_template.md<br/>交付证据模板"]
```

## 二、权威事实源与"结果文档优先"原则

这套文档规范最核心的价值观是：**只沉淀结果，不堆积过程**。`README.md` 开篇即声明"仓库内只保留当前仍然有效的结果文档；历史过程性 PRD、测试计划、差距盘点和临时协作文档已从仓库移除"。`AGENTS.md` 进一步要求"临时规划笔记在完成前必须收敛回保留的结果文档集合中"。手册中也有对应条文：不得新建同主题的过程文档来替代结果文档。

Sources: [README.md](README.md#L5), [AGENTS.md](AGENTS.md#L34), [docs/文档索引.md](docs/文档索引.md#L41)

遇到字段、状态或需求争议时，协作手册规定了**事实源优先级链**：第一优先级是当前真实代码（小程序 `pages.json`、页面实现、后端路由、管理端路由、测试），其后依次是 `docs/contract-sync.md`、`docs/项目现状总览.md`、`跨端共享业务定义.md`，再到小程序 API、开发环境、测试数据清单与培训 FAQ。这条优先级链的关键含义是：**代码与测试永远高于记忆和旧文档**。手册明确写道"记忆只能提示你去查哪里，结论以当前文件和验证结果为准"。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L21-L32)

下表汇总了四类核心文档各自的职责与更新触发条件，便于初学者快速判断"这个改动该写进哪个文件"。

| 文档 | 定位 | 何时必须更新 |
| --- | --- | --- |
| `AGENTS.md` / `CLAUDE.md` | 短强制规则层 | 协作规范或项目级入口规则调整时 |
| `docs/Codex项目协作手册.md` | 可执行口径层 | 已验证的长期经验、口径规则变化时 |
| `docs/contract-sync.md` | 跨端接口/状态/金额事实 | 改动跨端契约或完成度时 |
| `docs/项目现状总览.md` | 当前实现与未完成项 | 影响实现完成度时 |
| `docs/modules/<module>/CHANGELOG.md` | 逐模块版本变动记录 | 每次交付批次都必须新增或更新一条 |
| `docs/四端用户培训FAQ.md` | 培训口径 | 仅影响培训口径时 |

Sources: [README.md](README.md#L7-L24), [docs/文档索引.md](docs/文档索引.md#L15-L42), [AGENTS.md](AGENTS.md#L32-L34)

## 三、Agent 分工的调用规则

`AGENTS.md` 里"专业 Agent 调用规则"这一节是整套分工机制的骨架。它的第一条要求是：**每个新需求、缺陷修复、重构或配置变更开始前，必须选择最适合的专业 Agent 并说明选择理由**；只有纯格式或单行文字调整可以记录为"无需专业 Agent"。默认模式是"一个主责专业 Agent + Codex 最终整合与验收"——主责 Agent 负责领域分析、影响范围、方案、风险和验证建议，Codex 负责需求收敛、代码整合、冲突处理、测试与最终交付。

Sources: [AGENTS.md](AGENTS.md#L5-L8)

分工的另一半是**多 Agent 并行判断**。当需求同时涉及后端、数据库、共享契约、多个前端、权限、支付、上传、认证、财务、性能或发布边界时，必须评估是否启用多个专业 Agent 并行参与同一个需求，而不是交给单一 Agent。多 Agent 协作开始前必须明确主责 Agent、协作 Agent、各自职责、文件/模块归属、依赖关系和输出物。关键约束是：**并行分析可以同时进行，但代码修改必须划分文件或模块归属，避免多个 Agent 同时覆盖同一文件**。

Sources: [AGENTS.md](AGENTS.md#L9-L10)

当 Agent 意见冲突时，处理流程有明确规定：先用真实代码、测试、契约文档和运行结果核对，再由 Codex 形成整合方案；**若冲突会改变需求范围、数据结构、外部接口或发布边界，必须暂停受影响实现并提交用户确认**。同时，如果当前环境没有所需的专业 Agent，必须报告能力缺口、降级方案和未覆盖风险，"不得假称已经调用"。

Sources: [AGENTS.md](AGENTS.md#L13-L14)

下表把手册中的选择口径整理为速查表。手册强调表中名称是**能力类别映射**，实际调用必须以当前环境真正可用的 Agency Agents 名称为准，名称不一致时先记录映射，不得凭名称假设能力存在。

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

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L68-L81)

## 四、协作任务的声明格式与调用证据

为了让多 Agent 协作不失控，手册与 `AGENTS.md` 统一定义了**任务声明模板**：每个协作任务开始前必须先写清主责 Agent、职责、负责文件/模块、输出，以及协作 Agent 的对应字段，最后显式声明"Codex 负责需求收敛、冲突处理、最终实现、集成验证和交付"。这个模板的作用是把"谁负责哪些文件"提前固化，避免同一文件被多个 Agent 无协调地同时修改。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L94-L110), [AGENTS.md](AGENTS.md#L10)

Agent 的输出也有统一的信息完备性要求。`AGENTS.md` 规定每个 Agent 的输出必须包含**事实判断、影响范围、推荐方案、涉及文件或模块、风险与兼容边界、验证方式和未确认事项**，且"不能把未经验证的推断当作项目事实"。手册的表述是"Agent 输出至少要包含事实、影响范围、推荐方案、风险边界和验证方式"。

Sources: [AGENTS.md](AGENTS.md#L12), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L110)

最后一环是**调用证据**——这项要求直接约束交付报告。交付报告必须记录实际调用的 Agent、各自职责、采纳或拒绝的关键结论及原因、验证结果和未覆盖边界。`AGENTS.md` 强调"专业 Agent 提供指导，不替代 Codex 的独立验收"，因此即便有 Agent 参与，Codex 仍要独立跑验证。

Sources: [AGENTS.md](AGENTS.md#L15), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L112-L114)

下图展示从需求到交付的 Agent 协作时序。

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as Codex
    participant A1 as 主责 Agent
    participant A2 as 协作 Agent
    U->>C: 提出需求/缺陷/重构
    C->>C: 判断任务类型与影响面
    C->>A1: 明确职责与文件归属
    C->>A2: 并行分析（如满足多 Agent 条件）
    A1-->>C: 事实/影响/方案/风险/验证
    A2-->>C: 事实/影响/方案/风险/验证
    C->>C: 用代码与测试核对，整合冲突
    alt 冲突改变范围/数据结构/接口/发布边界
        C->>U: 暂停受影响实现，请求确认
    end
    C->>C: 实现、集成、跑验证、更新文档
    C-->>U: 交付报告（含调用证据）
```

## 五、模块版本记录：每次交付的强制动作

文档规范中最"硬"的一条要求是：**每次文档更新都必须新增或更新一条模块级版本记录**，路径为 `docs/modules/<module>/CHANGELOG.md`。`AGENTS.md` 规定"一个交付批次可以用一条记录，但必须写明版本号、日期、变更文档、代码/schema/API 变更、验证证据和兼容边界"。这使每个模块都有独立的、可追溯的版本历史，而不是把所有变动混进一个总文档。

Sources: [AGENTS.md](AGENTS.md#L33), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L258-L269)

以统一接待模块为例，其 `CHANGELOG.md` 开头明确声明"本文只记录已经进入代码、迁移、契约或正式项目文档的变动。规划中的微信、支付宝真实渠道接入不提前记为已交付"。每一条版本记录（如 `v0.4.1-attention-decoupling`）都遵循固定结构：变动内容、数据库/API 变更、同步文档、验证与边界、回滚。其中"验证结果"部分甚至会记录"本机无可用 PostgreSQL 测试服务，数据库契约通过 PR CI 执行，不把 mock 事务测试当作真实数据库验收"这类明确边界，避免把未验证项粉饰为已完成。

Sources: [docs/modules/unified-reception/CHANGELOG.md](docs/modules/unified-reception/CHANGELOG.md#L1-L12), [docs/modules/unified-reception/CHANGELOG.md](docs/modules/unified-reception/CHANGELOG.md#L20-L22)

商城模块的记录同样遵循"版本号 + 类型后缀 + 日期"的命名（如 `V0.62-sell-application-images — 2026-10-02`），并在正文中以"小程序 / Backend-API / 验证 / 边界 / 回滚"的结构逐项说明。值得初学者注意的是，这些记录会诚实标注"未发布""真机验证仍待执行""不代表实际过户或资金到账"等状态，这正是"只记录真实证据、不提前声称已交付"原则的体现。

Sources: [docs/modules/mall/CHANGELOG.md](docs/modules/mall/CHANGELOG.md#L11-L17), [docs/modules/mall/CHANGELOG.md](docs/modules/mall/CHANGELOG.md#L27-L33)

| 模块 | 版本记录路径 | 记录粒度示例 |
| --- | --- | --- |
| 版本管理 | `docs/modules/version-management/CHANGELOG.md` | 统一产品版本号与三端发布标识 |
| 房车商城 | `docs/modules/mall/CHANGELOG.md` | 每个交付节点一条（图片上传、交付凭证等） |
| 统一接待 | `docs/modules/unified-reception/CHANGELOG.md` | 每条含数据库/API/验证/回滚 |
| 优惠券 | `docs/modules/coupons/CHANGELOG.md` | 领取库存并发控制等契约变动 |

Sources: [docs/文档索引.md](docs/文档索引.md#L5-L13), [docs/modules/version-management/CHANGELOG.md](docs/modules/version-management/CHANGELOG.md#L1-L11)

## 六、验证门禁与交付报告格式

文档与协作规范并不止于"写文档"，它把**验证**当作交付的前置条件。`AGENTS.md` 与 `README.md` 都把根级 `npm run lint`、`npm run typecheck`、`npm test` 定为默认验证基线。`docs/Codex项目协作手册.md` 进一步按风险缩放验证：小改动跑定向测试，跨端、状态机、权限、支付、数据清理、页面装修等改动要跑相关端验证，必要时跑总闸门。分端验证命令也已列明，例如 `npm --prefix backend test`、`npm --prefix admin-console run test:e2e`、`npm --prefix miniprogram run test:contract` 等。

Sources: [AGENTS.md](AGENTS.md#L46-L55), [README.md](README.md#L26-L35), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L208-L246)

这些命令并非口头约定，而是由 CI 强制执行。`.github/workflows/quality-gate.yml` 在拉取请求和 `main` 推送时启动隔离 PostgreSQL，依次执行静态检查、后端迁移与测试、管理端测试与构建、真实 API 冒烟、移动端与小程序测试、H5 构建，并把全部日志与覆盖率归档为 `quality-evidence-<sha>` 构件。这解释了为什么模块 CHANGELOG 里能把"由 PR CI 执行"作为可核验的验证证据。

Sources: [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L1-L43), [.github/workflows/quality-gate.yml](.github/workflows/quality-gate.yml#L64-L137)

交付报告本身的格式也被规范。手册要求报告"短，但必须包含"四项：改动文件、解决了哪个真实问题、跑了哪些验证及结果、仍需人工/真机/第三方/生产环境验证的边界。`docs/文档索引.md` 的口径规则补充："需求未完成前不得写入'已实现'或'已上线'；外部凭证、真机、微信开发者工具和生产环境验证必须单独标注"。这一系列约束共同保证了仓库文档中不会出现过度承诺。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L262-L269), [docs/文档索引.md](docs/文档索引.md#L37-L42)

这些要求最终落到 PR 层面，由 `.github/pull_request_template.md` 固化为三个板块：变更内容（业务目标及涉及端、金额/权限/状态/快照影响、schema/migration 及数据转换）、验证证据（源码版本和命令、自动化及浏览器/真机结果、未验证事项及第三方边界）、文档与回滚（结果文档及模块 CHANGELOG 版本、历史依赖和兼容保留原因、回滚步骤及数据恢复边界）。提交者只需填写模板即可自然满足前述规范。

Sources: [.github/pull_request_template.md](.github/pull_request_template.md#L1-L18)

## 七、给初学者的实操清单

综合以上规范，一个符合协作要求的改动通常遵循固定流程。第一步，读权威事实源：先看 `AGENTS.md`、`README.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`，并确认 `pwd` 指向正确的 Windows 11 工作副本。第二步，判断任务类型并选定主责 Agent，必要时评估多 Agent 并行。第三步，用 GitNexus 图谱辅助确认修改范围（手册要求修改前先 `status` 确认图谱新鲜，再用 `query`/`context`/`impact --include-tests` 明确影响面），但结论须用真实代码和测试复核。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L7-L11), [docs/GitNexus代码图谱使用指南.md](docs/GitNexus代码图谱使用指南.md#L165-L188)

第四步，改动完成后跑分级验证，并按需更新 `docs/contract-sync.md` 或 `docs/项目现状总览.md`（若影响跨端契约或完成度）、`docs/四端用户培训FAQ.md`（若只影响培训口径）。第五步，在对应 `docs/modules/<module>/CHANGELOG.md` 新增版本记录，写明版本、日期、变更、验证证据与回滚。第六步，按 PR 模板提交，报告须含改动文件、真实问题、验证结果和未覆盖边界。

Sources: [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L258-L269), [AGENTS.md](AGENTS.md#L32-L34)

下图概括这条从需求到交付的完整路径。

```mermaid
flowchart TD
    S[收到需求/缺陷] --> R[读权威事实源文档]
    R --> A{判断任务类型}
    A -->|单一领域| M1[选主责 Agent]
    A -->|跨域/多端| M2[评估多 Agent 并行 + 划分文件归属]
    M1 --> G[GitNexus 确认影响面并用代码复核]
    M2 --> G
    G --> I[实现改动]
    I --> V[按风险分级跑验证]
    V --> D{是否影响跨端契约/完成度?}
    D -->|是| U1[更新 contract-sync / 现状总览]
    D -->|否| C
    U1 --> C[更新模块 CHANGELOG]
    C --> P[按 PR 模板提交交付报告]
```

这套规范的最终目标只有一个：**让每一位协作者（无论是人还是 AI Agent）都能用同一套事实源、同一套证据标准和同一套记录格式工作**，从而使四端契约始终保持同步、可追溯、可验证。

Sources: [AGENTS.md](AGENTS.md#L28-L35), [docs/Codex项目协作手册.md](docs/Codex项目协作手册.md#L5)

## 延伸阅读

建议按目录顺序继续阅读工程实践相关页面：[测试策略与契约测试](23-ce-shi-ce-lue-yu-qi-yue-ce-shi) 了解验证体系如何落地，[CI/CD 与生产发布流程](25-ci-cd-yu-sheng-chan-fa-bu-liu-cheng) 了解发布门禁，[Docker 化与本地可复现性](24-docker-hua-yu-ben-di-ke-fu-xian-xing) 了解本地复现环境。若想先建立整体认知，可回到 [项目总览](1-xiang-mu-zong-lan) 与 [四端职责与接口边界](5-si-duan-zhi-ze-yu-jie-kou-bian-jie)。