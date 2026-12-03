# 统一接待模块版本变动记录

## v2026.12.01-ui-direction-b-batch14 · 2026-12-01

- 按已确认的第十四批线框收口 PC 与移动管理端的统一接待和渠道设置，使用方向 B 的暖白底、白卡片、旅途蓝结构色和活力橙主操作。
- PC 渠道列表「刷新」「新增应用」保持描边，「查看设置」保持链接。抽屉页脚仅「保存配置」实心，验证和启停为次要操作。
- PC 接待保留三栏，选中会话和出站气泡改用旅途蓝。中栏回复实心，「关闭会话」为危险描边。右栏「确认需求」实心，「保存」描边。
- 移动端「接待渠道设置」「统一接待」顶栏用旅途蓝白字，表单及会话列表和详情继续使用现有页面。
- 渠道列表「新增渠道应用」实心，「刷新渠道」描边。页内表单「保存配置」实心，「取消」描边。会话列表「查询会话」实心。详情回复实心，「关闭会话」为次要操作，咨询区「保存咨询需求」实心。
- 「平台」用词及各端既有状态、类型、来源和按钮文案按源码保留。沿用现有 API、数据库结构、权限及渠道验证、启停、真机收件、回复、关单和咨询需求规则。密钥字段留在原有抽屉或页内表单，未写入密钥或令牌取值。
- 本批更新统一接待和移动管理端模块 CHANGELOG。验证命令、退出码及定向测试结果记录在第十四批仓外交付说明。移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `dc2333dea86b3ed49182a59d8b4002276d770547`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## v2026.11.30-remove-legacy-compat · 2026-11-30

- 文档：`docs/contract-sync.md`、`docs/github-actions-baota-deployment.md`、`docs/modules/unified-reception/V0.3-WECHAT-PROBE.md`。
- 微信原生回调要求渠道账号参数，入站消息绑定该渠道，管理员回复使用绑定渠道的凭据。小程序公开配置缺少账号时返回入口不可用。PC 和移动管理端仅按原生模式显示微信外发。
- 新迁移将关联匹配微信原生渠道的旧会话转为原生模式，删除其余无效旧会话，并约束现行接待模式。
- 验证：PC 接待相关单测通过；后端定向套件 69 项通过，在隔离 MySQL 库验证新迁移和精确清理。移动管理端需在 HBuilderX 中人工编译验证。
- 兼容与回滚：清除开发阶段遗留兼容层，历史数据无需向下兼容。代码回滚点为 `0db286c15a05584621f0115bd56dc382c9b803ab`。数据库中已删除的行只能从迁移前备份恢复。

## 2026-11-29 · v2026.11.29-w4-share-reception · 渠道设置复核

- PC 渠道设置保留一份路由注册，沿用原路径及 `content.reception_channels.view` 权限；微信、支付宝、抖音渠道配置继续保留。
- 本记录同步验证失败契约：无效客服电话验证失败时，配置保持待验证且未启用。接待 API 和数据库结构沿用现有版本。
- 验证：隔离 MySQL 的渠道契约通过 8 项，两份管理会话测试共通过 6 项；PC 路由单测通过 4 项，PC 构建通过；隔离浏览器完成渠道创建、验证、启用和停用。
- 回滚点为 `87362b49d6e06cf2ba2257a5200610f77a7464ee`，保留渠道配置和接待数据。真实三方联调和真机收件需单独验收。

## v2026.11.27-demo-rental-status · 2026-11-27

微信门店员工查看统一接待演示订单时显示「状态待核查」。演示数据新建和更新现在均写入租赁契约的待支付状态 `pending`，实付仍为 0 元。同步种子专项断言，微信真实接口烟测检查列表状态属于共享租赁契约。影响范围为开发与测试 seed，无数据库结构或 API 变更。回滚范围为该演示订单 seed 及其断言。

本文只记录统一接待模块已经进入代码、迁移、契约或正式项目文档的变动。规划中的微信、支付宝真实渠道接入不提前记为已交付。

