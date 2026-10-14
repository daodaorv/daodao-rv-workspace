# OSS 媒体全域收口验收报告

更新日期：2026-10-10

本报告记录 2026-10-09 OSS 媒体全域收口续接的代码、自动化、真实 OSS、浏览器和数据库验收证据。它不把外部 CDN、HBuilderX、微信开发者工具、真机、生产支付或生产数据库迁移的缺失证据写成完成。

## 结论

新媒体上传、资产引用、私有读取、媒体中心管理、过期清理和主要四端契约已按当前代码和分段测试收口。OSS move 已处理目标写入/源删除响应丢失，托管旧车申请与社区草稿已使用持久化 promotion job、租约和 finalize 恢复进程中断后的最终一致性。PC 媒体中心已交付 promotion 状态筛选、分页查询、失败任务单条人工重试、重试审计写入和平台管理员权限门禁；当前没有独立的 promotion 审计列表、死信批量处置或 reconciliation 指标界面。

2026-10-10 已关闭 `media.daodaorv.com` 的 CDN 私有对象匿名读取阻断项：在目标 ESA 站点新增私有路径及编码变体拒绝规则、最高优先级不缓存规则，并完成强制域名缓存刷新和实际复测。修复前合成私有对象经 CDN 返回 `200` 且 hash 一致；修复后 33 项常规与 140 项编码检查无私有正文泄露，公开媒体仍返回 `200` 且 hash 一致。此前 CDN 产品查询返回“域名不属于当前账号”、ESA 查询被 RAM 拒绝，并不能据此判断 ESA 账号归属；用户更新 RAM 权限后已定位并操作正确站点。此结论限定于本次 CDN 隔离验收，不替代 IDE、真机或生产第三方验收。

## 分阶段状态

| 阶段 | 状态 | 证据 |
| --- | --- | --- |
| A 基础能力 | 已完成 | 媒体域/用途/key、MIME 与魔数、OSS/数据库补偿、私有读取和引用安全定向测试通过。 |
| B 公共内容 | 已完成 | 车辆、车型、营地、旅游、门店、社区、评价、内容装修、帮助/规则及媒体中心使用稳定实体目录或资产引用。 |
| C 私有业务 | 已完成（应用与 CDN 隔离边界） | 证件、财务、履约、工单、验收、静态停放、售后、商城和合同使用鉴权读取；应用跨账号和匿名 OSS endpoint 探针通过。2026-10-10 CDN 私有路径与编码变体隔离复测通过。 |
| D 四端契约 | 已完成（代码/契约） | 新写入口使用 `assetId`/`assetIds`；后端、PC、小程序和移动管理端类型/契约分段通过。 |
| E 运维治理 | 已完成（应用能力） | 媒体中心支持筛选、引用查询、引用删除保护、清理 dry-run、执行和审计；清理失败保留可重试结果。 |
| F 本地真实验收 | 已完成（隔离环境） | 临时 `_test` 数据库、独立后端/PC 端口和专用测试桶的 Chrome 上传、刷新、预览、目录和删除闭环通过。 |

## 代码与契约变更

- `moveOssObject` 在 `PUT` 响应丢失时读取目标并核对字节，在源 `DELETE` 响应丢失时用 404 探测确认删除；重复请求保持幂等，目标内容不一致时清理并失败。
- `createOssMoveJournal` 记录同进程异常时已完成的移动；托管旧车申请与社区草稿在数据库事务内持久化 `MediaPromotionJob`，worker 在事务外执行幂等 move，lease 到期可接管，finalize 同时落稳定 key、引用、会话状态和业务 `mediaStatus`。旧租约失败不会覆盖新租约，过期清理会跳过仍由有效 job 持有的 promoting 会话。
- 媒体会话晋升继续使用 `promoting` claim、全量资产绑定、OSS move 回滚和过期会话双 key 清理，避免同进程异常和清理竞态。
- 管理端新增 `GET /v1/media-library/promotions` 状态/分页查询和 `POST /v1/media-library/promotions/:id/retry` 单任务重试；两者要求 `content.page_decoration.manage` 且显式限制 `pc_admin`。重试只接受 `failed` 任务，reason 为 2–300 个字符，服务层以业务记录/上传会话/资产锁和 operation key 做 stale guard，并写入 `AdminAuditLog(action=media.promotion.retry)`。
- 新增 PC 媒体中心 Playwright 用例，覆盖上传、刷新、图片预览、OSS 目录和 UI 删除。
- 更新了 `docs/contract-sync.md`、媒体模块 changelog 和 OSS 实施计划；本报告作为可导航的结果文档保留。

