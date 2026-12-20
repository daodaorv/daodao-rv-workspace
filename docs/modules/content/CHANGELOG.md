## v2026.12.20-rental-c1 · 2026-12-20

- 更新小程序端API.md 和本记录。公开车辆评价分页与详情共用发布状态及脱敏规则。个人评价支持隐藏筛选和图片编辑。PC 与移动管理端的 `PATCH /v1/ratings/:id/reply` 要求 `content.ratings.review`，在同一事务中保存回复和管理员审计。
- 隔离库评价契约 6 项通过，覆盖权限、公开字段和回复。沿用现有评价表及回复字段，回退应用后保留已写入的回复。

## v2026.12.01-ui-direction-b-batch13 · 2026-12-01

- 按已确认的第十三批线框收口 PC「小程序页面装修」和移动管理端「页面装修」。PC 顶区、摘要卡、页面列表、基础信息、区块、内嵌预览和版本记录采用方向 B。壳层「页面装修」和眉题 Page Decoration 沿用原文。
- PC 顶区「发布」为成功色实心，「保存草稿 / 刷新」描边。区块区「新增区块」实心，「预览校验」「上传图片」描边。「下线页面」保留警告色和已发布时才可点的规则。「恢复默认区块」为次要操作，「回滚」为主色链接。PC 维持现有操作入口，无归档按钮。
- 移动管理端顶栏使用旅途蓝白字，选页、区块、页内预览与版本使用白卡片。「发布当前编辑」实心，「保存草稿 / 预览当前编辑 / 预览已保存草稿」描边，下线、归档和版本操作为迷你次要按钮。
- 更新内容、媒体、移动管理端三个模块的 CHANGELOG。「平台」及各端状态、类型与既有编码按源码保留。API、数据库结构及发布、归档、上传、清理和 OSS 同步等业务规则沿用原实现。
- 验证命令、退出码及定向测试结果记录在第十三批仓外交付说明。移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `bed5483d83edd37d29dad0182478fba58bb7e43b`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## v2026.12.01-ui-direction-b-batch12 · 2026-12-01

- 按已确认的第十二批线框收口小程序帮助首页、分类、普通文章、协议 PDF 和我的咨询，以及 PC 帮助文章管理和移动管理端帮助中心管理。
- 小程序使用暖白底和白卡片，首页热门与分类图标使用活力橙。有热线时「立即致电」实心。普通详情仅「联系客服」为实心，「有帮助 / 没帮助」保持描边，选中用旅途蓝浅底和描边。协议 PDF 态突出「打开PDF协议」。咨询列表突出「发起咨询」，对话突出「发送」，已关闭后的「重新发起」为文字入口。
- PC「新增文章」实心，「查询 / 刷新」描边。文章面板补上「摘要」「热门」「排序」，沿用原有保存和校验规则。文章和分类编辑各保留一个实心保存操作，取消使用描边。
- 移动管理端顶栏使用旅途蓝白字，列表「查询」实心，「新建文章」「编辑」「删除文章」描边，表单「保存」实心、「取消」描边。协议版本保持只读，PC 仍只管理帮助文章和既有分类，两端均只提供编辑既有分类。
- 更新本 CHANGELOG 与移动管理端 CHANGELOG。「平台」及各端状态、类型用词沿用源码。现有 API、数据库结构及帮助发布、分类、咨询通道和协议规则保持原样。
- 门禁命令、退出码及定向测试结果见第十二批仓外交付说明。小程序与移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `52d6714f161daa84a16244ca4a9f90352865872d`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## v2026.12.01-ui-direction-b-batch10 · 2026-12-01

- 按已确认的第十批线框收口 PC 评价审核及移动管理端内容审核。PC 保留实心「查询」、原始状态码及行内审核链接。移动管理端使用分段页签、实心「查询」和旅途蓝白字顶栏，帖子、举报和评价卡片分别突出「审核通过 / 处理完成 / 发布」，评论卡片突出当前办理操作。
- 更新本 CHANGELOG。保留「平台」及各端原有状态、类型和动作用词，沿用现有 API、数据库结构及审核、下架和奖励规则。
- 验证命令、退出码及定向测试结果见第十批仓外交付证据。小程序与移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `204a5cb7f2de45800be7a36fc0f563e432e6bb7e`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## v2026.12.01-ui-direction-b-batch4 · 2026-12-01