## 2026-11-23 · v2026.11.23-reception-channels

PC 从「内容与社区 → 统一接待 → 渠道设置」选择平台并登记应用。测试和生产分别建档。查看、编辑和启停分别授予 `content.reception_channels.view`、`content.reception_channels.edit`、`content.reception_channels.activate`。客服接待继续使用 `content.customer_service.manage`。

| 参数 | 填写与使用 |
|---|---|
| 应用标识、显示名、环境 | 填目标小程序的真实 AppID。显示名用于区分渠道应用。应用标识和环境保存后固定。 |
| 客户入口名称、客服热线、营业时间、暂停提示 | 小程序读取对应应用的公开配置。电话模式需填写有效号码，营业时间应包含时区。 |
| 微信原生客服 | 填 AppSecret 或引用同 AppID 的登录凭据，另填与微信后台相同的回调 Token。保存后复制回调地址，在微信公众平台选择 JSON 明文文本。部署端须配置 `PUBLIC_BASE_URL` 和 `RECEPTION_CREDENTIAL_KEY`，后者为 Base64 编码的 32 字节随机密钥，需独立保管和备份。 |
| 小程序内咨询 | 微信、支付宝、抖音可使用本项目的登录账号、会话和消息接口。客户在小程序查看回复。开通前需验证目标应用的登录和客户端审核条件。 |
| 平台工作台接待 | 登记已开通的产品和绑定账号，由平台工作台处理。支付宝、抖音原生对外收发权限待各应用实际核实。 |

三平台统一回复时，各自登记应用并选择「小程序内咨询」。坐席在统一接待处理，客户在原应用的「我的咨询」查看回复。选择「平台工作台接待」会改变坐席的处理位置。支付宝智能客服填写企业编码（tntInstId）及聊天窗编码（scene），启用后用于客户端客服组件。抖音 IM 模式填写已绑定的公开客服主管抖音号，客户端通过平台按钮打开对应客服。平台工作台的会话不会自动同步到本系统。

接待工作台按会话的原始入口和回复方式派发。商城销售跟进保留车源标识，站内咨询保留经校验的车辆或订单上下文。微信平台受理、真机收件分别记录。配置保存、验证及启停有独立状态；修改配置后需重新验证和启用。凭据只写，读取和审计返回脱敏信息。

- 数据和契约变更见 `20261123000100_reception_channels`、`/api/admin/v1/reception-channels`、`/api/v1/reception` 和 `docs/contract-sync.md`。旧会话保留，来源不明时限制回复。
- 回退时先停用对应渠道的外发和客户端入口，保留会话、消息、审计及配置数据。回调切换、正式数据库迁移和部署需单独执行。
- 本次依次执行根目录 lint、typecheck、PC 构建与 npm test，全部通过。后端 1065 项通过、4 项跳过，PC 单测 895 项通过，浏览器 31 项通过。渠道契约覆盖三端站内收发、微信模拟平台回调和出站、支付宝及抖音工作台参数的启停。浏览器验证了支付宝应用建档、验证、启用、停用。小程序需在 HBuilderX 中人工编译验证。三平台的生产授权、微信有效回复窗口以及真机收件需逐应用验收。
- 支付宝开发环境收发验收（2026-11-23）：已登录的支付宝模拟器通过「我的咨询」发起 `1123-A`，PC 统一接待显示对应咨询。坐席通过管理端回复接口发送一条站内回复，模拟器在原会话显示「客服」及完整回复。另以已登录坐席在 PC 工作台点击「发送站内回复」，页面显示第二条验收回复，支付宝模拟器也显示了相同正文。验证范围为本地开发库、测试渠道和已登录客户。支付宝真机及平台原生客服仍待分别验收。

- 2026-11-23 在本地 PC「渠道设置」为抖音模拟器实际使用的 AppID `tt3637408aa845896e01` 创建测试配置，验证后启用小程序内咨询。抖音模拟器通过 `tt.request` 获取入口返回 HTTP 200、`available: true`、`mode: inbox`。微信测试应用公开入口也返回 `available: true`、`mode: inbox`。抖音客户登录后的消息收发及双端真机送达仍待验证。该配置可在同一页面按应用停用。

