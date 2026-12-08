# 媒体资源模块变更记录

## v2026.12.08.6 · 目录展示与跨页全选

- 「全部素材」展示每项的所属目录，批量导入创建的目录立即出现在侧栏。在汇总或未分组视图上传文件夹时按来源目录分组，在具体目录内上传文件夹时归入当前目录。
- PC 可跨页全选当前目录、素材类型和筛选条件下的结果；翻页保留选择，切换筛选清空。沿用删除预检和每批 1000 项上限。页面调整可独立撤回。
- 已通过 lint、类型检查、PC 构建及隔离 Chromium 媒体流程验收。

## v2026.12.08.5 · 素材目录顶部操作

- PC 素材目录顶部纵向排列两个等宽等高的操作按钮，目录列表独立滚动，上传进度在按钮下方显示。Chromium 验证按钮尺寸、位置及批量导入流程，lint、类型检查和 PC 构建通过。调整限于 PC 页面布局，可独立撤回。

## v2026.12.08.4 · 大批量上传限流恢复

- PC 上传队列按每分钟 30 次的现有额度错开请求。目录创建或文件上传收到 429 时，队列显示等待状态并重试当前操作。无法读取等待时长时使用 60 秒。排队期间禁用同页其他上传入口。
- Chromium 隔离验收注入一次 429，验证等待提示及原批次两张图片成功回显。lint、类型检查和 PC 构建通过。改动限于 PC 的 HTTP 错误处理和素材上传队列，可独立撤回。

## v2026.12.08.3 · 按车型子目录批量导入

- PC 左侧「批量导入目录」按所选总目录的第一层子目录名创建或复用素材目录，更深层的图片和视频归入所属车型。总目录直属素材按总目录名归类，空目录跳过。重复导入会再次上传文件。
- Chromium 隔离验收验证两个车型、内饰子目录、同名目录复用与分类结果。lint、类型检查和 PC 构建通过。接口和数据库结构沿用现有实现，撤回范围为 PC 导入入口与分组逻辑。

## v2026.12.08.2 · 图片多选与大图预览

- PC 媒体中心支持一次选多张图片上传到当前目录。点击缩略图可查看大图，按 Esc 返回目录。部分文件上传失败时页面显示失败文件名，并刷新已上传的素材。
- Chromium 隔离验收验证同批两张图片入库、点击缩略图打开对应图片及 Esc 关闭。lint、类型检查和 PC 构建通过。本次沿用现有上传接口，回滚范围为 PC 媒体中心页面。

## v2026.12.08.1 · PC 目录内直接上传

- 新建目录后自动选中该目录，在右侧图片或视频页签即可上传对应类型的素材，也可上传整个文件夹。上传沿用现有目录 ID 和媒体接口。回滚入口位置仅涉及 PC 页面。
- Chromium 隔离验收通过新建目录、点击目录内上传图片、预览、刷新后重开目录和删除流程。媒体专项测试 6 项通过，lint、类型检查和 PC 构建通过。

## v2026.12.08 · 运营素材目录与引用保护

- 车型相册和富文本按车型归档，帮助文章按保存时的标题归档图片、视频，已选素材跨页面复用。
- 车辆封面可独立于相册保存。保存会归档封面草稿，并以 `image` 字段登记封面引用。车辆管理接口返回 `brandModelProfileId`，供编辑器定位同名车型的目录。
- 营地、旅游、门店、首页装修、特惠套餐及租车须知已接入业务素材归档。移动管理端运营入口支持手机上传与素材库选择，普通用户小程序继续使用手机选图。
- PC 删除增加预检、目录内容确认及按对象重试。迁移 `20261207000100_media_deletion_objects` 保存删除记录。接口和业务规则见 `docs/contract-sync.md` 与《跨端共享业务定义》。
- 在隔离 MySQL 验证文章及车型的对象路径、草稿晋升和相册顺序。12 月 8 日 00:31:49，HBuilderX 控制台记录移动管理端微信小程序增量编译成功，工作区微信产物含 `components/MediaSourcePicker.js`。手机选图、视频预览和保存回显仍待真机验收。
- 本批依次通过仓库 lint、类型检查、PC 构建和全量测试。后端 1,241 项通过、4 项跳过，PC 单测 916 项通过，Chromium 验收 34 项通过。
- 已备份本地 `daodao_dev`，仅执行 `20261207000100_media_deletion_objects`，并核对新表和迁移完成记录。备份为 `backend/storage/db-backups/daodao_dev-before-media-1796690327330.sql`。
- 经确认该桶仅由开发库使用，已按历史清单删除 204 个图片和视频对象，共 236,918,389 字节。逐键复查均返回 404，保留 2 个文本对象。该字节数来自删除前的对象大小，计费侧空间释放量尚未核验。
- 回滚前核对未完成的删除记录。数据库备份只覆盖业务数据，OSS 对象的恢复需要另行取得对象备份；此次未验证对象恢复能力。

## v2026.12.01-ui-direction-b-batch13 · 2026-12-01

- 按已确认的第十三批线框收口 PC 和移动管理端「媒体资源中心」。PC 工具条、业务筛选、上传目录、资源表格和五个抽屉采用方向 B。移动管理端顶栏使用旅途蓝白字，三个页签各沿用自己的页面结构。
- PC「上传文件夹」实心，「刷新」与工具条其余次要操作描边，「执行清理」保留警告色。「新建媒体文件夹」提示框沿用实心保存和描边取消。行内同步、引用和删除保留链接。「配置 OSS」继续跳转至系统配置 OSS 页签。
- 移动管理端「查询」实心，重置、新建文件夹、预览、查看业务引用、同步和删除描边。文件夹选择器和卡片下方的引用详情沿用原操作。批量上传以「上传未完成文件」为实心。存储与处理以「保存存储配置」为实心，目录、测试连接和查询处理任务为描边，执行清理使用警告色。方向 B 存储表单仅在媒体页启用。
- 更新内容、媒体、移动管理端三个模块的 CHANGELOG。「平台」及各端状态、类型与既有编码按源码保留。API、数据库结构及发布、归档、上传、清理和 OSS 同步等业务规则沿用原实现。
- 验证命令、退出码及定向测试结果记录在第十三批仓外交付说明。移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `bed5483d83edd37d29dad0182478fba58bb7e43b`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## 2026-10-14 · v2026.10.14-remove-dead-reference-write

- 版本/日期：`2026.10.14-remove-dead-reference-write-v1`，2026-10-14。
- 变更文档：本 CHANGELOG、`docs/contract-sync.md`、`docs/项目治理台账-2026-10-14.md`。
- 代码/schema/API：删除始终返回 410 的 `POST /api/admin/v1/media-library/assets/:id/references` 注册；旧请求现在返回 404。保留同资源 GET 引用查询及媒体清理、审计接口。数据库 schema 不变。
- 验证证据：先将契约测试改为预期 POST 404、GET 200，定向运行出现预期红灯（实际 410）；删除路由后同文件 5/5 通过，写入型测试使用每次新建的 `daodao_test_run_*` 临时库。
- 兼容边界：这是无生产调用的旧拒绝入口清理；未证明仓外不存在调用者。GET 查询与媒体业务引用写入服务不受影响。
- 回滚：如发现真实外部消费者需先确认其业务契约，再恢复路由及对应测试；不涉及数据库或 OSS 对象恢复。

## 2026-10-13 · v2026.10.13-isolated-http-oss