- PC 与移动管理端租车须知列表、编辑视图按已确认的第四批线框使用方向 B。PC「租车须知配置」保留「保存须知」为实心橙色主按钮，「新增须知」改为描边次按钮。
- 文档更新本 CHANGELOG。根目录 lint、typecheck、PC 构建与三端定向测试通过，详见第四批交付证据。需在 HBuilderX 中人工编译验证。
- 沿用现行 API、业务字段及数据库结构。可撤销第四批提交以恢复父提交 `00dc27d686310b6b99861b5e8a356e6d1f313399` 的页面。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

# 内容模块变更记录

## 2026-10-14-content-block-config-enabled-cleanup

- 代码/API：内容装修区块的启停唯一使用外层 `enabled`；后端保存草稿、生成预览和发布快照时从 `config` 丢弃无效影子键 `config.enabled`。外层 `enabled`、`sort`、`title`、其他合法 `config` 字段和数据库结构不变。
- 影响范围：PC 编辑端、小程序公开读取和后端发布校验均继续读取外层 `enabled`；移动管理端未发现内容装修调用。历史 `ContentPageVersion.snapshot` 和既有 JSONB 存量不做批量清洗，也不删除整个开放 `config`。
- 验证：先以包含 `config.enabled` 的后端契约请求确认原行为失败，再实现归一化；实现后 `backend/tests/admin-content-operations.contract.test.ts` 9/9 通过，并在每次运行新建的 `daodao_test_run_*` 临时库中应用 189 条迁移验证。`daodao_dev` 与既有 `daodao_test` 未被写入。
- 兼容与回滚：保存时忽略该无效键而非拒绝请求，降低旧客户端偶发传入的影响；不涉及 Prisma schema、migration、数据库数据或公开接口路径。回退后端归一化、测试和本条文档记录即可恢复原 JSON 透传行为。

## 2026-10-13-content-draft-post-removal

- 版本/日期：`2026-10-13-content-draft-post-removal`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；API 删除重复的 `POST /api/admin/v1/content/pages/:key/draft`，schema 未改，PC 与小程序调用不变。
- 事实与验证：后端该方法与 `PUT` 共用处理器，仓内产品端仅使用 `PUT`；原无效发布数据测试迁至 `PUT`，新增 `POST` 返回 404 断言。隔离临时库中定向后端契约 9/9 通过；仓外调用方未验证。
- 兼容边界与回滚：未正式运营阶段不保留重复方法别名。若发现真实仓外消费者，应先核实依赖与迁移窗口，再评估恢复路由；不涉及数据库数据回滚。

## 2026-10-13-content-draft-visibility-audit

- 版本/日期：`2026-10-13-content-draft-visibility-audit`，2026-10-13。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；代码、schema 和 API 行为未改。
- 事实与范围：记录六个默认内容页面在开发库中均为未发布草稿、公开 API 却返回草稿 blocks 的运行证据；区分必须保留的 `PUT /draft`、待清理的 `POST /draft` 方法、待确认的页面 `/archive` 与必须保留的版本历史归档语义。
- 验证：只读查询 `ContentPage` 状态，并对六个公开接口核对 HTTP 200、`status=draft` 和非空 blocks；定向核对后端路由、PC 调用和契约测试。未执行写库测试、真实设备或生产验收。
- 兼容边界与回滚：此处仅记审计证据，尚未改变草稿可见性或归档生命周期；回滚只需移除本条和盘点段落，不涉及业务数据。

## 2026-10-13-content-block-type-document-alignment

- 版本/日期：`2026-10-13-content-block-type-document-alignment`，2026-10-13。
- 变更文档：`miniprogram/docs/小程序端API.md`、本模块 CHANGELOG；代码、schema、API 行为未改。
- 事实校正：旧 DDR-50 段落补全后端管理端当前允许的 11 种 block 类型，并明确允许配置类型与小程序六个页面实际消费的六种类型不同；不恢复旧 Banner/公告专用接口。
- 验证：对照 `backend/src/routes/admin-content.ts` 的类型白名单、`miniprogram/api/content.ts` 的类型定义和 API 文档的页面锚点；未执行写库或真机验收。
- 兼容边界与回滚：仅修正文档列表；若类型契约变化须同步后端、PC、小程序和文档，不以历史列表作为兼容依据。

## 2026-10-12-content-contract-test-page-key