- 2026-11-23 按用户决定暂缓抖音客户登录后的端到端验收。当前 `/v1/auth/douyin-login` 在非测试环境固定返回 503，测试分支仅签发固定测试账号会话；短信验证码尚未正式配置。恢复条件为真实抖音授权码可换取当前用户身份并签发业务会话。届时复验「发起咨询 → PC 坐席回复 → 抖音原会话收件」。

- 本次交付按用户确认采用本地自动化和模拟器验收。三平台真机收件、分享卡片及链接落地、海报扫码均延期，抖音登录后的端到端验收另行补测。

## 2026-10-13 · v2026.10.13-v02-evidence-fold

- 版本/日期：`2026.10.13-v02-evidence-fold-v1`，2026-10-13。
- 变更文件：本 CHANGELOG、`docs/项目现状总览.md`、`docs/项目治理基线与清理计划.md`、`docs/项目分域盘点-2026-10-11.md`；删除重复阶段说明 `docs/modules/unified-reception/V0.2-PC-INBOX.md`，`docs/contract-sync.md` 未改。
- 代码/schema/API：无变更；本批只将 V0.2 交付说明的历史证据完整承接到下方“V0.2 原始交付证据”，现行接口与渠道语义以 `docs/contract-sync.md` 和实际源码为准。
- 验证：逐段对照 V0.2 原文的页面/API 表、历史聚合类型、关系图、隔离库与各层测试、浏览器操作、模拟边界、回滚及下一阶段建议；精确检索仓内直接引用并检查相对链接，执行 `git diff --check`。未重跑历史测试、浏览器或真机验收。
- 兼容与回滚：历史数字和 `daodao_test` 仅表示 2026-09-25 当时的验证，不是当前测试指令；当前写入型测试须使用新建的 `daodao_test_run_*` 临时库。原文受 Git 跟踪，可从删除前版本恢复；若回退文档归并，须同时恢复源文件、原引用和本版本记录，不改业务或数据。

## 2026-10-13 · v2026.10.13-wechat-probe-history-status-note

- 变更文档：`docs/modules/unified-reception/V0.3-WECHAT-PROBE.md`、本 CHANGELOG；代码、schema、API、运行数据未改。
- 状态勘误：V0.3 文档中的“真机待验”明确为 2026-09-25 当时状态；后续 V0.4 文档记录用户已确认 V0.3 双向真机收发。本批只核对文档记录，不独立重演真机或企微手机验收。
- 验证与回滚：核对 V0.3/V0.4 记录及引用；回滚仅恢复本批文字，不得把历史状态当作当前验收结论。

## v0.4.1-attention-decoupling - 2026-09-28

- 从微信 adapter 提取通用文本入站事务到 `conversation-inbound.ts`，提交后生成 `ReceptionInboundNotice` 并进入 `operator-attention.ts`；微信不再引用 WeCom notifier。
- WeCom 消费渠道无关 notice，集中映射微信/W、支付宝/A、抖音/D、网页/B，未知渠道使用通用名称/C；未来渠道无需复制通知逻辑。本轮不接入新的真实客户渠道。
- 保持微信锁、去重、落库、回调返回、best-effort 通知及环境变量不变；Web polling 没有修改。没有 API/schema/migration 变更。
- 更新 `V0.4-AMBIENT-RECEPTION.md`、定向测试入口和 CI 路径。增加非微信 Attention→WeCom 测试、异常隔离与微信 Attention 调用次数断言，保留真实 PostgreSQL 失败不回滚契约。
- 本地后端 17 项测试和 TypeScript 检查通过；真实 PostgreSQL 契约与前端回归由现有 PR #5 CI 执行，具体结果记录在 PR。未操作生产、未合并。
- 回滚：回退本次代码提交恢复 v0.4.0 直接通知结构；无需变动数据库、微信凭据和 Webhook 配置。手机双场景仍待授权部署后验收。