- 版本/日期：`2026.10.13-isolated-http-oss-v1`，2026-10-13。
- 变更文档：本 CHANGELOG；生产媒体契约和 schema/API 均未变。
- 代码/schema/API：隔离 HTTP 测试运行器为每次临时库运行启动独立本地 OSS 内存替身、测试 Bucket 和端口，并覆盖继承的 OSS 凭据；测试结束关闭替身。PC 媒体库浏览器测试按本次临时媒体地址检查预览和对象目录。正式上传路径、CI 替身、数据库结构与对外 API 不变。
- 验证证据：运行器单测 7/7；使用新建 `daodao_test_run_*` 库的 PC 媒体库 E2E 上传、预览、列举和删除通过。整个 PC 隔离 HTTP 批次 19/22，另有售后回调参数、托管车核验字段、付款交接文案三项失败，未归因于本替身，也不宣称整批通过。
- 兼容边界：该替身只用于隔离测试，不验证真实 OSS、CDN、微信/支付宝支付、HBuilderX 或真机；`daodao_dev` 与既有 `daodao_test` 未被改写。
- 回滚：回退隔离运行器与对应浏览器测试即可；不删除保留库或真实 OSS 对象。

## 2026-10-12 · v2026.10.12-database-topology-fact-correction

- **当前数据库事实**：本地 PostgreSQL 当前存在项目开发库 `daodao_dev`、隔离测试库 `daodao_test` 和系统库。此前 2026-10-09/10-10 历史条目中“测试库已删除/仅剩开发库”仅描述当时验收批次结束后的瞬时状态，不代表当前拓扑。
- **安全边界**：3001 后端当前连接 `daodao_dev`；不得对其执行 seed、reset 或可写契约测试。所有可写媒体验收必须显式使用与 HTTP 测试后端相同的 `_test` 数据库，并在结束后核对连接、备份和依赖后再决定是否回收临时库。
- **代码/schema/API**：本条不修改媒体代码、schema、API、OSS 对象或数据库；仅校正当前事实来源和历史记录语境。
- **验证**：只读数据库查询确认 `daodao_dev`、`daodao_test` 均存在且各有 188 条已完成 migration；项目治理基线、项目现状总览和 OSS 验收报告均已采用相同边界。
- **兼容与回滚**：历史验收记录保留原文用于审计；回滚仅需恢复本条文档，不涉及数据库或媒体对象。不得据历史条目直接删除 `daodao_test`、数据库卷或备份。

## 2026-10-11 · v2026.10.11-vehicle-detail-session-quota

- **代码/schema/API**：新增共享 `media-session-quota` 策略，只有 `vehicles/vehicle-models + detail` 草稿会话最多 50 张，其他域和用途仍最多 9 个；上传和 `promoteDraftAssets` 保存晋升共用策略。总大小仍为 100 MiB/会话，上传使用 `validateFile` 在持久化前校验实际字节，保存再次校验；数量超限文案明确为“车辆详情图片每个上传会话最多 50 张”。不新增 schema、migration、前端额度字段或会话拆分逻辑。
- **文档**：同步 `docs/contract-sync.md`、车辆模块及本版本记录，验收文件为 `outputs/vehicle-detail-quota-acceptance-20261011.json`。
- **验证**：后端 5 文件 60/60、PC 4 文件 23/23、根 lint/typecheck 通过。覆盖真实上传路由的两域第 50/51 张、其他用途第 9/10 个、上传前和保存时的 100 MiB/+1 字节，以及车辆/品牌型号 50 图片和独立视频的完整保存。权限和已有会话归属回归保持通过；本地服务及浏览器登录可用。
- **协作与验收边界**：Backend Architect 主责、Frontend Developer 调用方审计、Code Reviewer 独立审查，Codex 补齐审查提出的边界测试并执行最终验证。测试全部使用内存 fixture，未创建测试库、未写开发数据库；没有本轮真实 OSS 批量上传或并发额度验收。并发上传计数/累计大小竞态沿用既有边界，未扩大为会话串行化改造。
- **兼容与回滚**：响应和四端资料结构不变，既有实体直传不增加整篇详情 50 张总数限制，主图与详情用途继续独立。回退本批 helper、路由和晋升服务修改及测试/文档，不删除既有对象和数据。

## 2026-10-10 · v2026.10.10-vehicle-rich-content-media-contract

- **代码/schema/API**：车辆和品牌型号详情编辑器接入公开 `detail/video` 媒体上传；已有实体使用实体媒体接口，新建实体使用管理员草稿上传会话，保存时调用媒体晋升服务并重写稳定 URL。详情媒体只建立 `FileAssetReference(field=richContent)`，不写入主轮播字段。
- **保存与回滚**：车辆和品牌型号保存使用统一事务，全部草稿会话、资产、引用与业务写入一并提交；失败按 OSS move journal 逆序补偿，内部已补偿的移动不重复执行，允许同实体重试。媒体晋升后同时替换 assets URL 与正文 HTML；拦截缺会话草稿地址。无新增数据库迁移。
- **文档**：更新 `docs/contract-sync.md`、车辆模块 CHANGELOG，脱敏实测记录为 `outputs/vehicle-rich-content-acceptance-20261010.json`。
- **验证**：PC 105 文件 723 项、后端纯单元 4 文件 51 项通过；根 lint/typecheck、PC build 通过；浏览器真实 OSS 图片/视频上传、品牌型号/车辆新增/已有车辆更新保存与重新读取成功，主轮播保持独立、控制台无错误。临时验收记录和 4 个媒体对象已清理；当前仅 `daodao_dev`。
- **兼容边界与回滚**：运营归档说明继续使用私有附件，不开放公开内嵌媒体；旧 URL 不迁移、不双写。回退车辆/品牌型号媒体路由、晋升 helper 和 PC 上传接线即可，不删除既有 OSS 对象。

## 2026-10-10 · v2026.10.10-media-esa-private-access-closure

- **云配置/代码/schema/API**：在 ESA 站点 `180138363707608` 的媒体 host 新增 WAF deny `23482814`（首位启用）和私有缓存规则 `523640957411328`（顺序 1、bypass/no_cache、POST/stale 关闭）；原公开缓存规则移到顺序 2、其余值保留。Basic 使用 `http.request.uri`；四个 URI 前缀同时覆盖原文与编码私有目录，关闭三种真实百分号编码绕过。仅媒体域名两次 hostname/Force 刷新，未改业务代码、schema 或 API。
- **文档**：更新 `OSS-MEDIA-ACCEPTANCE-2026-10-09.md`、`OSS-MEDIA-INVENTORY.md`、`docs/contract-sync.md`、`docs/项目现状总览.md` 和 OSS 实施计划；新增脱敏证据 `OSS-CDN-ACCEPTANCE-2026-10-10.json`。修正此前 CDN 产品 not-belong 不能证明 ESA 账号归属的表述。
- **验证**：修复前合成私有对象 CDN 200/hash 一致、OSS 匿名 403；修复后 33 常规 + 140 编码矩阵无私有泄露（128 编码组合及额外 12 项均 403），公开普通/查询/编码读取 200/hash 一致，随机公开 key 404；实际 content 路由 + JWT + OSS + 模拟只读业务记录得到 401/403/200/hash、no-store/nosniff。两次刷新任务 Complete/100%，两个测试对象 OSS HEAD 404，公开缓存别名清理后 404。最终配置读回和脱敏 JSON 内容校验通过。
- **协作**：实际调用 Cloud Security Architect（`cdn_security_review`）复核公开官方资料、规则语法、编码、缓存顺序及验收；Codex 执行云操作与独立验收。Sequence=0 候选实际归一到末尾，改为完整配置 UpdateCacheRule Sequence=1，并以读回顺序确认。
- **边界与回滚**：`daodao_dev` 仅只读配置查询，无业务写入、迁移、seed/reset 或可写测试；凭据只在本机受保护 profile/目录中。媒体公开目录仍为 `public/*`；其他未来 `pr*` 公开根目录须重新审查。可停用新增规则并恢复原缓存顺序，但停用 WAF 会重新开放私有读取风险；缓存刷新无需回滚。生命周期自动删除、IDE/真机及生产第三方验收不在此 CDN 批次。

## 2026-10-10 · v2026.10.10-media-promotion-operations-and-acceptance-closure

