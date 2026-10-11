# 内容模块变更记录

## 2026.10.07-content-decoration-oss-assets

- 版本：2026.10.07-content-decoration-oss-assets
- 代码/API：内容装修图片上传在带页面 `pageKey` 的新调用中按页面稳定标识写入 OSS，并返回 `assetId`；首页装修区块同步保存 `imageAssetId`；发布时拒绝无资源 ID 的非 `/static/` 媒体 URL。
- 验证：后端与 PC 管理端 typecheck 通过；索引刷新后状态为 ready。内容合同定向测试受本机测试库凭据不匹配影响，未宣称通过。
- 兼容边界：旧媒体不迁移；PC 新调用使用 descriptor，帮助文章和租车须知富文本仍待独立收口。
- 回滚：回退内容上传接口、PC API 与页面区块字段即可；不删除已写入 OSS 的对象。

## 2026.10.06-rich-content-finalization

- 版本：2026.10.06-rich-content-finalization
- 代码/API：四端统一使用 `RichContentDocument`；车辆详情提交 `richContent`，删除选装包旧契约，驾驶证类型固定为 C1/C2/C6/A1/A2/B1/B2，监控统一为“监控”，车辆主图限制 5 张；移动端任务夹具和静态托管入库测试同步新车辆库规则。
- 验证：后端 142 个测试文件、678 项测试通过；PC 管理端专项 67 项通过；移动管理端完整测试通过；小程序完整测试 133 项通过；数据库迁移已在 `daodao_test` 应用。
- 兼容边界：不保留旧富文本 HTML 字段、选装包接口或旧索引逻辑；普通评论、通知、客服反馈等普通文本字段继续保留；FlexSearch 实际接入与 CDN 版本治理留待后续节点。
- 回滚：需同时回退本批次四端代码、Prisma 迁移和契约文档；不执行生产发布或数据删除。

## 2026.10.06-community-empty-state

- 小程序社区：删除无后端来源的本地假帖子兜底数据。接口返回空列表或失败时展示空状态，不再把 `id=1` 等不存在的帖子渲染为可点击内容，避免进入详情后请求 404。
- 验证：社区后端契约测试 9/9 通过；小程序页面改动通过 `git diff --check`。
- 回滚：回退社区列表页改动；无数据库迁移。

## 2026-09-28 社区运营链路启用校正

- 版本：2026.09.28-community-operations-enabled
- 代码/API：社区运营页面移除面向操作人员的内部接口路径提示；话题和推荐位使用独立的 `community.operations.manage` 权限；公共社区精选查询按推荐位启用状态及起止时间实时筛选。
- 验证：社区运营后端契约测试、管理端页面逻辑测试和路由权限测试；后端类型检查待本批次总闸门复核。
- 兼容边界：既有社区话题、推荐位数据和管理接口路径不变；原有具备社区帖子审核权限的内容运营角色同步获得社区运营管理权限。
- 回滚：回退页面文案、权限目录/路由映射和公共精选筛选改动，不涉及数据库迁移。

## 2026-09-28 内容录入简化

- 版本：2026.09.28-content-entry-simplification
- 代码/API：PC 租车须知改为列表加抽屉编辑，只录标题和正文；帮助文章编辑保留分类、标题、正文和发布状态，收起摘要、热门和排序等低频字段。后端接口、小程序读取契约和已有历史字段不变。
- 验证：`npm.cmd --prefix admin-console run lint`；内容 API、租车须知页面逻辑、帮助文章页面逻辑共 26 项测试通过。
- 兼容边界：租车须知保存仍提交既有区块结构，步骤和图片等历史字段继续保留；未执行生产数据变更或发布。
- 回滚：回退管理端内容页面即可恢复原录入界面，不涉及数据库迁移。

## 2026-09-27 小程序租车须知分包归属修正

- 版本：2026.09.27-miniprogram-route-fix
- 代码/API：`pages/business/rental-rules/index` 仅登记在业务分包，避免同时登记主包和分包导致微信 `app.json` 校验失败。
- 验证：`miniprogram/pages.json` JSON 解析通过，重复路由检查通过。
- 兼容边界：页面路径、规则接口和展示逻辑不变，仅调整构建分包归属。
- 回滚：恢复 `miniprogram/pages.json` 的路由归属即可，不涉及数据库或生产数据。

## 2026-09-27 租车须知单篇富文本