- 版本：2026-10-12-content-contract-test-page-key
- 代码/API：将小程序 P1 内容真实契约测试中残留的 `data.key` 断言收口为当前统一响应字段 `data.pageKey`；不改变后端接口、数据库或前端运行时行为。
- 验证：已核对 `backend/src/routes/admin-content.ts`、`miniprogram/api/content.ts`、`miniprogram/docs/小程序端API.md` 及全仓精确引用；隔离 `daodao_test` 后端与内存 OSS 下，小程序真实 HTTP 契约 P0/P1/P2 七组、14 项全部通过；小程序 UI/单元测试 136/136 通过。
- 兼容边界：不新增 `key` 兼容字段；`pageKey` 是内容页面响应的唯一字段。
- 回滚：仅需回退本测试断言和本条记录，不涉及运行数据或数据库迁移。

## 2026-10-11-content-decoration-legacy-api-removal

- 版本：2026-10-11-content-decoration-legacy-api-removal
- 代码/schema/API：删除旧 Banner/公告 GET/PUT 路由、PC 旧 API 封装、旧类型、旧页面逻辑、旧 seed 和 `ContentBanner`/`ContentNotice` 模型；小程序与测试统一使用 `content/pages/home`。
- 数据库：新增删除旧内容表的 migration；开发库执行前需完成本批备份和 schema 验证，已应用历史 migration 保留不改写。
- 验证：后端首页契约、四端精确引用检查、PC 内容 API 测试和类型检查；HBuilderX、微信开发者工具、真机和生产迁移仍需独立验收。
- 兼容边界：未正式运营阶段不保留旧接口别名、双写或隐式回退；现有统一内容页面 blocks 为唯一事实源。
- 回滚：通过开发库备份恢复被删除表数据，并回退本批代码与新增 migration；不执行生产回滚或发布。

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

# 2026-10-11（旧首页内容接口清理边界复核）

- 版本：content-cleanup-audit-2026.10.11.1
- 代码/schema/API：确认统一 `content/pages` 已是小程序主读取链路，但旧 `/v1/miniprogram/banners`、`/v1/miniprogram/notices` 仍被 PC API、契约测试、RBAC 测试和 smoke 使用；本批不删除，转为迁移后清除候选。
- 验证：完成全仓精确引用核对；此前误判“无调用方”的盘点结论已修正。
- 兼容边界：在调用方、数据表和测试迁移完成前保留旧接口，不新增调用；不得直接删除 `ContentBanner`/`ContentNotice` 读写链路。
- 回滚：本批仅修改盘点和契约说明，无数据库或运行接口变更。

# 2026-10-12（旧首页内容接口正式收口）

- 版本：`content-cleanup-final-2026.10.12.1`
- 当前事实：旧 `/v1/miniprogram/banners`、`/v1/miniprogram/notices` 及对应写入链路已完成清除；当前小程序首页统一使用 `content/pages/home`。`ContentBanner`、`ContentNotice` 运行模型已由 `20261011120000_drop_legacy_content_banner_notice` migration 删除。
- 文档修正：上一条 2026-10-11 记录保留当时的迁移前核查结论，不再作为当前状态；`docs/contract-sync.md`、项目分域盘点和本条记录共同构成当前依据。
- 验证：当前业务源码、四端 API、测试和契约文档精确检索未发现旧路由、旧封装或旧模型运行时引用；历史 migration 文件按治理规则保留，不作为运行实现。
- 兼容边界：不恢复旧兼容入口，不保留双读/双写；外部调用方若未来被证明存在，必须另立迁移契约，不直接恢复旧路由。
- 回滚：仅可通过前向迁移和新契约恢复业务能力；不得通过回滚或重放历史 migration 恢复已删除表，也不得修改 `_prisma_migrations`。

## 2026-11-26-content-decoration-mobile

- 日期为 2026-11-26。微信平台员工从工作台进入页面装修，按类型编辑图片、文案、路径和区块配置，调整顺序和启用状态，保存草稿、预览、发布、回滚、下线及归档。页面内置图片使用客户小程序资源的压缩预览，无法匹配的内置路径显示文字。
- `docs/contract-sync.md` 记录 `/api/ops/v1/content` 管理接口。微信与 PC 复用发布、审计、资源和版本实现，员工每次请求均校验在职平台角色和装修权限。数据库无迁移。
- 隔离用例 `tests/admin-content-operations.contract.test.ts` 共 12 项通过，覆盖两端生命周期、模拟 OSS 图片上传和员工撤权后的十个入口。移动端脚本及模板结构检查通过。需在 HBuilderX 中人工编译验证。
- 回滚可以撤销微信装修入口、路由注册、静态预览资源和对应契约记录，已经发布的页面可在版本记录中回滚。