## v0.4.0-ambient - 2026-09-27

- 入站事务成功提交后，使用新增可选私有变量 `WECOM_RECEPTION_BOT_WEBHOOK_URL` 异步通知企微群机器人；失败不影响回调与落库，复用现有去重结果避免重放重复通知。
- PC 接待支持 `?conversation=<id>` 直达，复用现有列表/详情 API 自动轮询，后台降频、失败退避、卸载取消、保护草稿和阅读位置。不新增同步 API，不把快照读取称为后端增量查询。
- 更新 `backend/.env.example`、开发 Compose、接待 CI 测试入口；新增结果文档 `V0.4-AMBIENT-RECEPTION.md`，记录配置、平台依据、通知与轮询边界、部署和验收步骤。
- 不改 Prisma/schema/migration、订单、支付、小程序；不引入 AI、队列、SSE/WebSocket、浏览器通知或声音。
- 本地验证：PC 相关 17 项测试（含 5 项真实 Vue 挂载测试）、前后端 TypeScript 检查、PC Vite production build 通过；后端通知测试 11 项（含 4 秒超时、callback 不等待通知及去重/回滚隔离）。`git diff --check` 通过。构建仍提示既有大 chunk；依赖安装报告既有安全告警，未扩大范围升级。
- 本机无可用 PostgreSQL 测试服务，数据库契约通过 PR CI 的隔离 PostgreSQL 执行，结果随 PR 检查记录；不把 mock 事务测试当作真实数据库验收。首次借用旧分支依赖导致缺包/Prisma 类型不一致，已改为独立 backend `npm ci` 和 Prisma generate，随后类型检查通过。
- 真实企微手机 A/B 场景尚未验收。无生产变更，无合并。
- 回滚：私有 webhook 留空可关闭提醒（需按授权流程使环境生效）；回退本版前后端关闭自动同步。无数据库回滚。既有微信凭据与回调配置无需变动。

## v0.3.3-probe - 2026-09-25

- 后端回调同时注册完整 `/api/integrations/wechat/customer-message` 与现有公网代理去前缀后的 `/integrations/wechat/customer-message`，并测试两者的签名挑战及文本入站；可沿用现网 `/api/` 代理，不再把手工安装 Nginx 精确 location 作为上线前提。
- `deploy/nginx-routes.conf` 的精确 location 留作后续可选配置；未安装时现有代理仍可转发。实际公网挑战、平台提交和真机收发仍未验收。

## v0.3.2-probe - 2026-09-25

- 同一小程序 AppID 的出站客服消息优先使用专用 `WECHAT_CUSTOMER_APP_SECRET`，未设置时复用既有 `WECHAT_MINIPROGRAM_APP_SECRET`；不重置、不复制密钥到仓库。部署前仍须确认两处 AppID 对应同一小程序。
- 数据库契约测试改为只配置既有密钥变量，并断言获取 access token 时实际使用该变量。此测试不代表生产环境已有该密钥或真实发送成功。

## v0.3.1-probe - 2026-09-25

- 依据已登录小程序后台截图，确认 AppID 与仓库一致，消息推送配置表单可打开、尚未提交；页面默认 XML，当前探针要求 JSON 明文。只读观察不代表消息推送已启用。
- 为微信回调新增 Nginx 精确路由，保留 `/api/integrations/wechat/customer-message` 完整路径，并加入发布 CI 静态回归检查。
- 现有发布流程仅从 `main` 自动部署，且 Nginx include 不随应用发布包自动安装。分支代码与路由未部署，未配置微信后台，不得把计划地址当作已可填写地址。
- 真机验收仍需：受控部署后核验公网签名挑战、平台配置变更影响、微信小程序产物与双向真机消息。没有读取或重置 AppSecret。

## v0.3.0-probe - 2026-09-25

### 版本定位

单一微信小程序文本客服消息探针。代码与数据库契约进入 feature branch，真实微信真机闭环尚未验收，因此仍为 probe 状态。

### 变动