## 自动化验证

本轮实际复核通过：

- `npm.cmd run lint`：房车类型字典一致，ESLint 828 文件、阻断项 0、存量警告 0，移动管理端 scaffold check 通过。
- `npm.cmd run typecheck`：backend、admin-console、mobile-admin 均通过。
- `npm.cmd run build --prefix admin-console`：Vite 构建通过。
- 媒体 promotion 管理路由契约直接在隔离 `_test` 环境变量下运行 5/5：平台管理员查询、非平台管理员拒绝、平台管理员重试成功、非平台管理员重试拒绝和 reason 校验均通过；该测试只使用 Fastify 注入与 service mock，未连接数据库。
- 交接的完整 backend 回归为 158 个测试文件、798/798 通过；PC 媒体资源中心专项为 5/5。两项均使用独立可销毁的 `_test`/隔离浏览器环境，不能解释为对 `daodao_dev` 的可写测试。
- `ALLOW_TEST_DATA_MUTATION=true` 且 `DATABASE_URL` 指向独立未使用的 `_test_run_*` 名称时，直接运行 `backend/tests/media-asset-service.test.ts`：24/24 通过；未连接或写入 `daodao_dev`。
- 相关媒体/契约/售后定向证据：既有分段结果另见历史条目；本次在一次新的临时 `_test` 数据库中运行 5 个文件共 50/50：`hosting.contract.test.ts` 8/8、`hosting-owner-car-guards.contract.test.ts` 8/8、`media-promotion.contract.test.ts` 4/4、`media-asset-service.test.ts` 24/24、`media-promotion-service.test.ts` 6/6；数据库迁移、seed 和清理均完成，未写入 `daodao_dev`。
- `npm.cmd --prefix admin-console exec -- playwright test tests/e2e/media-library-oss.spec.ts --list`：1 个用例解析通过。

根 `npm test` 未在本验收批次运行。该命令会自动创建、迁移并 seed `daodao_test`，必须先确认 `TEST_DATABASE_URL` 与接受 HTTP 请求的测试后端指向同一隔离库；不能把未运行的根编排测试冒充通过，也不能把写入型测试改指向 `daodao_dev`。

## 真实 OSS 与浏览器证据

以下为 2026-10-09 的隔离浏览器与 CDN 修复前证据；CDN 修复后的当前结果见后文“CDN 私有访问闭环证据”。

浏览器验收 Agent 使用一次性隔离环境完成真实 Chrome 流程：

- 临时 PostgreSQL：`daodao_media_e2e_a1b2c3d6_test`，端口 `55433`。
- 临时后端：`33011`；PC 前端：`35173`。
- OSS 配置只从 `daodao_dev` 的 `SystemConfig(category=oss)` 读取，再写入临时数据库；数据库名、端口、主机均有强 guard。
- 管理员登录媒体中心，OSS 连接测试、1px PNG 上传、刷新后 `storageProvider=oss`/`mirrorStatus=synced`、公开 URL 字节与 `image/png`、OSS 目录查看、UI 删除和对象消失全部通过。
- 结果 JSON：`upload=true, refresh=true, publicBytes=true, ossListed=true, uiDelete=true, ossDeleted=true`。
- 临时数据库、容器、端口、临时目录和测试对象均已清理。

专用真实测试桶业务探针还确认：用户驾驶证和支付转账凭证上传 2/2、应用归属读取 2/2、跨账号拒绝 2/2、匿名应用请求 2/2 返回 401、OSS endpoint 匿名请求 2/2 返回 403、ACL 为 `private` 2/2、对象清理 2/2。

## 生命周期规则与 CLI 外部权限证据（2026-10-10）