- 版本：2026.09.27-console-governance
- 代码/schema/API：规则区块由 `paragraphs[]` 改为单一 `content` 富文本字段，同步后端接口、管理端编辑器、小程序展示、seed 和契约测试。
- 验证：租车须知管理端 12 项测试、后端支持契约测试、backend/admin lint 通过。
- 兼容边界：未正式运营阶段删除旧段落数组运行时契约；历史数据需通过一次性转换处理。
- 回滚：回退规则接口、页面和迁移前数据转换，不执行生产数据操作。

## 2026-09-27

- 版本：console-governance-redesign-2026-09-27
- 变更文档：`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`
- 代码/API：帮助文章管理新增文章创建入口，沿用现有分类、状态、排序和内容校验；旧的重复帮助运营页面已移除。
- 验证：管理端 lint；帮助文章页面逻辑与 API 测试；管理端全量 88 个测试文件、659 个测试通过。
- 兼容边界：已有帮助文章编辑接口和数据结构保持不变；新建文章必须绑定已有分类。
- 回滚：回退本批次页面/API变更，并恢复重复入口路由前需重新确认唯一事实源。

## 2026-10-06 富文本统一渲染契约

- 版本：2026.10.06-rich-content-contract
- 变更文档：`docs/modules/content/CHANGELOG.md`、`docs/contract-sync.md`。
- 代码/API：新增统一 `RichContentDocument` JSON 模型；PC 编辑器在 HTML 边界转换后只提交 JSON，小程序车辆、营地、帮助、社区、租车须知、订单须知和托管车型详情统一渲染 JSON 节点。
- 验证：根 lint 阻断项 0；backend/admin/mobile-admin typecheck 通过；车辆规格 5 项、PC 富文本编辑器 3 项、miniprogram 合同与 smoke 通过。
- 兼容边界：Vehicle、BrandModelProfile、HelpArticle、CommunityPost 的旧富文本字段已删除，Campsite 的 `descriptionHtml` 已删除并保留普通 `description`；RentalRule sections 的 `content` 已改为 `richContent`。不保留旧 API 双写或 HTML 回退；FlexSearch 索引与 CDN 版本化资源仍为后续节点。
- 回滚：移除两端渲染适配器并恢复各页面原有 `rich-text` 节点表达式，不涉及数据库或生产数据。
## 2026.10.06-rich-content-document-foundation

- 版本：2026.10.06-rich-content-document-foundation
- 代码/schema/API：新增统一 `RichContentDocument` 校验、纯文本索引派生器和小程序 JSON 节点渲染器；车辆与品牌型号管理端编辑提交结构化 `richContent`；车型、车辆、营地、帮助文章、社区帖子统一使用 JSONB 富文本字段，数据库迁移同步删除旧富文本字段。
- 验证：根 `npm.cmd run typecheck` 通过；Prisma schema format/generate 通过（使用 `PRISMA_GENERATE_NO_ENGINE=true`）；未执行生产迁移。
- 兼容边界：FlexSearch 实际索引接入和 CDN 资源版本治理保留为后续节点；当前索引模块输出统一纯文本文档，不改变现有搜索接口。
- 回滚：回退本批次代码需同时回退数据库迁移并从备份或一次性转换结果恢复旧字段；当前不提供旧 API 双写回滚路径。

## 2026.10.06-统一内容编辑模板
- 帮助文章与租车须知编辑页接入车辆资源模板的共享 `RichContentEditor`，统一正文、标题、颜色、对齐、列表、引用、分隔线、链接、图片、视频、撤销重做和清空能力。
- 编辑草稿在 HTML 边界保存为 `RichContentDocument` JSON，保留结构化节点和媒体资源引用；普通段落保持纯文本可读性。
- 两个内容入口同步改为全屏页面容器，避免窄抽屉遮挡长内容编辑。
- 验证：帮助文章与租车须知逻辑测试、富文本编辑器测试通过。
- 兼容边界：未新增旧 HTML 字段或双写接口；营地普通描述继续遵循其独立字段契约。
# 2026-10-07（帮助与租车须知媒体）

- 版本：content-oss-2026.10.07.1
- 代码：帮助文章正文媒体使用文章实体上传接口；租车须知正文媒体使用产品类型+区块 ID 上传接口；富文本节点持久化 `assetId`。
- 兼容边界：仅覆盖新上传，旧 URL 不迁移、不双写；新建对象需先产生稳定实体标识。
- 验证：admin-console/backend typecheck 通过。
- 回滚：回滚对应上传路由和编辑器注入器即可。