- 新增微信客服消息 GET 验证与 POST 文本接收，签名校验、OpenID 映射、开放会话复用及平台 `MsgId` 幂等。
- 现有后台回复 API 对 `wechat` 来源调用微信客服文本接口，记录 `pending / sent / failed`；接口受理不等同真机送达。
- `ConversationMessage` 新增可空 `externalMessageId`、`sendStatus`；migration 为 `20260925150000_wechat_customer_message_probe`。没有增加客服模型，也没有修改订单或支付。
- 微信小程序帮助页“在线客服”改为原生客服入口；PC 页面仅调整真实微信与模拟来源的回复提示和发送状态显示。
- 环境变量示例补充三个微信客服探针配置；密钥不进入仓库。

### 本版本同步文档

- `docs/modules/unified-reception/V0.3-WECHAT-PROBE.md`
- `docs/modules/unified-reception/CHANGELOG.md`
- `docs/contract-sync.md`

### 验证与边界

- 隔离 PostgreSQL 实际应用 121 个 migration，微信与原会话数据库契约 8 项通过，后端和 PC 类型检查、PC 构建通过；小程序既有 UI 测试 137 项通过。
- 本机 uni CLI 返回成功但只生成 H5 产物，未生成 `.wxml`，不能据此认定微信小程序构建通过；需 HBuilderX/微信开发者工具复验。
- 真机尚未验证。当前只确认小程序 AppID；缺 AppSecret、消息推送 Token/权限、公网回调与开发者工具配置。测试账号管理员需完成平台配置后执行真机六步验收。
- 仅支持 JSON 明文文本；XML 或加密模式、支付宝及其他消息类型不在本探针内。

### 回滚

- 停用微信消息推送回调并撤销本分支应用代码；可空新列可保留，不影响 V0.2 旧消息。若必须回滚 schema，先确认没有真实入站或发送状态记录，再删除唯一索引与两列。

## v0.2.1 - 2026-09-25

- 修正开发/测试专用关联订单：保持订单上下文可见，但演示订单改为待支付、实付 0；再次运行 seed 会修正旧演示订单。避免 `vehicle_001` 的 3400 元演示金额被现有托管经营收入汇总计入。
- 增加 seed 契约断言。V0.2 首次合并后的生产流水线在全量后端测试 543/544 时发现这一污染，部署步骤均未执行；本补丁以全量 CI 重新通过为发布门禁。

## v0.2.0 - 2026-09-25

### 版本定位

在现有 PC 管理后台交付可实际操作的统一接待单页，并以 development/test-only seed 跑通本地演示闭环。沿用 V0.1 模型，不扩展客服领域模型。

### 新增功能

- 新增 `内容与社区 → 统一接待` 入口和 `/customer-service/reception` 路由。
- 新增开放会话列表、消息时间线、模拟人工回复、Inquiry 编辑/确认、关联订单查看和关闭会话操作。
- 新增 PC 会话 API 客户端、页面数据类型和最小页面逻辑。
- 新增 3 个模拟来源的开发/测试 seed；所有微信、支付宝来源和回复均明确标记为模拟。

### 数据库与 API 变更

- 没有新增模型、表、字段或 migration；继续使用 V0.1 的 4 个模型和 6 个后台 API。
- seed 新增 3 个客户身份、3 个开放会话、5 条初始消息、1 条 Inquiry 和 1 个复用既有订单模型的演示订单。
- 不改变现有订单、支付、履约或退款行为。

### 本版本同步文档

- 原 V0.2 阶段说明已归并至本 CHANGELOG 的“V0.2 原始交付证据”；原文件可从 Git 历史恢复。
- `docs/项目现状总览.md`
- `docs/contract-sync.md`
- `docs/modules/unified-reception/CHANGELOG.md`

### 验证证据

- PostgreSQL 16.15 隔离实例连接成功，120 个 migration 已应用且无待执行项。
- V0.1 migration 已在数据库确认；seed 落库数量为 3/3/5/1。
- 后端数据库契约 5 项、PC API 2 项、页面逻辑 3 项、路由 4 项、导航 47 项通过。
- 后端类型检查和 PC production build 通过。
- 本地浏览器实际完成登录、模拟回复、Inquiry 确认、订单跳转和会话关闭；开放会话由 3 变 2，控制台无 error。