- 通过 `daodao_dev` 中现有 OSS 配置连接专用测试桶，读取原配置结果为无规则（`NoSuchLifecycle`/HTTP 404）。未向 `daodao_dev` 写入任何数据。
- 已写入并回读 4 条启用规则：`public/draft/` 2 天删除、`private/draft/` 2 天删除、`tmp/generated/` 2 天删除、整个桶未完成 multipart upload 1 天中止。正式 `private/{domain}/{entity}/{purpose}/` 业务对象没有自动删除规则，避免误删证件、财务、合同和履约证据。
- 唯一测试前缀 `public/draft/_ops-lifecycle-probe-<runId>/` 已完成 put/get、SHA-256 回读一致和手工删除后 `head` 404；对象已清理。OSS 生命周期按天异步执行，本次不把即时手工删除当作自动过期证据；需要真实自动删除证据时，应在专用测试桶安排至少 2 天后的复测。
- 阿里云 CLI 3.5.1 已安装到当前用户目录并加入用户级 PATH。两份 CSV 的 AK 均有效且属于同一 RAM 用户 `daodaorv`，写入本机受保护的 `daodaorv-edge-csv-1/2` profiles；原 profiles 与默认配置保留。用户更新 ESA 权限后，使用第一组完成本节后的 CDN 隔离验收。密钥和原始云配置只留在用户目录，本报告及仓库不包含密钥。

## CDN 私有访问闭环证据（2026-10-10）

- **站点与根因**：ESA 站点 `daodaorv.com`（`180138363707608`），Basic 套餐，版本管理关闭，生效配置版本 `0`。媒体记录启用 `private_same_account` 私有回源；原全媒体域名缓存规则为 `cache_all`、30 天且没有 WAF 自定义规则或白名单。OSS 匿名 `403` 无法阻止 ESA 代为鉴权回源，修复前 CDN 合成对象匿名 `200/hash` 一致已再次复现。
- **拒绝规则**：新增 WAF `23482814`，`http_custom`、`deny`、`on`、位置 `1`。Basic API 拒绝 `http.request.uri.path`，实际使用已被服务接受的 `http.request.uri`；限定媒体 host，匹配小写化 URI 的 `/pr`、`/p%72`、`/%70r`、`/%70%72` 四种前缀，涵盖 `private` 起始两字节的编码表示。普通 `/private/` 前缀曾遗漏三个真实编码绕过，已修复后再验收。
- **缓存规则**：新增 `523640957411328`，实际读回 `Sequence=1`、`bypass_all`、浏览器和边缘 `no_cache`、`PostCache=off`、`ServeStale=off`；原公开媒体缓存规则 `520934068965376` 自动移至 `Sequence=2`，其余配置保留。`Sequence=0` 被服务归一为末尾，不能用提交值代替读回证据；只有顺序参数的更新被拒绝，完整配置更新已成功。拒绝回源由 WAF 达成，缓存绕过本身不等于禁止回源。
- **刷新**：仅媒体域名执行 `hostname`、`Force=true` 两次刷新；任务 `1771910541082632` 与 `1771911117799459` 均回读 `Complete / 100%`，覆盖先前暴露的编码别名和测试对象清理后的缓存。

| 检查 | 本次结果 |
| --- | --- |
| 普通私有 GET/HEAD/Range/If-Range、查询、伪造签名/登录头、Referer、转发头、大小写、POST/OPTIONS、HTTP | 均 `403`，无私有正文或私有 `206` |
| `private` 七字母的原字符/百分号编码组合 | 全部 128 种 HEAD 返回 `403` |
| 编码 GET/Range、重复斜杠和编码斜杠组合 | 另外 12 项均 `403`；双编码和点段不返回内容（`404`） |
| 公开媒体普通/查询/编码前缀 | `200/hash` 一致；最终缓存优先级调整后另做公开对象普通及编码读取，2/2 通过 |
| 随机不存在 key | 公开目录 `404`；私有目录由 WAF 返回 `403` |
| 项目 content 路由与真实 OSS | 独立 Fastify、签名 JWT 和模拟只读业务记录：匿名 `401`、非所有者 `403`、所有者 `200/hash` 一致，`private, no-store`、`nosniff` |
| 对象清理 | 两个合成对象删除后 OSS HEAD 均 `404`；刷新后公开 URL、查询及编码别名均 `404`，私有 URL 保持 `403`，不返回测试正文 |

可审查的完整脱敏证据见 [OSS-CDN-ACCEPTANCE-2026-10-10.json](OSS-CDN-ACCEPTANCE-2026-10-10.json)。本次仅以只读事务查询 `daodao_dev` 的 OSS 配置；后端复测使用模拟业务记录和不可用的隔离数据库地址，不执行迁移、seed、reset、可写测试或生产登录。该后端探针不等同于生产数据库中的真实业务页面验收。