- **代码/schema/API**：补齐媒体 promotion 管理路由契约覆盖：平台管理员状态/分页查询、失败任务单条重试成功、非平台角色 403 和 reason 2–300 字符校验；测试使用 service mock，不写项目数据库。应用现有 promotion 服务继续以业务记录、上传会话、资产锁、operation key 和引用状态执行 stale guard，并写入 `AdminAuditLog(action=media.promotion.retry)`。
- **文档**：更新 `README.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`docs/后续开发目标与执行计划.md`、`docs/modules/media/OSS-MEDIA-ACCEPTANCE-2026-10-09.md` 和 OSS 实施计划，统一写明应用内查询/重试/审计/权限已交付，独立 promotion 审计列表、死信批量处置、lastError 诊断和 reconciliation 指标仍未交付。
- **验证**：新增媒体 promotion 管理路由契约 5/5；交接证据中的完整 backend 回归 158 个测试文件 798/798、PC 媒体专项 5/5、backend/admin-console lint、typecheck 和 PC build 均通过。刷新 `codebase-index` 后 active branch catalog 为 `main / ready`、结构索引 26,432 chunks（本次两次增量索引共处理 2,375 个文件，删除 62 个过期 chunks）。
- **数据库与兼容边界**：测试运行器曾按默认行为重新创建 `daodao_test`，已立即停止并删除；当前复核只保留 `daodao_dev` 与 PostgreSQL 系统库。本批没有向 `daodao_dev` 写入数据，不迁移旧 URL/文件/OSS key，不增加长期兼容入口。
- **未完成边界与回滚**：CDN/源站私有对象匿名 200、生命周期自动删除的延迟复测、HBuilderX/微信开发者工具、真机、生产支付/君子签回调、生产迁移和独立 reconciliation 运维增强仍需后续/外部验收。生命周期规则本身已写入并回读。可按路由测试、文档和媒体服务批次回滚，不自动删除既有 OSS 对象。

## 2026-10-09 · v2026.10.09-media-promotion-gates-and-isolated-regression

- **代码/schema/API**：托管旧车申请增加 PostgreSQL advisory lock 并发幂等；promotion 首次执行后重新读取申请，首响应返回最新 `mediaStatus`；托管审核增加媒体完成门禁并返回中文 409；草稿媒体保留唯一文件名前缀，避免同一业务实体中的同名文件发生稳定 key 冲突。社区审核继续拒绝 `pending/failed` 媒体。
- **验证**：在一次性 `daodao_media_review_20261009_test` 中迁移、seed 并运行 `hosting.contract.test.ts` 8/8、`hosting-owner-car-guards.contract.test.ts` 8/8、`media-promotion.contract.test.ts` 4/4、`media-asset-service.test.ts` 24/24、`media-promotion-service.test.ts` 6/6，合计 50/50；临时库已删除，数据库核对仅剩项目库 `daodao_dev` 和 PostgreSQL 系统库。backend typecheck、backend lint、`scripts/run-backend-tests.test.mjs` 17/17 通过。
- **兼容边界与回滚**：新托管/社区媒体继续使用持久化 promotion 和资产引用，旧 URL、旧对象和历史记录不迁移、不双写；回滚按代码/迁移批次执行，不删除已创建 OSS 对象。根 `npm test` 因只保留 `daodao_dev` 的隔离数据库政策有意不运行。
- **未完成边界**：PC 媒体中心隔离 Chrome 上传、刷新、预览、目录和删除已完成；媒体中心以外业务页面、HBuilderX/微信开发者工具、真机、CDN 私有源访问控制、生命周期规则及生产/第三方回调仍需独立验收。

## 2026-10-09 · v2026.10.09-persistent-promotion-outbox

- **代码/schema/API**：新增 `MediaPromotionJob` 持久化晋升任务、请求参数摘要、租约、重试和失败状态；托管旧车与社区草稿发布在同一数据库事务中创建业务记录、占用上传会话并入队，OSS move 在事务外执行，短事务 finalize 稳定对象 key、`FileAssetReference`、会话绑定和业务媒体状态。晋升保留草稿对象生成的唯一文件名前缀，避免同名媒体覆盖；社区 finalize 同步写入稳定图片数组；同一操作键的参数漂移返回 409；过期清理跳过仍被 pending/processing job 持有的 promoting 会话；旧租约失败不能覆盖新租约。
- **验证**：隔离 `_test` 数据库执行 `media-promotion.contract.test.ts` 4/4、`community-media-promotion.contract.test.ts` 3/3、`hosting-owner-car-guards.contract.test.ts` 8/8，合计 15/15；现有 `community.contract.test.ts`、`admin-community.contract.test.ts`、`hosting.contract.test.ts` 合计 16/16；媒体服务单元 24/24、promotion 单元 6/6、exact-key 安全回归 4/4；backend typecheck 通过。所有可写契约库均在测试后删除，未写入 `daodao_dev`。
- **兼容边界与回滚**：新建上传会话和新社区/托管申请使用持久化 job；旧 URL、旧对象和历史业务记录不迁移、不双写。接口返回中的 `mediaStatus` 可能为 `pending` 或 `failed`，媒体未就绪时社区审核发布返回 409。回滚需按迁移和服务批次处理，不能只回退路由而删除已创建的 OSS 对象。
- **未完成边界**：CDN/源站仍把私有对象匿名暴露为 200，必须外部修复后复测；HBuilderX、微信开发者工具、真机、生产支付/电子签回调和生产迁移仍未验收。
## 2026-10-09 · v2026.10.09-oss-acceptance-report

- **文档**：新增 `OSS-MEDIA-ACCEPTANCE-2026-10-09.md`，记录 OSS 全域收口的分阶段状态、真实 OSS/Chrome 证据、`daodao_dev` 数据库边界、专业 Agent 输出和后续阻断项；同步 `docs/文档索引.md` 与 OSS 实施计划最终验收节点。
- **代码/schema/API**：本条不新增代码、schema 或 API；代码事实沿用本批 `moveOssObject` 幂等处理、托管事务 move journal、媒体会话清理和四端资产引用契约。
- **验证**：`npm run lint`、`npm run typecheck`、PC build、媒体服务 22/22、媒体/契约/售后定向 34/34、Playwright 用例列表和隔离 Chrome OSS 闭环均有结果证据；根 `npm test` 因会 seed 已删除的 `daodao_test` 未运行。
- **兼容边界与回滚**：不迁移旧 URL/文件/OSS key，不写 `daodao_dev`；报告和索引可独立回退。CDN 私有访问、进程崩溃最终一致性、生命周期策略和生产/第三方验收仍未完成。

## 2026-10-09 · v2026.10.09-oss-browser-acceptance

- **代码/schema/API**：OSS move 增加目标写入响应丢失后的目标内容核对、源删除响应丢失后的 404 探测和重复调用幂等处理；托管旧车申请为两次媒体晋升增加 move journal，外层 Prisma 事务回滚时按逆序补偿。新增 PC 媒体中心浏览器验收用例，覆盖上传、刷新、预览、OSS 目录和 UI 删除。
- **自动化验证**：`media-asset-service.test.ts` 22 项、媒体契约/售后契约合计 34 项通过；根 `npm run lint`、`npm run typecheck` 和 `npm run build --prefix admin-console` 通过。临时隔离浏览器验收 JSON 结果为 `upload:true, refresh:true, publicBytes:true, ossListed:true, uiDelete:true, ossDeleted:true`。
- **真实 OSS 证据**：使用随机命名的临时 PostgreSQL `daodao_media_e2e_a1b2c3d6_test`、端口 55433 和专用测试桶；迁移 183 项、seed、后端 readiness、PC Chrome 上传/刷新/PNG 字节读取/目录查看/删除及 OSS 对象消失均通过。测试容器、临时端口和对象已清理；从 `daodao_dev` 只读复制 OSS 配置，未向其写入。
- **兼容边界**：只增强 move 的网络响应幂等和托管事务异常回滚补偿；不迁移历史 URL、旧文件或旧 OSS key，不改变 `daodao_dev` 数据。浏览器用例仅适用于明确的临时 `_test` 数据库和专用 OSS 测试桶。
- **回滚与未验证边界**：代码可按本批服务、路由和测试文件回滚；补偿失败仍返回可重试错误。进程在外层事务提交前崩溃、完整 after-commit/outbox、CDN 私有源访问策略、HBuilderX/微信开发者工具、真机、生产支付/电子签回调和生产迁移仍未完成。

## 2026-10-09 · v2026.10.09-oss-reconciliation

- **代码/schema/API**：售后域允许费用发票、供应商结算和转账凭证用途；媒体会话禁止部分资产绑定；OSS 晋升失败时先完成对象回滚再恢复 `draft`，避免清理竞态；过期清理可对账陈旧 `promoting` 会话并删除草稿/正式两侧对象，OSS 不存在对象按幂等删除处理。未新增 schema，沿用现有 `status/updatedAt/owner` 字段。
- **自动化验证**：`media-asset-service.test.ts`、`media-contract.test.ts`、`aftersale-media-contract.test.ts` 共 31 项通过，覆盖回滚顺序、全量绑定、陈旧晋升清理和三种售后财务用途绑定；backend TypeScript 检查通过。
- **真实 OSS 证据**：使用专用测试桶创建唯一私有对象，SDK 读取字节与上传内容一致；匿名 CDN 请求返回 200、`text/plain`、23 字节且 SHA-256 完全一致，随机不存在 key 返回 404 XML；测试对象已在 finally 清理。该证据确认 CDN/源站公开暴露私有对象，需外部修复后复测。
- **兼容边界**：仅影响新会话和售后财务用途校验；历史 URL、旧文件和旧 OSS key 不迁移、不双写。当前只保留 `daodao_dev`，不对其执行可写测试；`daodao_test` 备份保留在 `outputs/database-backups/20261009-before-daodao-test-drop/`。
- **回滚与未验证边界**：代码可按本批文件回滚；已创建对象按测试 key 清理。外层业务事务在 OSS 晋升后回滚的 after-commit/outbox 一致性仍需后续专项收口；CDN/源站访问策略、浏览器上传刷新、HBuilderX/微信开发者工具、真机、生产支付/电子签回调和生产迁移仍需独立验收。

## 2026-10-09 · v2026.10.09-oss-closure-acceptance

- **代码/schema/API**：私有媒体读取补齐订单异常、车辆运营和托管签署资料的真实业务外键与 exact key 约束；媒体库 folder/sync/delete/cleanup audit 增加平台私有范围门禁；删除使用锁定事务客户端；上传 promotion 与过期清理增加会话抢占、失败回滚顺序、全量资产绑定、陈旧 `promoting` 会话对账和锁后复核，防止并发与崩溃产生孤儿草稿对象；补齐售后 `invoice`、`settlement`、`transfer-proof` 私有用途白名单和媒体安全回归。
- **自动化验证**：后端媒体/上传/引用/售后/财务 8 个文件 65 项，媒体库/履约/服务工单 3 个文件 13 项，媒体引用安全 11 项，媒体库私有权限 1 项，后端 typecheck 通过。
- **真实 OSS 证据**：专用测试桶中用户驾驶证、支付转账凭证业务目录上传 2/2、应用鉴权读取 2/2、跨账号 403 2/2、OSS endpoint 匿名 403 2/2、ACL private 2/2、清理 2/2；补做的唯一对象内容核验确认 CDN 匿名 200 返回内容与私有对象字节/hash 完全一致，随机不存在 key 返回 404，已确认存在私有对象公开暴露；生命周期规则查询未发现规则。CDN/源站访问控制修复仍为阻断项。
- **数据库与兼容边界**：停止测试/服务进程并核对连接后删除本地 `daodao_test`，运行时只保留 `daodao_dev`；不对 `daodao_dev` 运行可写测试。只覆盖新上传资产，历史 URL、本地文件和旧 OSS key 不迁移、不双写、不保留兼容入口。
- **回滚与未验证边界**：代码/迁移按发布前置回滚，已创建对象按 key 和引用状态人工清理；CDN 访问控制修复、浏览器/HBuilderX/微信开发者工具/真机、微信/支付宝生产支付、君子签生产回调和生产数据库迁移仍需独立验收。

## 2026-10-08 · v2026.10.08-oss-global-closure

- **代码/schema/API**：车辆运营与退役附件只接收 `assetIds`，按 `private/vehicles/{vehicleId}/attachment` 校验并建立运营记录引用；订单异常上报、支付转账凭证和用户驾驶证资产改为按 OSS 配置前缀精确匹配，拒绝 URL、错实体和目录穿越。私有媒体读取按订单、车辆、联系人、履约任务的真实引用、账号归属和门店/城市范围授权，移除仅凭 `uploadedBy` 的已绑定资产放行。
- **测试**：PC 车辆运营 API/页面定向测试 26 项通过；后端订单/支付/售后/车辆专项测试及媒体引用安全测试通过；后端 typecheck 通过。真实 OSS 桶、浏览器上传和移动端/小程序真机仍未验收。
- **兼容边界**：只约束本版本新上传；历史 URL、文件和 OSS 对象不迁移、不双写、不保留长期兼容入口。测试写入仅使用 `daodao_test`。
- **回滚**：回退对应路由、读取授权和测试契约，并按迁移回滚策略处理新增数据库字段；不自动删除已经生成的 OSS 对象。


## 2026-10-07 全项目 OSS 续接计划基线

- 版本：2026.10.07-media-continuation-plan
- 文档：更新 `docs/superpowers/plans/2026-10-07-oss-media-storage.md` 的当前状态、授权/引用安全门禁、草稿生命周期、四端剩余工作和本地验收退出条件。
- 代码/schema/API：本次没有实现变更。
- 验证：对照现有计划、媒体模块变更记录、OSS 四端入口清单、SDD 进度及 codebase-index 定位结果；未运行测试。Docker 和本地后端 `/ready` 当前不可用，真实 OSS 测试桶也尚未确认。
- 兼容边界：只针对新上传资源；旧资源、旧 URL、旧 OSS 对象不迁移、不兼容、不双写；真实 Bucket 未确认是专用测试环境前不执行上传。
- 回滚：仅需回退上述计划状态/阶段说明和本条计划记录，不涉及数据库或 OSS 对象。

## 2026-10-07 内容装修媒体按页面归档

- 版本：2026.10.07-media-content-decoration-upload
- 代码/API：内容装修上传接口在带 `pageKey` 的新调用中使用公共 OSS descriptor，按 `public/content-pages/{pageKey}/{purpose}` 写入并返回 `assetId`；PC 首页装修上传调用改为携带页面稳定标识，并在区块配置同时保存 `imageAssetId`。发布校验拒绝非 `/static/` 且没有资源 ID 的媒体 URL。
- 验证：backend 与 PC 管理端 typecheck 通过；全量后端测试受现有履约/验收失败和本机测试库凭据不匹配影响，未作为本域通过证据；codebase-index 刷新后 ready（26,063 structural chunks）。
- 兼容边界：旧资源、旧 URL 和旧目录不迁移；无 pageKey 的旧上传调用仍保留给待清理测试契约，管理端新调用全部走 descriptor。
- 回滚：回退内容上传路由、PC API 和区块 assetId 校验即可；不删除已经生成的 OSS 对象。

## 2026-10-07 媒体用途域策略收口

- 版本：2026.10.07-media-purpose-policy
- 代码/API：新增业务域与媒体用途白名单；草稿会话创建前校验域/用途组合，继续禁止通用会话创建私有财务、证件、履约、合同等媒体。
- 验证：媒体契约和会话安全专项共 7 项通过；后端 typecheck 通过。
- 兼容边界：仅约束新上传会话；旧资源、旧 URL 和旧目录不迁移、不兼容。
- 回滚：回退用途白名单和会话校验即可，不删除 OSS 对象。

## 2026-10-07 OSS 媒体路径不创建本地正式目录

- 版本：2026.10.07-media-no-local-formal-directory
- 代码：带 `mediaDescriptor` 的正式媒体上传在 OSS 分支完成前不创建本地上传目录；仅保留本地目录行为给明确的旧非 descriptor 路径。
- 验证：媒体资产服务 6 项、媒体契约 3 项、会话安全 4 项通过；后端 typecheck 通过。
- 边界：本次不迁移旧本地资源，也不改变尚未切换到 descriptor 的旧入口；这些入口仍在后续业务域任务中收口。
- 回滚：回退上传函数分支即可，不影响已上传 OSS 对象。

## 2026-10-07 履约验收工单和静态托管私有媒体

- 版本：2026.10.07-media-private-fulfillment-acceptance
- 代码/API：履约证据、服务工单证据、车辆验收照片/纸签和静态托管媒体改用私有 OSS descriptor；目录分别为 `private/fulfillment/{taskId}/evidence`、`private/service-work-orders/{id}/evidence`、`private/vehicle-acceptance/{taskId}/{photo|paper}`、`private/static-parking/{id}/{purpose}`。验收和静态托管读取改为后端鉴权后按 `objectKey` 从 OSS 读取。
- 验证：后端 typecheck 通过；codebase-index 已刷新并 ready。旧合同测试中 22 项通过、8 项仍因测试期待本地文件或未配置可写 OSS 而失败，需在测试 OSS fixture/mock 接入后修正并补跑，不能视为全量验收通过。
- 兼容边界：旧本地验收文件不迁移；新入口不再回退本地；敏感媒体不返回永久公开 URL。
- 回滚：回退新 descriptor 和读取分支；不删除已有 OSS 对象。

## 2026-10-07 车辆车型与内容装修实体媒体

- 版本：2026.10.07-media-vehicle-content-entity-upload
- 代码/API：车辆和品牌车型新增按实体 ID 的图片/视频上传入口，分别写入 `public/vehicles/{vehicleId}/{purpose}` 与 `public/vehicle-models/{modelId}/{purpose}`，并记录 `FileAssetReference`；内容装修上传要求 `pageKey` 和用途，写入 `public/content-pages/{pageKey}/{purpose}`，不再对正式内容上传回退本地路径。
- 验证：车辆和 PC 管理端 typecheck 通过；车辆专项测试因 `daodao_test` 被已有测试进程占用未能启动，需释放占用后补跑。内容 API 定向测试通过；后端内容旧上传合同需改为可写 OSS fixture 后再验收。
- 兼容边界：旧车辆/内容 URL 和旧文件不迁移；新入口不接受没有稳定实体 ID 的正式上传。
- 回滚：回退实体上传路由和内容上传 descriptor 分支；不删除已生成 OSS 对象。

## 2026-10-07 PC 门店媒体上传控件

- 版本：2026.10.07-media-store-console-upload
- 代码/API：门店配置页增加封面、相册和位置辅助图上传；新建门店保存后可继续上传；上传成功回显并刷新门店数据，失败可重试并保留未保存表单。
- 验证：门店媒体及相关页面定向测试 33 项通过；PC typecheck、eslint --quiet、git diff --check 通过。
- 兼容边界：仅处理新上传；旧门店 URL 和旧对象不迁移、不新增兼容逻辑。
- 回滚：回退门店页面和页面逻辑上传控件即可；不删除已生成 OSS 对象。

## 2026-10-07 门店实体图片上传

- 版本：2026.10.07-media-store-entity-upload
- 代码/API：新增 `POST /api/v1/stores/:id/images/upload`（PC 管理端映射为 `/admin/v1/stores/:id/images/upload`），按 `cover`、`gallery`、`location` 用途写入 `public/stores/{storeId}/{purpose}`；上传成功后在门店事务内更新图片数组并写入 `FileAssetReference`，复用门店数据范围校验。
- 验证：后端 typecheck 通过；媒体契约测试 2 项通过；PC typecheck 通过；codebase-index 刷新后为 ready（26,035 structural chunks）。真实 OSS 上传和浏览器门店页面控件仍待测试环境验收。
- 兼容边界：只影响新实体上传；旧门店图片 URL 不迁移、不兼容、不双写。现有门店 URL 编辑入口仍待后续按新契约收口。
- 回滚：回退门店上传路由、PC API 方法和 `location` 用途契约即可；不删除已生成 OSS 对象。

## 2026-10-07 四端媒体入口代码矩阵补全

- 版本：2026.10.07-media-entry-matrix
- 文档/API：在 `OSS-MEDIA-INVENTORY.md` 增加基于当前后端、PC 管理端、小程序和移动管理端源码的实际上传入口、当前状态和剩余改造项；补充门店、内容装修、评价、众筹/特惠、商城销售、售后、服务工单、车辆验收、静态停放、合同和生成类媒体等入口。
- 范围边界：只处理本版本后的新上传；旧本地文件、旧 OSS 对象、旧 URL 和旧目录不迁移、不兼容、不双写。前端随版本发布的静态资源不作为业务 OSS 媒体。
- 验证：通过源码入口检索与现有媒体契约/路由对照；该矩阵是后续执行和验收基线，不代表矩阵中所有域已经完成 OSS 改造。
- 回滚：仅回退文档即可；不影响运行时和已上传对象。

## 2026-10-07 PC 营地与旅游上传控件

- 版本：2026.10.07-media-console-entity-upload
- 代码/schema/API：PC 管理端营地和旅游资源页新增本地图片上传控件，调用实体上传接口并显示归档后的资源；API 返回 `assetId`、URL 和更新后的业务对象。
- 验证：营地/旅游 API 与资源页测试共 30 项通过；PC typecheck 通过；codebase-index 已刷新并 ready。
- 兼容边界：保留媒体中心选择和旧 URL 添加入口；本次只新增新上传路径，不迁移旧资源。
- 回滚：回退两个页面上传控件和 API 方法即可；不删除已上传对象。

## 2026-10-07 营地与旅游实体媒体上传入口

- 版本：2026.10.07-media-campsite-tour-upload
- 代码/schema/API：新增 `POST /api/v1/campsites/:id/images/upload` 和 `POST /api/v1/tours/:id/images/upload`；上传使用 `public/campsites/{id}/{purpose}`、`public/tours/{id}/{purpose}` 稳定目录，成功后更新相册/封面并写入 `FileAssetReference`。
- 验证：营地管理契约 6 项、旅游管理契约 6 项、营地业务契约 6 项、旅游业务契约 5 项通过；后端 typecheck 通过。
- 兼容边界：保留既有 URL 管理接口；新上传入口返回 `assetId` 和 URL，旧资源不迁移。
- 回滚：回退两个上传路由即可；不删除已生成 OSS 对象。

## 2026-10-07 营地图片引用归档与财务 OSS 私有读取

- 版本：2026.10.07-media-campsite-private-read
- 代码/schema/API：营地创建、编辑、封面、相册排序和删除流程会为已上传资产写入 `FileAssetReference`；分润、供应商结算和供应商退回凭证在 OSS 存储时通过 object key 读取，不再强制按本地路径读取。
- 验证：营地管理契约 6 项、营地业务契约 6 项、媒体服务与私有读取定向测试通过；后端 typecheck 通过。
- 兼容边界：只为新写入或能匹配现有 `FileAsset.url` 的资源建立引用；未迁移旧文件，未改变旧 URL。
- 回滚：回退营地引用同步和私有读取分支即可；不删除历史本地文件或 OSS 对象。

## 2026-10-07 OSS 全项目媒体存储设计与契约基础

- 版本：2026.10.07-media-oss-contract-foundation
- 代码/schema/API：新增统一媒体域、用途、可见性和稳定 OSS key builder；扩展 `FileAssetReference` 的 `purpose`、`sort`、`visibility` 字段及索引；媒体中心引用接口支持新的复合唯一键。
- 验证：媒体契约与 key builder 5 项测试通过；媒体库服务测试 2 项通过；`backend` typecheck 通过；测试库已应用 `20261007100000_media_asset_reference_metadata` 迁移；codebase-index 已刷新并恢复 ready。
- 兼容边界：只为新上传资源提供新契约；旧文件、旧 URL 和旧 OSS key 不迁移、不重命名、不增加长期兼容层。
- 回滚：回退媒体 key、引用字段和媒体中心引用接口，并回滚新增迁移；不删除或改写历史文件对象。

## 2026-09-27 媒体中心目录浏览

- 版本：2026.09.27-media-directory-browser
- 代码/schema/API：新增媒体目录内容接口；媒体中心按 `relativePath` 聚合子文件夹，顶层先展示目录，点击目录后展示当前目录文件，并提供面包屑返回上级；根目录文件单独保留。
- 验证：管理端媒体页面测试、管理端类型检查、后端类型检查和媒体 API 契约测试通过。
- 兼容边界：旧资产没有目录路径时继续显示在根目录；OSS 上传对象结构和删除流程不变。
- 回滚：回退目录接口和媒体页面目录浏览逻辑即可恢复平铺列表。

## 2026-09-27 OSS 删除一致性与后端重建

- 版本：2026.09.27-media-oss-delete
- 代码/schema/API：媒体资产删除会先删除对应 OSS `objectKey`，成功后才删除数据库记录；OSS 删除失败时返回错误并保留资产记录；本地资产同步清理本地文件。后端容器已使用最新源码强制重建并通过就绪检查。
- 验证：后端和管理端 TypeScript 检查通过；媒体页面、媒体 API 契约测试通过；`http://127.0.0.1:3001/ready` 返回 `status=ready`。
- 兼容边界：只有带 `objectKey` 或标记为 OSS 存储的资产才调用 OSS 删除；旧的数据库孤儿对象不会被自动扫描删除。
- 回滚：回退删除服务和路由即可恢复旧行为；不自动恢复已删除 OSS 对象。

