## 3B.1 · 2026-12-25 长文检测与管理端处置

- 更新 docs/contract-sync.md、跨端共享业务定义.md、小程序端API.md 和本记录。社区正文仍支持 5000 字。服务端按标题、正文纯文本、地点、各标签和关联商品的顺序用换行拼接非空内容，每段最多 2500 个 UTF-16 代码单元，保留分隔符且不拆分代理对。当前版本所有文本段与每张图片均通过且媒体就绪后才能公开。任一段拒绝、复核、异常或超时均停止放行。
- 精选响应 `data.post` 不含未查询的 `comments`，客户端保留同一帖已加载的详情评论。评论列表、帖子详情评论和举报 `target.comment` 返回 `status`、`checkStatus` 和 `checkVersion`。隐藏须有 `community.reports.handle`，评论为 `PUBLISHED`、`PASSED` 且版本为正整数。举报隐藏另须举报待处理、目标为评论且编号一致。其他举报处置不受检测版本限制。PC 帖子、评论和举报按最新筛选请求更新，忽略旧响应。
- 沿用原版本检测任务，无新增表或迁移。隔离后端定向 77 项通过，迁移重复部署 93 条记录一致且漂移检查通过。回滚按完整发布单元撤回，暂停检测及公开入口，保留检测与处置记录。微信真实渠道和 HBuilderX 编译另验。

## 3B · 2026-12-25 社区自动检测与私有图

- 更新 docs/contract-sync.md、跨端共享业务定义.md、miniprogram/docs/小程序端API.md、docs/modules/media/OSS-MEDIA-INVENTORY.md 和本记录。帖子、评论、回复创建要求绑定同一微信小程序 AppID 的 openid，缺失返回 403 并提示绑定。内容与本版检测任务在同一事务入库，初始状态为 PENDING。只有当前版本文本与逐图检测全部通过、媒体 ready 且上级可见才自动公开。受理、配置缺失、关闭、异常、复核、超时、撤下及历史未检内容均不公开。
- 迁移 20261225000200_community_check 增加 CommunityCheck 及帖子和评论检测版本、状态。版本零保留历史原值，不生成通过记录，不迁移旧对象。带图发帖提交 `uploadSessionId` 和有序的 `imageAssetIds`，禁止提交 `images` 或外部地址。服务端校验归属并派生私有对象，响应 `images` 为 `/v1/community/images/{postId}/{version}/{assetId}` 路径。客户端拼接 API 基址，私有预览携带登录凭据，公开读取仍逐次校验状态，禁止缓存。
- 仅 `community.posts.review` 可 PATCH 管理端 `/community/posts/{id}/featured`，以布尔 `isFeatured` 切换已公开、全检通过且媒体就绪帖的社区排序。运营推荐独立维护，首页 `featured=true` 只选取 `community_featured` 生效排期内的公开帖，双方不互写。管理审核仅允许下架和隐藏，保留审计。
- 四端、迁移、私有存储、微信安全回调与检测任务统一发布，禁止单开自动发布。服务端注入应用安全配置及 HTTPS 的 COMMUNITY_CHECK_ORIGIN，确认渠道验证、权限与缓存策略后才可启用 COMMUNITY_CHECK_ENABLED。送检票据最长两分钟，检测十五分钟超时。生产禁止模拟。
- 隔离 MySQL 迁移二次部署及漂移检查通过，定向回归 10 个文件 68 项通过。未接真实渠道，历史公开对象和缓存需另行治理。小程序及移动管理端需在 HBuilderX 中人工编译验证。
- 回滚先关闭检测并暂停投稿和公开读，保持私有存储，协调恢复微信回调与四端版本，保留任务和审计。旧版缺少门禁，禁止直接对新数据开放，数据库恢复须另行审批。

# 社区模块变更记录

## v2026.12.25-comment-likes · 2026-12-25

- 同步 `docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md` 和本记录。新增评论与二级回复的登录点赞、撤赞、列表本人态及小程序请求状态管理，禁止跨帖和三级回复。帖子原有点赞与审核流程不变。
- MySQL 迁移 `20261225000100_community_comment_like` 仅新增关系表、账号与评论唯一键、评论索引及级联外键，无历史回填。先迁移后发布后端及小程序。回滚先撤小程序入口再撤后端，保留关系表和计数，数据库变更需单独授权。
- 小程序详情页顶评和二级回复均可独立赞撤，切换账号清空旧列表和回复草稿。`community-normalize.test.ts` 与 `api-backend-routing.test.mjs` 合计 20 项通过，含真实页面脚本、状态工具和模拟请求的合验。小程序 `test:ui` 307 项通过。需在 HBuilderX 中人工编译验证。
- 首次缺少本地测试连接，编排在建库前退出。授权后以独立 MySQL 8.4 临时库运行 `node scripts/verify-w0-migrations.mjs`，重入台账不变且漂移检查通过。后端社区 4 个契约文件 18 项通过，覆盖并发、可见性、跨账号、删除和层级。`ISOLATED_HTTP_SUITES=mini` 隔离 HTTP 16 项通过，含 `p1-community-contract.test.mjs` 两层赞撤。上述临时库已逐库核名并确认清理。

## v2026.12.01-ui-direction-b-batch10 · 2026-12-01

