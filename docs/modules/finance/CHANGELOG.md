# 财务模块变更记录

## 2026-10-13 · v2026.10.13-transfer-proof-inventory-correction

- 变更文档：`docs/项目分域盘点-2026-10-11.md`、本 CHANGELOG；代码、schema、API 和数据库内容未改。
- 事实校正：支付凭证的 `TransferProof.imageUrls` 数据库列、后端返回和 PC/小程序类型已经清除；现行流程提交、存储和返回 `assetIds`，不再“固定创建空数组”。售后异常报告的同名列属于另一模型，仍保留。
- 验证与边界：后端/数据库专业 Agent 核对当前 schema、已应用迁移、两库只读列与行数、端侧类型和定向测试源码；当前后端容器退出，未重新运行 HTTP 或写库契约测试，生产库与仓外调用方未核对。回滚仅恢复盘点文字，不恢复已清除的支付凭证字段。

## 2026-10-13 · v2026.10.13-payment-readiness-status-correction

- 变更文档：`docs/小程序正式支付准备清单.md`、本 CHANGELOG；代码、schema、支付 API 和运行数据未改。
- 事实校正：准备清单区分已接入的统一业务支付与渠道退款代码、尚未接入的业务，以及尚未完成的真实商户收退款验收；补充 Docker 启动会触发数据库迁移的风险提示。
- 验证与边界：与现行跨端契约、退款路由和当前迁移数量核对；本条不代表真实付款、退款、真机或生产部署通过。回滚仅恢复文档文字，不能把过时的“渠道退款未实现”作为现行事实。

## 2026-10-13 · v2026.10.13-order-payment-handoff-copy

- 变更文档：本 CHANGELOG；共享库存确认与支付可先后发生的契约不变。
- 代码/API：PC 订单详情按 `paid` 与待付款状态分别提示库存决策。已付款时明确“确认订单或拒单退款待处理”；待付款时说明库存确认与支付可先后进行。后端 API、数据库 schema 和 E2E 断言不变。
- 验证：新增页面测试先失败后通过（2/2），既有订单详情定向测试 29/29、PC 类型检查和根级 lint/typecheck 通过；隔离 HTTP 浏览器交接仍待统一复验。
- 兼容/回滚：只调整中文操作提示，回退页面与测试即可；不改变支付、退款或订单状态数据。


## 2026-10-13-payment-document-role-folding

- 版本/日期：`2026-10-13-payment-document-role-folding`，2026-10-13。
- 变更文档：`docs/项目现状总览.md`、`docs/development-environment.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`、`docs/contract-sync.md`、本模块 CHANGELOG；代码、schema 和支付 API 行为未改。
- 文档处理：四处重复的正式支付接口、回调和渠道限制说明按文档职责折叠；`docs/contract-sync.md` 保留完整接口与能力边界，并纠正“渠道退款尚未实现”的旧口径。支付准备清单保留配置和真实渠道验收要求。
- 验证：核对五份文档的当前段落、站内相对链接，以及后端退款提交/查询服务、退款通知路由和财务审核路由；未执行商户联调、真实资金操作或真机验收。
- 兼容边界与回滚：只变更文档组织，不改变客户端、服务端或支付数据；回滚可恢复对应段落，但不得把旧文档重复副本误当成新的接口事实源。

## 2026-10-13-payment-readme-duplicate-folding

- 版本/日期：`2026-10-13-payment-readme-duplicate-folding`，2026-10-13。
- 变更文档：`README.md`、本模块 CHANGELOG；代码、数据库 schema 和支付 API 行为未改。
- 文档处理：将 README 中逐字重复的正式小程序支付细节折叠为跨端契约和正式支付准备清单的入口；完整接口约束、缺失能力与真实商户联调边界仍保留在原结果文档。
- 验证：对照 README、`docs/contract-sync.md` 和支付准备清单的目标路径及重复段落，检查链接和文档差异；未执行渠道支付、真机或生产验收。
- 兼容边界与回滚：只改变文档导航，不改变客户端或服务端契约；如需回滚，仅恢复 README 段落和本条版本记录。