## 2026-09-27 OSS 目录上传保留相对路径

- 版本：2026.09.27-media-relative-path
- 代码/schema/API：目录上传发送 `webkitRelativePath`；媒体资产新增 `relativePath` 索引；OSS 对象 key 按上传目录生成，媒体列表展示并支持搜索原目录索引；同步上传沿用该目录结构。
- 验证：管理端媒体页面测试、后端媒体契约测试、Prisma 生成和类型检查通过；真实 OSS 对象目录仍需现场上传验收。
- 兼容边界：旧资产没有相对路径时继续使用原有 key 规则；上传目录中的非图片/视频文件仍会跳过。
- 回滚：回退页面、上传字段、资产字段和迁移即可恢复原上传行为；不自动删除已生成 OSS 对象。

## 2026-09-27 文件夹上传与目录可见性修复

- 版本：2026.09.27-media-folder-upload
- 代码/schema/API：媒体中心新增文件夹目录可见区、目录选择上传（逐文件复用现有媒体上传接口）；新建文件夹成功后立即合并并刷新目录，空文件夹也可见；后端文件夹 API 契约保持不变。
- 验证：管理端媒体页面契约测试、类型检查和相关后端媒体契约测试通过；未执行真实浏览器批量选择和生产 OSS 数据验收。
- 兼容边界：目录层级不会写入新的资产字段，所选目录内的图片和视频上传到媒体库后可按现有文件夹规则归档；非媒体文件会被跳过。
- 回滚：回退媒体页面和页面契约测试即可恢复原上传入口，不影响已创建文件夹或已上传资产。