媒体域名目前公开契约为 `public/*`，桶根目录检查没有其他 `pr*` 公开目录；四前缀规则也会拦截将来新增的 `product/profile/pricing` 等根目录，新增此类公开目录前须重新审查。缓存刷新不能撤回客户端此前已下载的内容。云安全架构 Agent 的官方 API、表达式、顺序及验收建议已采纳，Codex 独立完成真实操作和结果检查。

## 数据库边界

- 当前实例只读复核存在项目开发库 `daodao_dev`、隔离测试库 `daodao_test`，以及 PostgreSQL 系统库 `postgres`、`template0`、`template1`。
- 历史验收批次曾在停止测试/服务进程并保留备份后回收当时使用的临时测试库；该历史结果不授权删除当前仍被测试流程引用的 `daodao_test`。历史备份路径保留为证据索引，不作为当前数据库状态判断。
- 本轮没有对 `daodao_dev` 执行迁移、seed、reset、管理员登录或媒体写入。

## 验收边界与后续专项

1. **CDN 私有访问（已完成本次验收）**：已新增拒绝和不缓存规则，强制域名刷新完成，173 项常规/编码矩阵无私有泄露；后端、公开媒体、随机不存在 key 和对象清理均有上述证据。未来修改 ESA 规则、白名单、回源或公开根目录时必须重做隔离复测。
2. **生命周期规则**：已完成规则写入与回读证据（草稿 2 天、临时生成 2 天、未完成 multipart 1 天）；正式私有业务对象不自动过期。自动删除的真实时间证据尚未等待 2 天窗口，需在测试桶补做延迟复测。
3. **专用读取路由统一硬化**：mall、分润/供应商结算、静态停放、合同和电子合同服务本轮已统一使用带 `pathPrefix` 的 anchored exact-key helper，并补错实体、错用途、目录穿越和前缀绕过回归；CDN 公开暴露问题已按上述证据修复。
4. **媒体 reconciliation 运维界面**：平台管理员的任务状态/分页查询、失败单任务人工重试、reason 校验、stale guard、重试审计写入和 PC 面板已交付；独立 promotion 审计浏览、死信批量处置、lastError 诊断展示和 reconciliation 指标仍待后续专项，不能把当前能力表述为完整运营 reconciliation。
5. **外部客户端与生产边界**：HBuilderX、微信开发者工具、真机、微信/支付宝生产支付、君子签生产回调和生产数据库迁移尚未验收。

## 专业 Agent 与职责

- 后端媒体一致性 Agent：审查 OSS move、托管外层事务和补偿边界，结论采纳为 move journal 与幂等 move。
- 浏览器媒体验收 Agent：在隔离数据库和专用测试桶完成真实 Chrome 上传/刷新/删除闭环。
- 媒体安全复核 Agent：复核私有读取、媒体库权限、exact key 和 CDN 私有对象公开暴露证据。
- Backend Architect：确认进程崩溃需要持久化 outbox；本轮已将结论落为 `MediaPromotionJob`、worker、lease、hosting/community 状态和隔离契约验收。
- Cloud Security Architect（`cdn_security_review`）：只读复核 ESA API、RAM 资源范围、URI 编码、缓存顺序和刷新验收；采纳四前缀防护、显式关闭 POST 缓存和域名强制刷新。其 `Sequence=0` 候选被服务归一为末尾，实际改用完整配置的 `Sequence=1` 更新并读回。
- Codex 主 Agent：整合代码、文档、测试、数据库边界和最终验收。

## 回滚与人工操作边界

应用代码可按媒体服务、托管路由、测试和文档批次回退；补偿失败时保留可重试错误，不自动删除历史资源。本次 CDN 变更新增上述 WAF 和私有缓存规则；必要时可停用新增规则并将原缓存规则恢复为位置 1（缓存更新需带原功能配置），但停用拒绝规则会重新开放原私有读取风险。刷新无需回滚，缓存由正常公开请求重建。原始云配置备份保存在本机受保护目录。未修改生产数据库或第三方回调，也未自行授予/撤回 RAM 用户权限；用户临时授予的广泛 ESA 权限可在验收后移除或改为目标站点权限。