## 2026-10-12 · supplier-settlement-write-permission

- 版本/日期：`2026.10.12-supplier-settlement-write-permission-v1`，2026-10-12。
- 代码/API：供应商应付与结算批次的读取继续使用 `finance.view`，所有写入统一要求 `finance.supplier_settlements.manage`；新增动作进入权限目录和 `finance_admin` 默认权限。业务路由、字段、金额和数据库结构未改变。
- 验证：`backend/tests/admin-action-permission-routing.test.ts` 先红后绿，3 项通过；测试使用隔离 `daodao_test`，未对 `daodao_dev` 写入。完整供应商流程、既有数据库存储角色回填和生产账号仍未验收。
- 兼容边界：已有 `AdminRolePermission` 存储记录优先于默认角色定义，必须在后续权限治理批次单独核对；未授权账号应重新分配专用动作码后才能执行写操作。
- 回滚：恢复中央权限规则、目录和测试；不执行数据库权限批量写入或历史迁移回滚。

## 2026-10-03 租赁订单库存确认与支付解耦

- 版本：2026.10.03-rental-inventory-payment-decoupling
- 代码/schema/API：订单新增库存决策、支付截止时间、价格版本；支付可在库存确认前后发生；改价通过补款或 `PaymentRefund` 差额处理，押金和违章押金不计入应付与结算；新增订单超时取消 worker。
- 验证：后端类型检查通过；支付、在线支付、后台订单契约测试 39 项通过；测试库迁移已应用。真实支付渠道、微信真机和生产迁移未验证。
- 兼容边界：历史成功支付流水不可改写；取消后的迟到付款不恢复订单；开发库已有迁移漂移，未执行 reset。
- 回滚：停止订单超时 worker并回退本批次代码/迁移；不执行生产数据删除、退款或发布。

## 2026-10-03 支付渠道原路退款与统一业务支付

- 版本：2026.10.03-channel-refund
- 代码/schema/API：新增微信退款申请、退款结果通知解密、支付宝退款申请/查询和退款通知解析；PaymentRefund 保存渠道状态、渠道退款号、提交/完成/查询时间；新增 `POST /api/admin/v1/finance/refunds/:id/query`；钱包、会员、静态停放通过 BusinessOnlinePayment/BusinessOnlineRefund 预留统一渠道支付模型，未接入的新车、二手车、寄售、商城、众筹继续拒绝真实支付。
- 验证：Prisma Client 生成成功；`backend/tsconfig.json --noEmit` 通过；新增 `payment-refund-gateway.unit.test.ts` 覆盖 HTTPS 回调地址和支付宝金额边界。真实微信/支付宝商户、退款和短信/订阅消息仍需凭证、公网 HTTPS 与真机联调。
- 兼容边界：支付宝官方退款结果以交易异步通知和退款查询为准，不虚构独立商户消息发送能力；钱包退款需由统一业务退款服务处理，渠道退款成功前不撤销余额/权益。
- 回滚：回退应用代码与迁移；保留已写入支付/退款通知、渠道交易号和财务流水，不删除真实资金记录。

## 2026-09-27 订单关联查询与分账边界

- 版本：2026.09.27-console-governance
- 代码/schema/API：售后异常、理赔、费用和供应商结算列表统一支持订单 ID 精确过滤；服务成本、供应商应付、平台分润和销售收入继续分账；删除独立供应商底价运行时入口。
- 验证：后端财务、售后、供应商结算契约测试及管理端类型检查；订单 ID 查询通过路由契约覆盖。
- 兼容边界：历史订单和结算快照不改写；已删除底价与审批旧接口不保留运行时兼容。
- 回滚：回退本批次路由、页面和迁移文件；不执行生产数据回滚或付款操作。

## 2026-10-11 · transfer-proof-asset-contract-cleanup