## 2026-09-27 OSS 快速连接配置

- 版本：2026.09.27-console-governance
- 代码/schema/API：媒体中心新增“配置 OSS”和“测试连接”快捷入口；对象目录、媒体同步和媒体上传优先使用系统管理中的 OSS 配置。
- 验证：媒体 API 契约测试 2 项、管理端系统 API 测试 7 项通过；后端和管理端 typecheck 通过。
- 兼容边界：OSS 未配置或连接失败时保留本地上传及待同步状态；真实 Bucket、网络策略和 CDN 可达性仍需环境验收。
- 回滚：回退媒体快捷入口、连接测试 API 和 OSS 配置读取逻辑；保留已上传本地文件。

## 2026-09-27 资产文件夹与引用中心

- 版本：2026.09.27-console-governance
- 代码/schema/API：删除历史旅游图片 URL 整理接口；新增媒体文件夹、按文件夹筛选、资产移动和引用保护；新增迁移 `20260927080000_media_asset_folders`。
- 验证：Prisma generate、开发库迁移、管理端类型检查通过；媒体 API 与页面测试保留上传、预览、OSS 同步和删除保护覆盖。
- 兼容边界：资产 URL 仍由媒体资产记录产生，业务页面应引用资产 ID；真实 OSS 凭证和生产对象迁移未执行。
- 回滚：回退媒体页面/API和迁移，不删除已有本地文件。
## 2026-10-07 全项目媒体入口盘点