### 兼容与未交付边界

- 不包含真实微信/支付宝进线或出站消息，不包含 AI、WebSocket、SLA、客服队列和 Inquiry 转订单。
- 模拟回复只写本地会话消息，不代表渠道发送成功。
- seed 仅允许在 development/test 环境执行。

### 回滚说明

- 删除 PC 路由、导航、页面、API 客户端和本版本 seed 调用即可回滚应用层。
- V0.2 没有数据库结构变更，不需要回滚 migration；隔离环境演示数据可通过重新 seed 重置。

## v0.1.0 - 2026-09-25

### 版本定位

统一接待 MVP 的领域骨架。建立可供后续 PC Inbox 和渠道适配器复用的数据与后台 API 边界，不包含真实渠道收发。

### 新增功能

- 新增 `CustomerIdentity`，使用 `channel + externalId` 唯一标识渠道内客户，可空关联现有 `Account`。
- 新增 `Conversation`，当前仅支持 `open / closed`，可空关联现有租赁 `Order` 作为只读上下文。
- 新增 `ConversationMessage`，区分 `inbound / outbound` 方向及客户、后台账号、系统作者。
- 新增 `Inquiry`，一个会话最多一条，支持 `collecting / confirmed / cancelled`。
- 新增后台会话列表、详情、上下文、人工回复、幂等关闭和 Inquiry 更新接口。
- 后台写操作复用 `AdminAuditLog`，接口复用 `content.customer_service.manage` 权限。

### 数据库变更

- Migration：`20260925090000_unified_reception_mvp`。
- 新增表：`CustomerIdentity`、`Conversation`、`ConversationMessage`、`Inquiry`。
- 仅向 `Account` 和 `Order` 增加反向 Prisma relation；未修改现有订单、支付、履约字段或状态机。

### API 变更

- `GET /api/admin/v1/conversations`
- `GET /api/admin/v1/conversations/{id}`
- `GET /api/admin/v1/conversations/{id}/context`
- `POST /api/admin/v1/conversations/{id}/replies`
- `POST /api/admin/v1/conversations/{id}/close`
- `PATCH /api/admin/v1/conversations/{id}/inquiry`

### 本版本同步文档

- `docs/项目现状总览.md`
- `docs/contract-sync.md`
- `跨端共享业务定义.md`
- `docs/文档索引.md`

### 验证证据

- Prisma Client 生成通过。
- Prisma schema 校验通过。
- 后端 TypeScript 类型检查通过。
- 后台权限映射单测 1 项通过。
- `git diff --check` 通过。
- 数据库运行态契约测试已编写，但当前开发机缺少有效 PostgreSQL 测试库且没有 Docker 命令，尚未执行；不得将其记为通过。

### 兼容与未交付边界

- 不包含 AI、WebSocket、SLA、分派队列、微信消息接入、支付宝消息接入或 PC Inbox 页面。
- 既有 `UserFeedbackTicket` 保持原契约，没有迁移、合并或自动同步。
- `Order` 仅提供可空上下文关系；本版本不实现 Inquiry 转订单。

### 回滚说明

- 回滚应用代码前，应先停止使用新会话接口。
- 数据库回滚需删除四个新增表及对应索引、外键；四个表不承载既有订单和支付事实。
- 不需要回滚或重算 `Order`、`Payment`、`UserFeedbackTicket` 数据。

### 代码版本

- Feature branch：`feature/unified-reception-mvp`
- 初始功能提交：`ddefe4e`
## 2026-10-12 · pc-orphan-context-helper-cleanup