- 按已确认的第十批线框将社区与评价指定页面落地方向 B。小程序社区以「发布」为唯一实心操作，分类用旅途蓝描边选中。详情和个人主页突出「关注」，评论输入层突出「发送」，发布和评价表单突出底栏提交。我的评价使用分段筛选和编辑、删除描边。
- PC 帖子审核抽屉「通过」实心、「驳回」危险描边、「关闭」描边。社区运营「新建」实心，抽屉「保存」实心。社区各工具栏的「刷新 / 查询」采用描边，行内操作继续使用链接。
- 更新本 CHANGELOG。保留「平台」及各端原有状态、类型和动作用词，沿用现有 API、数据库结构及审核、下架和奖励规则。
- 验证命令、退出码及定向测试结果见第十批仓外交付证据。小程序与移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `204a5cb7f2de45800be7a36fc0f563e432e6bb7e`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。

## 2026-10-06 rich-content v1
- 小程序帖子统一使用 daodaorv.rich-content JSON，评论继续使用纯文本。
- 渲染器仅接受结构化节点，媒体资源校验安全 URL。
- 验证：小程序社区归一化测试已执行；现有断言需按新契约更新。
- 兼容边界：删除旧 content/HTML 回退；未发布环境可直接切换。
- 回滚：恢复本版本前源码与接口契约。
# 2026-10-07（评价媒体 OSS）

- 版本：community-oss-2026.10.07.1
- 代码：评价图片上传改为 OSS 媒体 descriptor，返回 `assetId`，禁止继续写入本地上传目录。
- 兼容边界：只处理新评价媒体；历史评价图片和 URL 不迁移、不兼容。
- 验证：backend typecheck 通过；完整评价契约测试因 `daodao_test` 被其他进程占用未执行。
- 回滚：回滚评价上传路由即可，已生成对象按未引用资产清理。

# 2026-10-07（社区帖子媒体引用）

- 版本：community-oss-2026.10.07.2
- 代码：社区发布请求新增 `imageAssetIds`；创建帖子事务校验上传者、OSS 公共对象和数量，并写入 `FileAssetReference`。
- 兼容边界：新契约不再接受没有对应资产 ID 的社区图片；历史帖子媒体不迁移。
- 验证：backend typecheck 通过；数据库契约测试待 `daodao_test` 锁释放后执行。
- 回滚：回滚社区创建校验和引用写入即可，不删除历史对象。

# 2026-10-11（社区契约收口）

- 版本：community-contract-2026.10.11.1
- 代码：小程序评论请求/返回统一使用后端真实契约 `content`；PC 管理端帖子类型改为接收 `richContent`，使用 `displayContent` 提取纯文本展示；删除小程序营地详情类型中的重复 `richContent` 声明。
- 测试：`admin-console/tests/community-posts-page-flow.spec.ts` 4 项通过；`npm run typecheck --prefix admin-console` 通过；代码索引刷新并复核为 ready。
- 兼容边界：本批未修改后端数据库字段和 API 路由；未删除 `TransferProof.imageUrls`，其历史数据和旧客户端依赖仍需单独核验。
- 回滚：恢复上述前端类型、归一化逻辑、页面显示和测试变更即可，不涉及数据库回滚。
## 2026-10-12 · current-community-contract-audit

- 版本/日期：`2026.10.12-current-community-contract-audit-v1`，2026-10-12。
- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本模块 CHANGELOG；本条未修改代码、schema、API 路径或数据库。
- 事实校正：当前小程序评论请求/返回、评论页与后端创建 schema 均使用纯文本 `content`；后台帖子类型、页面映射与后端管理路由均使用 `richContent`。旧盘点中的两项字段名漂移已失效，不再作为待清除缺陷。
- 验证：以当前小程序/PC 类型与页面、两套后端路由及已有契约测试的字段断言交叉核对；未运行新写入型契约测试，也不把静态核对等同于真机或浏览器验收。
- 兼容边界：帖子富文本与评论纯文本仍是不同契约；后台 `richContent: unknown` 的结构类型精度尚待后续收口，不因字段名一致而宣称完整类型安全。
- 回滚：仅恢复盘点文档与本条记录；无运行时或数据回滚。

## 2026-10-12 · miniprogram-orphan-report-helper-cleanup

- 版本/日期：`2026.10.12-miniprogram-orphan-report-helper-cleanup-v1`，2026-10-12。
- 代码/API：删除小程序 `miniprogram/api/community.ts` 中没有页面、测试或其他端侧调用方的 `reportCommunityTarget` 及其专用请求/响应类型；社区举报后端 `/v1/community/reports`、PC 管理端处理链路和契约测试保留。
- 验证：删除前以 `codebase-index` 调用关系和全仓精确检索核对；小程序 UI/单元测试 133/133 通过，索引刷新后 `main` 为 `ready` 且无陈旧条目；本批不删除后端路由、权限或数据库模型。
- 兼容边界：仓库外小程序调用不在源码证据范围；若未来恢复用户举报入口，应按现行社区契约重新接入，而不是恢复孤儿封装。
- 回滚：从 Git 历史恢复该 helper 和两个类型即可。

## 2026-10-12 · community-media-contract-test-isolation

- 版本/日期：`2026.10.12-community-media-contract-test-isolation-v1`，2026-10-12。
- 代码/API：社区媒体持久化契约测试改用项目统一的 `assertTestDataMutationAllowed` 校验隔离测试库，并只在应用成功初始化后执行清理；业务路由、schema、迁移和 API 字段不变。
- 验证：根测试首次在标准 `daodao_test` 环境因该测试额外拒绝同名测试库而失败；修正后专项 3/3 通过，第二轮根测试已越过后端阶段。测试数据写入仍仅限 `*_test` 库。
- 兼容边界：小程序 HTTP 契约另需同库隔离后端和可用的测试 OSS；本批隔离后端在媒体上传时因 OSS 不可用而停止，不能据此宣称该 HTTP 契约通过。
- 回滚：恢复测试前置校验和清理钩子即可；不涉及生产数据或业务 API 回滚。