- 新增 `OSS-MEDIA-INVENTORY.md`，按四端业务入口盘点营地、旅游、门店、车辆、社区、评价、内容装修、帮助、商城、财务、履约、验收、静态停放、售后、合同、用户资料和证件等新媒体对象。
- 明确本版本只处理新上传资源；旧文件、旧 URL、旧目录不迁移、不兼容、不双写。
- 验证边界：该文档是代码执行的范围基线，不代表清单中的所有入口已经完成 OSS 改造。

## 2026-10-07 草稿上传会话

- 版本：2026.10.07-media-upload-session
- 代码/schema/API：新增 `MediaUploadSession` 和 `FileAsset.uploadSessionId`；新增 `/api/v1/media-upload-sessions` 创建、上传和绑定接口；无实体 ID 时使用 `public/private/draft/{sessionId}/{purpose}`。
- 验证：测试库迁移成功；媒体 key、上传认证契约和后端 typecheck 通过。
- 兼容边界：只服务新上传；旧资源不迁移。过期清理调度和各业务页面接入尚未完成。
- 回滚：回退会话路由和迁移；不删除已生成对象，需按对象 key 进行人工清理。

## 2026-10-07 用户资料上传归档

- 版本：2026.10.07-media-user-upload
- 代码/schema/API：头像、身份证、驾驶证和营业执照上传改用用户实体目录和 OSS descriptor，响应新增 `assetId`；私有证件不生成公开 URL。
- 验证：后端 typecheck 通过，未认证上传契约继续返回 401。
- 兼容边界：仅影响新用户资料上传；转账凭证仍待支付记录绑定阶段改造，旧资料不迁移。
- 回滚：回退用户上传 descriptor 分支；不删除已经创建的 OSS 对象。

## 2026-10-07 草稿会话权限收口

- 版本：2026.10.07-media-session-security
- 代码/schema/API：普通用户草稿会话仅允许社区/评价；PC 管理端允许公共内容域；财务、合同、证件等私有域必须由具体业务接口创建。通用客户端绑定接口停止写入任意业务引用，私有读取仅允许真实上传者或 `users` 归属引用，并添加 `private, no-store` 和 `nosniff` 响应头。
- 验证：新增安全契约 4 项通过；后端 typecheck 通过。
- 兼容边界：这是新上传会话的权限边界；各业务后续需在保存事务内完成绑定，旧引用不迁移。
- 回滚：回退会话权限路由和读取入口；不开放通用任意绑定。

## 2026-10-07 社区图片类型与 OSS 失败策略