- 版本/日期：`2026.10.12-pc-orphan-context-helper-cleanup-v1`，2026-10-12。
- 代码/API：删除 PC 管理端没有调用方的 `fetchAdminConversationContext` 及专用响应类型；保留真实后台上下文接口、契约测试和文档，因为它们仍属于统一接待契约，未来页面可按当前契约重新接入。
- 验证：以 `codebase-index` 和仓库精确引用核对后清除；PC 类型检查通过、PC 全量测试 105 个文件/714 项通过；未修改会话详情、回复、关闭和需求更新接口。
- 回滚：恢复 PC API 封装和 `AdminConversationContextPayload` 类型即可。

## 2026.10.12-unified-reception-history-fold-v1 - 2026-10-12

- 变更文档：`docs/项目现状总览.md`、本模块 CHANGELOG；代码、schema、API、测试和运行数据库未变。
- 文档治理：将 V0.1 领域骨架和 V0.2 PC 单页的重复阶段叙述折叠为一条历史版本入口；保留“模拟回复不代表渠道送达”的边界，并明确当时未交付事项不等于当前版本状态。
- 证据承接：V0.1/V0.2 的模型、接口、隔离库 120 条迁移、seed、数据库契约、浏览器操作和回滚证据见本 CHANGELOG 对应版本；V0.2 细节由下方历史证据段完整承接，重复阶段说明已移除。当前接口口径由 `docs/contract-sync.md` 承接。
- 验证与兼容边界：逐段核对上述结果文档和相对链接；本批为文档折叠，未重新运行历史浏览器或真机验收。若需恢复详细阶段叙述，可从本模块版本记录及 Git 历史找回，不影响业务数据。

### V0.2 原始交付证据（2026-09-25 历史快照）

以下保留当时的页面、类型、数据库关系和验收层级，不把 V0.2 时“尚无真实渠道”等阶段边界解释为当前版本状态。原交付分支为 `feature/unified-reception-mvp`；v0.2.1 随后把开发/测试演示订单改为待支付、实付 0，避免其金额进入托管经营收入汇总。

- 页面入口与权限：PC `内容与社区 → 统一接待`，`/customer-service/reception`，复用 `content.customer_service.manage`。三栏工作台左侧显示开放会话，中间显示消息流和模拟人工回复，右侧显示客户来源、Inquiry 与关联订单；支持客户、订单、消息关键词过滤，Inquiry 编辑/保存/确认、订单详情跳转和二次确认关闭会话。关闭后不在开放列表显示且不能继续回复。
- 复用与新增：复用 PC `AppShell`、导航、路由守卫、登录态、`request`、Element Plus 控件，`Account`、`Order` 只读上下文、`AdminAuditLog` 及 V0.1 的 `CustomerIdentity`、`Conversation`、`ConversationMessage`、`Inquiry` 和六个后台 API。V0.2 新增 `UnifiedReceptionPage.vue`、`conversations.ts`、`unified-reception-page-logic.ts`，分别承载三栏页、API 客户端和 Inquiry 草稿/可回复/渠道展示逻辑；增加页面、API、seed、导航及路由测试。没有新增客服模型、表、字段、migration，也不改变订单、支付、履约或退款状态机。
- 演示数据：development/test-only seed 建立 3 个模拟来源身份、3 个开放会话、5 条初始消息、1 条 Inquiry 和 1 个关联演示订单；模拟微信/支付宝标签及回复只写本地会话消息，绝不表示渠道已发送或送达。

| V0.2 页面操作 | 当时 API | 当时请求 | 当时响应/作用 |
| --- | --- | --- | --- |
| 开放会话列表 | `GET /api/admin/v1/conversations` | `status=open`、`keyword`、`page`、`pageSize` | `conversations[]`、`pagination` |
| 会话详情 | `GET /api/admin/v1/conversations/{id}` | 路径 `id` | 会话、客户身份、消息、Inquiry、可空订单 |
| 上下文 | `GET /api/admin/v1/conversations/{id}/context` | 路径 `id` | `customerIdentity`、`inquiry`、`linkedOrder` |
| 模拟回复 | `POST /api/admin/v1/conversations/{id}/replies` | `{ content }` | 新建 `ConversationMessage` |
| 保存/确认需求 | `PATCH /api/admin/v1/conversations/{id}/inquiry` | `{ type, status, summary, details }` | `Inquiry` |
| 关闭会话 | `POST /api/admin/v1/conversations/{id}/close` | `{ reason? }` | 已关闭 `Conversation` |