- 代码/schema/API：小程序 `TransferProofResult` 删除已不再使用的 `imageUrls` 类型字段，提交契约继续只使用 `assetIds`。
- 验证：开发库和测试库均查询到 `TransferProof` 总数为 0、非空 `imageUrls` 为 0；后台订单详情、财务返回和订单返回已改为只使用 `assetIds`；支付、后台订单和上传契约测试共 30 项通过；测试库和开发库均已应用新 migration；开发库 `TransferProof.imageUrls` 列已确认不存在；新后端镜像构建通过并以 `/ready` 验证运行。
- 兼容边界：生产环境不执行迁移；旧后端镜像已被新源码镜像替换前不得恢复运行，因为其仍会访问已删除字段；手工验收 seed 已改为 `assetIds` 空数组，未伪造不存在的媒体资产。
- 回滚：应用代码可恢复旧类型和返回字段；数据库回滚需通过备份恢复或新增反向 migration，不直接改写已应用 migration。
## 2026-10-12 · pc-orphan-commission-detail-helper-cleanup

- 版本/日期：`2026.10.12-pc-orphan-commission-detail-helper-cleanup-v1`。
- 代码/API：删除 PC 管理端没有调用方的 `getMyCommissionSettlementBatch` 详情封装；本人分润结算批次列表、类型、后端详情路由和契约测试保留。
- 验证：以 `codebase-index` 和精确引用核对，合作方收益页仍使用列表接口；PC 类型检查通过、PC 全量测试 105 个文件/714 项通过；本批不修改结算数据或后端接口。
- 回滚：恢复该客户端详情封装即可。
## 2026-10-12 · transfer-proof-smoke-asset-id-contract

- 版本/日期：`2026.10.12-transfer-proof-smoke-asset-id-contract-v1`，2026-10-12。
- 代码/API：修复 `admin-console/scripts/real-api-smoke.mjs` 的用户转账凭证模拟链路：上传请求带 `orderNo`，使用有效 PNG，读取 `assetId` 并以 `assetIds` 提交；批准、拒绝和重提三段改用同一测试辅助函数。后端路由、Prisma schema、迁移和实际业务页面不变，旧 `imageUrls` 不恢复。
- 文档：本记录；开发计划与项目现状中的邀请奖励退款口径已按当前服务和跨端契约校正，不新增另一套奖励政策。
- 验证：新增脚本级测试先红后绿，确认请求 URL、文件类型与字节、上传资产 ID 和提交请求体；PC 全量 106 个文件/715 项通过，根 lint/typecheck、PC 生产构建通过。完整冒烟会创建订单和上传媒体，本批未对连接 `daodao_dev` 的 3001 后端运行，后续必须使用隔离 `_test` 后端和同一测试库验证批准、拒绝、重提全链路。
- 兼容与回滚：仅修复验收脚本，不修改历史订单或凭证；回滚脚本会重新提交已删除字段并导致验收失败，不是后端契约回滚方案。

## 2026-10-12 · transfer-proof-navigation-parameter-cleanup

- 版本/日期：`2026.10.12-transfer-proof-navigation-parameter-cleanup-v1`，2026-10-12。
- 代码/API：转账凭证提交接口删除只用于页面展示/返回导航、后端从未读取的 `orderType`、`projectId` 请求字段；保留小程序页面自身的 `orderType`、`projectId` 路由状态，不改变页面展示或众筹项目返回入口。有效契约仍为 `orderNo`、`assetIds`、`remark`；同步修正 `miniprogram/docs/小程序端API.md`。
- 验证：新增后端契约测试先红（旧 schema 对额外字段返回 200），实现后支付契约 13 个文件级测试/28 项用例通过，确认有效提交继续成功、额外字段返回 400；小程序 UI/单元测试 133/133、PC 转账凭证专项 1/1 通过；不修改数据库结构或历史凭证。
- 兼容边界：仓库内小程序提交调用已同步；仓库外客户端若继续发送这两个字段将按严格 schema 拒绝，需按当前接口契约改为只提交业务字段。
- 回滚：恢复 schema 与端侧请求类型/调用字段即可；不执行数据库或生产数据回滚。