- 版本：2026.10.07-media-community-upload-guard
- 代码/schema/API：社区图片上传现在只接受 JPG、PNG、WebP，使用公共 OSS descriptor 并返回 `assetId`；OSS 不可用时直接返回 503，不创建本地正式媒体。
- 验证：社区契约、上传认证、媒体会话安全定向测试共 11 项通过。
- 兼容边界：旧社区 URL 不迁移；帖子级 `postId` 草稿绑定仍待社区发布事务接入。
- 回滚：回退社区上传入口；不恢复本地回退行为。

## 2026-10-07 转账凭证私有 OSS 归档

- 版本：2026.10.07-media-payment-proof-private
- 代码/schema/API：转账凭证上传要求 `orderNo`，校验订单归属后写入 `private/payments/{orderId}/transfer-proof`，使用图片白名单和私有 ACL；小程序转账页已携带订单号。
- 验证：后端 typecheck 和上传认证契约通过；真实 OSS 上传及支付页面端到端验收待测试环境配置 OSS 后执行。
- 兼容边界：旧凭证 URL 不迁移；未提供订单号的旧调用会返回 400。
- 回滚：回退上传路由和小程序 query 改动；不恢复本地公开凭证上传。

## 2026-10-07 转账凭证资产引用

- 版本：2026.10.07-media-payment-proof-asset-reference
- 代码/schema/API：`TransferProof` 新增 `assetIds`；新提交优先校验订单归属和 `private/payments/{orderId}/transfer-proof` 资产归属并保存资产 ID；小程序提交接口已发送 `assetIds`。
- 验证：新增迁移已应用到 `daodao_test`；Prisma Client 重新生成；后端 typecheck 和上传/安全定向测试通过。
- 兼容边界：历史 `imageUrls` 不迁移；管理端凭证预览和业务级私有读取仍需下一阶段接入。
- 回滚：回退 `assetIds` 字段和新提交分支；不删除已上传私有对象。

## 2026-10-07 转账凭证审核预览入口

- 版本：2026.10.07-media-payment-proof-preview
- 代码/schema/API：订单响应增加 `assetIds`；新增受 `payment.review` 权限保护的 `/api/v1/payments/transfer-proof-assets/:id/content` 私有读取入口，并限制对象必须位于 `private/payments/`。
- 验证：后端 typecheck 通过；未认证预览请求返回 401；真实 OSS 管理员浏览器预览待环境验收。
- 兼容边界：旧 `imageUrls` 继续按历史数据读取，新提交走 `assetIds`；后台页面的带授权 Blob 预览仍需接入。
- 回滚：回退订单响应字段和预览路由，不删除已上传私有对象。

## 2026-10-07 PC 转账凭证私有预览

- 版本：2026.10.07-media-payment-proof-console-preview
- 代码/schema/API：PC 订单详情新增带登录态的 Blob 预览组件，读取 `/v1/payments/transfer-proof-assets/:id/content`；保留历史 `imageUrls` 展示并新增 `assetIds` 类型归一化。
- 验证：PC 定向测试 1 项通过，PC typecheck 通过；真实 OSS 管理员预览待环境验收。
- 兼容边界：历史公开 URL 仍可展示，新私有凭证只使用资产 ID；未改动旧文件。
- 回滚：回退预览组件和资产 ID 展示分支，不删除私有对象。

## 2026-10-07 媒体草稿清理 dry-run 与审计

- 版本：`media-oss-2026.10.07.6`
- 代码/API：媒体中心新增 `POST /admin/v1/media-library/cleanup`，默认 dry-run 检查过期、未绑定且无引用的草稿会话；平台管理员可执行清理，清理结果写入 `AdminAuditLog`。新增 `GET /admin/v1/media-library/cleanup/audit` 查看清理记录，PC 媒体中心增加检查、执行和审计结果视图。
- 验证：媒体中心契约 5/5、backend typecheck、PC typecheck 通过；全量后端 149 个文件、723 个测试通过。
- 兼容边界：清理只处理过期上传会话及其 OSS 对象，不扫描、迁移或删除历史本地文件和历史 OSS 对象；真实测试桶仍待单独确认。
- 回滚：回退媒体中心清理路由、PC 操作控件和审计查询即可；已删除对象不自动恢复，失败项保留在结果中等待下一周期重试。
# 2026-10-07（OSS 媒体域收口补充）

- 版本：media-oss-2026.10.07.2
- 变更文档：`OSS-MEDIA-INVENTORY.md`、`docs/superpowers/plans/2026-10-07-oss-media-storage.md`
- 代码/API：帮助文章正文媒体新增 `/admin/v1/help/articles/:id/assets/upload`；租车须知正文媒体新增 `/v1/rules/rental/assets/upload`；富文本编辑器改为注入业务上传器并在节点中保存 `assetId`；评价图片上传改为 OSS descriptor。
- 兼容边界：仅覆盖本版本新上传；旧本地文件、旧 OSS 对象和旧 URL 不迁移、不兼容、不双写。新建帮助文章或规则区块必须先有稳定实体标识再上传正文媒体。
- 验证：backend/admin-console typecheck 通过；admin-console eslint 通过。backend eslint 仍受既有 `media-key.ts` 控制字符规则报错影响，未将该无关问题混入本次改动。
- 回滚：回滚业务路由和前端上传器即可；新 OSS 对象按资产引用清理策略处理，不回滚历史对象。

## 2026-10-07 四端媒体入口复核与隔离测试运行器修复

- 版本：media-oss-2026.10.07.3
- 变更文档：`OSS-MEDIA-INVENTORY.md`；补充小程序、移动管理端、PC 管理端和生成类媒体入口清单，并明确仍遗留的旧字段调用方是待收口契约。
- 代码/API：复核 `scripts/run-backend-tests.mjs` 的显式 `TEST_DATABASE_URL` 优先级；不在每次测试前强制重生成 Prisma Client，避免 Windows 上被运行中的后端锁定引擎文件。
- 验证：`node --test scripts/run-backend-tests.test.mjs` 17 项通过；使用 `TEST_DATABASE_URL` 在 `daodao_test` 上运行 memory OSS 测试 3 项通过；backend typecheck 通过。
- 兼容边界：不迁移旧资源、不保留旧本地上传回退；当前仍有部分履约、售后和活动/合同调用方待完成 assetId 化。
- 回滚：可回退测试运行器的 Prisma generate 步骤和文档；不删除测试库或 OSS 对象。

## 2026-10-07 媒体中心引用查询

- 版本：media-oss-2026.10.07.4
- 代码/API：媒体中心资产列表新增 `domain`、`entityId`、`purpose`、`visibility`、`ownerType`、`ownerId` 筛选；返回每个资产的 `FileAssetReference`；新增单资产引用查询接口；已引用资产继续禁止删除。
- 验证：backend typecheck 通过；媒体中心 API 契约和真实 OSS 查询仍待测试桶验收。
- 兼容边界：只查询本版本资产引用；不迁移历史对象或历史 URL。
- 回滚：回退筛选和引用查询路由，不删除 OSS 对象。

## 2026-10-07 履约媒体契约收口

- 履约完成结果、检查项、异常记录统一使用 `assetIds`，拒绝新 URL、本地临时路径。
- 托管车辆入场资料统一使用 `imageAssetId`、`photoAssetIds`、`signatureAssetId`、`contractFileAssetId`。
- 履约上传接口使用 `private/fulfillment/{taskId}/...` OSS 目录；完成提交事务校验上传者、OSS 存储和任务目录，并写入 `FileAssetReference`。
- 移动管理端现场工具上传后只保留资产编号，完成提交不再发送永久 URL。
- 回滚：开发阶段新提交按最新资产契约处理；旧 URL 不提供兼容入口。

## 2026-10-07 OSS 媒体全域收口续接