原文的页面聚合类型如下，仅为 V0.2 快照；当时指向的 `admin-console/src/api/types.ts` 不再作为当前类型入口，现行字段须核对源码和跨端契约。

```ts
type ConversationRecord = {
  id: string
  subject: string | null
  status: 'open' | 'closed'
  customerIdentity: {
    id: string
    channel: string
    externalId: string
    displayName: string | null
    phone: string | null
    account: { id: string; phone: string; nickname: string | null; status: string } | null
  }
  messages?: Array<{
    id: string
    direction: 'inbound' | 'outbound'
    authorType: 'customer' | 'admin' | 'system'
    content: string
    createdAt: string
  }>
  inquiry: {
    type: string
    status: 'collecting' | 'confirmed' | 'cancelled'
    summary: string | null
    details: Record<string, unknown>
  } | null
  linkedOrder: {
    id: string
    orderNo: string
    status: string
    contactName: string
    contactPhone: string
  } | null
}
```

V0.2 沿用 V0.1 的数据库关系，没有新增表或关系：

```mermaid
erDiagram
  Account ||--o{ CustomerIdentity : "可选绑定客户账号"
  CustomerIdentity ||--o{ Conversation : "发起"
  Conversation ||--o{ ConversationMessage : "包含"
  Account ||--o{ ConversationMessage : "可选后台作者"
  Conversation ||--o| Inquiry : "最多一条需求"
  Order ||--o{ Conversation : "可选只读上下文"
  Account ||--o{ Conversation : "可选关闭人"
  Account ||--o{ AdminAuditLog : "复用审计操作者"
```

- 数据库层（当时）：PostgreSQL 16.15 隔离实例 `127.0.0.1:55432/daodao_test` 连接成功；`prisma migrate deploy` 发现 120 个 migration、无待执行项，`20260925090000_unified_reception_mvp` 已应用；seed 后核对为 3/3/5/1。此库现为保留库，不得按此旧记录重新执行写入型测试。
- 后端与静态层（当时）：2 个后端数据库契约文件、5 项通过，覆盖鉴权、列表/详情/上下文、回复、Inquiry、审计、幂等关闭及错误分支；后端 TypeScript 类型检查通过。
- PC 单测与构建层（当时）：API 2 项、页面逻辑 3 项、路由 4 项、导航 47 项通过；PC production build 通过。
- 浏览器运行层（当时）：以现有管理员登录，看到 3 个开放会话；完成模拟回复、Inquiry 确认、关联订单详情跳转、关闭会话，开放会话由 3 变 2，控制台无 error。这证明当时本地演示操作，不证明生产或真实渠道。
- 当时未交付：真实微信/支付宝进线、验签、发送、送达回执、重试及渠道账号配置；AI、WebSocket、SLA、分派/抢单、队列、未读数、附件、引用消息、撤回及 Inquiry 转订单。演示 seed 只可在 `NODE_ENV=development|test` 使用。后续版本的实现与验收须单独阅读后续条目。
- 当时回滚：应用层移除 PC 路由、导航、页面、API 客户端及本版 seed 调用；V0.2 没有结构变更，不需回滚 migration。仅当时可丢弃的隔离演示数据可重新 seed；这不是当前保留库的清理指令。
- 当时下一阶段探针建议：先只读核对微信/支付宝开发者账号、回调可达、验签材料、事件样例及重试规则；入站事件验签后规范化为客户身份、会话和入站消息，以平台消息 ID 幂等；分别覆盖重复、乱序、空/长文本及不支持的媒体；入站稳定后再区分本地模拟与出站 `pending/sent/failed` 和渠道消息 ID，最后以开发者工具和真机证据确认真实渠道。该建议属于当时规划，不替代后续 V0.3/V0.4 的实际状态。