- 版本：`media-oss-2026.10.07.5`
- 变更文档：`docs/superpowers/plans/2026-10-07-oss-media-storage.md`、`docs/modules/media/OSS-MEDIA-INVENTORY.md`、`docs/contract-sync.md`、`跨端共享业务定义.md`。
- 代码/API/schema：补齐媒体库组合筛选、引用详情和删除保护；增加草稿上传会话过期清理 worker 与 OSS/数据库补偿；社区草稿会话迁移到帖子稳定目录并绑定引用；评价创建/更新统一 `imageAssetIds`；移动端静态停放私有预览、PC 售后文件控件与私有授权预览、工单操作记录引用、特惠活动按活动 ID 上传、众筹管理字段统一 `thumbnailAssetId/imageAssetIds`。
- 验证：`daodao_test` 定向后端媒体服务/会话/媒体库 24 项、社区/媒体库/评价 10 项、特惠 4 项、售后完整契约 14 项通过；PC 售后 API/页面 28 项、移动端静态停放 31 项、众筹页面 10 项、小程序媒体单测 5 项通过；backend/admin/mobile typecheck 与相关 ESLint 通过。
- 兼容边界：只覆盖本版本新上传；旧本地文件、旧 URL、旧 OSS key 和既有附件不迁移、不双写；当前仅图片评价和图片社区媒体；售后费用凭证 PDF 专用上传、合同媒体、真实 OSS 测试桶、浏览器/HBuilderX、真机和生产联调不在本条验收证据内。
- 回滚：回退对应业务上传器、会话 worker、引用绑定和筛选接口；不删除已创建 OSS 对象，按对象 key 和引用状态人工清理或重试。

## 2026-10-07 小程序媒体契约验收边界

- 版本：`media-oss-2026.10.07.7`
- 代码/API：小程序 P0 真实 API 契约夹具改用有效 PNG 魔数和图片 MIME；证件、评价和转账凭证断言 `assetId`，转账凭证上传带订单号并提交 `assetIds`；私有媒体 URL 为空时通过鉴权读取契约确认。
- 验证：本地 OSS 协议模拟端下 P0 契约 7/7、小程序 UI 133/133、P1 社区和支持契约通过；未配置 OSS 时媒体上传按预期返回 503，确认无本地正式媒体回退。
- 兼容边界：托管旧车申请仍要求 `licenseImage`/`photos` 永久 URL，无法接收私有驾驶证 `assetId`；该历史页面与接口迁移是后续独立节点，不能以本条证据宣称小程序四端媒体契约全量完成。真实 OSS Bucket、浏览器/HBuilderX 和真机未验证。
- 回滚：回退小程序契约夹具即可；不回退已完成的后端私有媒体策略，也不恢复本地正式媒体回退。
# 2026-10-08 托管旧车媒体全域收口

- 版本：`media-oss-2026.10.08-hosting-owner-car`
- 变更文档：`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`、`docs/superpowers/plans/2026-10-07-oss-media-storage.md`。
- 代码/schema/API：自有车托管申请由 `licenseImage/photos` 迁移为私有草稿会话产生的 `licenseAssetId/photoAssetIds`；申请提交校验会话归属、用途、数量、私有 OSS 存储并在事务内提升稳定 key、创建 `FileAssetReference`。履约核验的 `completionResult`、检查项和 `assetIntake` 统一使用 `assetIds`、`photoAssetIds`、`signatureAssetId`、`contractFileAssetId`。PC、小程序、移动管理端均通过鉴权媒体接口读取私有内容，不保存永久公开 URL。
- 数据迁移：`20261008100000_hosting_owner_car_media_assets` 按预运营规则直接清理旧托管申请及其引用并删除旧 URL 字段；不创建 legacy 资产、不双写。车辆绑定运营模块的历史合同 URL 字段属于独立契约，本批未扩展迁移。
- 验证：后端定向 39/39，完整后端 149 文件/723 项，PC 托管定向 27/27、完整 PC 99 文件/693 项，移动管理端单元 193/193、小程序 UI 133/133；根 `lint`、`typecheck` 通过。真实 API smoke 在临时隔离后端上通过；小程序 P2 真实 API 契约因未配置可写测试 OSS 未执行。真实 OSS 桶、浏览器上传、HBuilderX、真机和生产环境仍未验证。
- 兼容边界：旧托管 URL、旧本地文件和旧 OSS 对象不迁移、不兼容、不双写；正式媒体 OSS 不可用时失败且不回退本地。回滚只能回退代码/迁移发布前置，不恢复已清理的预运营申请记录。
# 2026-10-08 OSS 媒体全域收口补充

- 版本：`media-oss-2026.10.08.2`
- 变更文档：`docs/modules/media/OSS-MEDIA-INVENTORY.md`、`docs/superpowers/plans/2026-10-07-oss-media-storage.md`、`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`。
- 代码/schema/API：托管申请移除旧 URL 字段；合作财务凭证、电子合同签署归档和证据包写入私有 OSS 并创建 `FileAssetReference`；售后费用凭证专用入口只接受 PDF 并校验 `%PDF-` 魔数；众筹和品牌/车型页面先保存稳定实体再上传媒体；工单完成契约统一使用 `assetIds`；移动管理端私有预览使用鉴权媒体接口。
- 验证：后端媒体/财务/合同/履约/售后/众筹定向测试 10 个文件 71/71；后端全量 150 个文件 734/734；PC 管理端全量 102 个文件 700/700，售后/众筹/品牌车型定向 3 个文件 7/7；移动管理端单元、toolchain、smoke、real-api-smoke 均通过；小程序 UI 133/133；隔离本地后端的小程序 P0 真实 API 7/7、P1 社区 1/1、P1 支持 1/1、P2 托管 2/2、P2 众筹/营地/旅游各 1/1。根 lint、typecheck 通过；可写测试全部使用 `daodao_test` 和本地 OSS 协议模拟端。
- 兼容边界：只覆盖新上传；旧 URL、旧本地文件和旧 OSS 对象不迁移、不兼容、不双写；`HostingVehicleBinding` 历史合同 URL 字段属于独立运营历史契约，本条不删除。真实 OSS bucket/ACL/生命周期、真实浏览器上传刷新、HBuilderX/微信开发者工具、真机、生产支付、君子签生产回调和生产数据库迁移未验证。
- 回滚：回退对应迁移前置、上传器、私有读取和页面契约即可；已创建对象按引用状态人工清理或重试，不自动恢复已清理的预运营申请记录。
# 2026-10-10 OSS 外部边界与生命周期收口

- 版本：`media-oss-2026.10.10-ops-boundary`
- 变更文档：`OSS-MEDIA-ACCEPTANCE-2026-10-09.md`、`OSS-MEDIA-INVENTORY.md`、`docs/项目现状总览.md`、`docs/contract-sync.md`、`docs/superpowers/plans/2026-10-07-oss-media-storage.md`。
- 代码/schema/API：无应用 schema 或 API 变更；通过专用测试桶写入并回读生命周期规则，覆盖 `public/draft/`、`private/draft/`、`tmp/generated/` 2 天删除和未完成 multipart 1 天中止；正式私有业务目录不自动过期。安装阿里云 CLI 并建立本机用户级 profile，不把密钥写入仓库。
- 验证证据：原生命周期为 `NoSuchLifecycle`/HTTP 404；规则写入后回读 4 条；唯一 marker 对象 put/get/hash 一致、手工删除后 head 404；CLI 3.5.1 可用。CDN API 返回目标域名不属于当前账号，ESA API 返回 RAM 未授权，未执行 CDN 改配。
- 兼容边界：生命周期自动删除按 OSS 天级异步执行，尚未等待 2 天窗口；正式私有业务对象保留年限仍由业务/法务确认。`media.daodaorv.com` 的 `private/*` 匿名 200 仍需归属账号运维加边缘拒绝、purge 并复测。
- 回滚：生命周期回滚前导出当前规则并由运维恢复；删除已发生对象不可恢复。CLI profile 可单独删除，不影响仓库和 `daodao_dev`。
