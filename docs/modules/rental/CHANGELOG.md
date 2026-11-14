# 房车租赁模块版本记录

## 2026-11-11 · v2026.11.11-lifecycle-remediation（实施中）

- 计划：`docs/superpowers/plans/2026-11-11-rental-lifecycle-remediation.md`；结果跟踪：本目录 `整改验收矩阵.md`；Task 1 已实施并经独立规格/质量审查，后续任务及最终验收仍在进行。
- Task 1 代码/契约：四端统一 `pending/paid/confirmed/ready/in_use/suspended/settled_pending_payment/completed/cancelled/refunded` 与中文名称；未知状态关闭支付/取消，修复小程序使用中订单的续租和异常入口。无 schema 变更。
- 证据：契约同步测试 2 项、小程序状态及真实模板渲染测试 3 项、PC 订单逻辑测试 63 项通过；中间根级 lint、typecheck 通过。最终 build、全量测试、浏览器和 HBuilderX 验证尚未完成，不代表整批已交付。
- 边界：`confirmed` 活跃写入由支付推进任务继续收敛；保证金与异常补款的父订单门禁留待对应任务落实。未进行真实渠道收付或自动化写开发库。
- 回滚：成组回退状态唯一源、同步副本及其调用方；不回退或覆盖其他已有工作树修改，不涉及资金记录删除。

## 2026-11-09 · v2026.11.09-cancellation-refund-rule-engine

- 变更文件：`backend/src/services/rental-order-rules.ts`、`backend/src/routes/v1/orders.ts`、`backend/src/routes/admin-orders.ts`、`backend/tests/rental-order-rules.test.ts`、本 CHANGELOG。
- 代码/API：新增取车前取消阶梯损失金计算，按优惠前车辆租金计算；用户端和 PC 管理端取消入口支持已支付/待取车订单，并按成功支付流水拆分创建待审核退款单；不产生任何重新出租冲抵或新旧订单关联。
- 验证：`npm.cmd --prefix backend exec vitest run tests/rental-order-rules.test.ts --config vitest.config.ts` 19 项通过；`npm.cmd run lint`、`npm.cmd run typecheck` 已执行完成；全量订单契约测试迁移阶段耗时较长，结果需单独复核。
- 兼容/回滚：退款渠道仍由既有财务审核和渠道回调完成；未执行真实退款。回滚需同时恢复取消入口、退款单创建和规则函数，不得删除已产生的财务流水。

## 2026-11-09 · v2026.11.09-refund-summary-cross-end

- 变更文件：`backend/src/routes/v1/orders.ts`、`miniprogram/pages/order/detail.vue`、`miniprogram/types/order.ts`、`admin-console/src/api/types/orders.ts`、`admin-console/src/modules/orders/pages/OrderDetailPage.vue`。
- 代码/API：订单详情增加退款汇总与逐笔退款状态；小程序和 PC 管理端展示退款总额、已退款、处理中及退款单明细；退款状态不改变原订单履约终态。
- 验证：管理端 `vue-tsc --noEmit` 通过；小程序 H5 构建完成；定向 `git diff --check` 通过。
- 兼容/回滚：新增字段为可选展示字段，旧客户端可忽略；真实渠道退款和真机展示仍需验收。

## 2026-11-09 · v2026.11.09-cancellation-refund-contract-boundary

- 变更文档：`docs/contracts/叨叨房车租赁合同模板.md`、`docs/modules/rental/业务全景与交付基线.md`、`docs/modules/rental/微信支付后订单流转核验.md`、本 CHANGELOG。
- 合同/业务规则：修订合同第六条第 2 款，删除重新出租后冲抵原订单损失金规则；取消损失金以优惠前车辆租金为基数；退款完成后原订单终止，后续同车或同租期租赁必须作为独立订单。
- 代码/API：本批次仅更新合同与结果文档，未修改业务代码、数据库、API、历史已签合同或生产数据。
- 验证：执行 `git diff --check`；代码行为、真实渠道退款和历史合同适用性待后续批次验证。
- 兼容/回滚：新签合同使用 v1.4；已签历史合同和归档记录不变。回滚文档变更即可，不应回滚已存在的支付/退款事实。

## 2026-11-09 · v2026.11.09-payment-flow-audit

- 变更文档：`docs/modules/rental/微信支付后流程官方依据.md`、`docs/modules/rental/微信支付后订单流转核验.md`、本 CHANGELOG。
- 代码/API：小程序订单列表返回页面时重新读取订单，并提供“已支付”筛选；租赁订单详情遇到待支付的在线支付单时向服务端查单，查到成功后重新读取订单详情。后端 API、数据库及资金处理规则未变。
- 验证：根级 lint、typecheck 与小程序 H5 构建结果以交付报告为准；真实微信支付、退款及小程序模拟器表现未通过本批代码重复发起交易验证。
- 兼容/回滚：回退小程序列表与详情的刷新逻辑即可。改价/超时的微信关单、已付款取消退款、库存确认并发和 T+1 对账仍需按确认后的资金规则修复，不能把页面刷新视为资金闭环。

## 2026-11-09 · v2026.11.09-online-payment-order-status

- 变更文档：本 CHANGELOG。
- 代码/API：微信或支付宝在线付款成功且库存尚待确认时，租赁订单进入已有的 `paid` 状态；库存确认后仍进入 `ready`。已付款待库存确认的订单继续适用付款后 4 小时未确认库存的取消退款规则。接口和数据库结构不变。
- 开发库：经核对 ¥1.00 微信支付单成功入账且无退款，订单 `DD20261108MX7OYH` 从错误的 `pending` 补正为 `paid`，并记录状态日志；未重新发起支付。旧 ¥2,748.00 支付单仍标记失败，微信查单因本地配置的商户私钥文件缺失未完成。
- 验证：微信回调和服务端查单的定向契约断言已更新；实际测试、lint、typecheck 结果以本次交付报告为准。两端重新打开页面的显示仍需验收。
- 兼容/回滚：回退代码需同时恢复已付款待库存确认的状态处理；开发库补正的订单状态应仅在核验支付事实后修改，不应盲目回退为待付款。

## 2026-11-08 · v2026.11.08-driver-license-validity-formats

- 变更文档：`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG。
- 代码/API：后端解析微信驾驶证 `valid_to` 的单日、日期区间和“长期”格式，并有限接受真实微信响应中“长期”后的 1–3 位数字识别噪声；校验真实日历日期。小程序将长期有效显示为“有效期：长期”。失败诊断仅记录格式形态，不记录证件原文。API 请求字段和数据库结构未改。
- 验证：OCR 有效期及资格定向单测 4 项通过；微信开发者工具同一张已上传证件重试 OCR，返回识别成功并显示 C1、有效期长期。姓名比对因页面姓名为空仍提示核对。完整 lint、typecheck 以本次交付结果为准。
- 兼容/回滚：长期有效在现有日期字段内部以 `9999-12-31` 表示；若回滚解析逻辑，该类型将再次被拒绝。12123 电子证照实时核验尚未接入。

## 2026-11-08 · v2026.11.08-driver-license-ocr-dev-migration

- 变更文档：本 CHANGELOG；代码、schema 与 API 无新增改动。
- 开发库：已将 `20261108000500_driver_license_ocr_order_snapshot` 应用于本地 `daodao_dev`，迁移前确认仅此一条待执行；迁移后 `prisma migrate status` 显示同步。
- 验证：`npm run dev:status` 显示后端和 PC 管理端均为 HTTP 200、数据库迁移同步；PC 用户中心刷新后错误提示消失，用户列表和用户详情均正常读取。
- 兼容/回滚：该迁移删除开发阶段旧驾驶证审核表和联系人驾驶证字段；未单独备份旧开发资料，回退需恢复旧 schema 并重新建立开发资料。

## 2026-11-08 · v2026.11.08-driver-license-ocr

- 变更文档：`docs/contract-sync.md`、`跨端共享业务定义.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG。
- 代码/schema/API：微信驾驶证 OCR 服务端接口、短时一次性凭据、普通及特惠租赁下单校验与订单快照；小程序移除手填证号及租车常用联系人；PC 用户中心移除账号级驾驶证审核，订单详情显示脱敏快照及授权证件照片。数据库新增 OCR 会话及订单快照，删除旧驾驶证审核表与通用联系人驾驶证字段。
- 验证：根级 `npm run lint`、`npm run typecheck` 通过；小程序 H5 构建、UI 166 项及请求日志定向 6 项通过；PC 用户与订单定向 18 项通过；隔离 MySQL 全部 25 个迁移通过，用户/联系人 12 项及普通/特惠订单 26 项契约测试通过，OCR 资格单测 3 项通过。微信真机、真实微信 OCR 与开发库迁移未验证。
- 兼容/回滚：开发阶段直接删除旧审核和长期驾驶证资料；迁移不恢复已删除开发数据。回滚需同时恢复数据库、四端代码与接口契约，不能只回退页面。

## 2026-11-08 · v2026.11.08-driver-license-private-preview

- 变更文档：本 CHANGELOG。
- 代码：订单确认页的私有驾驶证图片预览在下载前保持空地址，仅在 `downloadPrivateAsset` 成功返回本地路径后渲染；下载失败时不把私有资产 ID 当作图片 URL。无 API 或数据库结构变化。
- 验证：小程序 H5 构建及根级 lint 通过；根级 typecheck 结果见交付报告。微信开发者工具 MCP 客户端授权尚待完成，`routeDone` 的路由事件未能读取，真机和微信模拟器未完成复现验收。
- 回滚：回退订单确认页预览赋值即可；不影响已上传的私有图片记录。

## 2026-11-07 · v2026.11.07-holiday-calendar-monthly-refresh

- 变更文档：`docs/development-environment.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG。
- 代码/API：小程序租车与营地共用日历、旅行团期和 PC 营地/线路日期提示仅标记实际取得的节假日和补班，不显示未取得年份的占位提示；后端从每年 9 月起检查下一年度数据，已有数据按中国时间自然月刷新。接口内部 `unknown` 状态保留用于区分缺失数据，订单价格和数据库结构不变。
- 验证：后端节假日纯单测 4/4、小程序节假日单测 4/4、PC 节假日单测 2/2、两端构建、根级 lint/typecheck、`git diff --check` 通过；微信开发者工具视觉效果仍需核对。
- 兼容/回滚：无数据变更；回滚组件展示和年度刷新策略即可。

## 2026-11-07 · v2026.11.07-rental-calendar-18-months

- 变更文档：`miniprogram/docs/小程序端API.md`、本 CHANGELOG；租车与营地共用选日历从当前月起展示 18 个月。
- 代码/API：小程序按自然年拆分节假日日期范围请求，再合并逐日标记；后端接口、数据库结构、租赁计价和日期选择规则未改。
- 验证：小程序节假日单测 4/4、H5 构建、根级 lint/typecheck 及 `git diff --check` 通过；微信开发者工具真机滚动性能仍需人工核对。
- 兼容/回滚：无数据变更；恢复 `RentDatePicker` 月份数量与节假日请求方式即可。


## 2026-11-07 · v2026.11.07-holiday-calendar-unknown-display

- 变更文档：本 CHANGELOG；小程序租车与营地共用日期弹层明确显示已同步月份无节假日、未公布年份及对应日期格的“待公布”。
- 代码/API：`RentDatePicker` 增加近期节假日提示与刷新入口，每次打开时重新读取；并发请求以最新结果为准。后端公开节假日 API、价格规则及订单计算未改。
- 验证：小程序节假日单测 3/3、H5 构建、根级 lint/typecheck、`git diff --check` 通过；微信开发者工具模拟器已显示近期元旦提示与 2027 年清明节日期标记。真实手机仍需核对。
- 兼容/回滚：无数据变更；回滚该组件展示逻辑即可。

## 2026-11-07 · v2026.11.07-holiday-calendar-display

- 变更文档：`docs/contract-sync.md`、`miniprogram/docs/小程序端API.md`、本 CHANGELOG；租车选日复用后端年度节假日数据，区分假期、补班和未同步年份。
- 代码/schema/API：小程序 `RentDatePicker` 增加逐日标签；后端新增 `HolidayCalendarYear` 年度快照及 `GET /api/v1/holidays`、管理员同步入口。`vehicle-rental-pricing-service` 与价格规则未改。
- 验证：根级 `npm.cmd run lint`、`npm.cmd run typecheck` 通过；小程序节假日单测 3/3 与 H5 构建通过；开发接口显示 2026-10-01 国庆节、2026-10-10 补班及 2027 年未知。微信开发者工具真机效果仍需人工核对。
- 兼容/回滚：新增表仅存开发环境年度数据；回滚需同步撤销读写接口、前端标签与该表，既有订单金额不受影响。

## 2026-11-07 · v2026.11.07-booking-date-layout

- 变更文档：本 CHANGELOG；小程序首页 `BookingForm` 的取还车时间改为日期单独一行、星期与时间同一行，左右等宽并保留中间租期标识。
- 代码/API：仅调整小程序模板与响应式样式；日期选择、计费、后端接口和数据结构未变。
- 验证：以本次交付报告中的实际命令和结果为准；仍需在微信开发者工具中核对不同设备宽度的视觉效果。
- 兼容/回滚：无数据兼容需求；回滚此组件的模板和样式即可。

## 2026-11-04 · v2026.11.04-rental-payment-worker-regression

- 在线支付回调与订单超时 worker 的租赁时限、足额支付、库存确认和延迟回调逻辑完成定向回归。
- 验证：`npm.cmd --prefix backend test -- tests/online-payments.contract.test.ts`，15/15 通过；12 份迁移和临时库清理成功。

## 2026-11-04 · v2026.11.04-rental-legacy-directory-conversion

- 新增一次性迁移 `20261104000100_rental_legacy_fee_group_conversion`，按明确旧 `feeType` 映射租赁费用板块。
- 迁移不修改价格、分润属性或未知项目；未知旧目录继续进入待配置清单。
- 迁移 SQL 已纳入隔离 MySQL 部署链路和带历史数据断言；`rental-value-fee-migration.test.ts` 1/1 通过。

## 2026-11-04 · v2026.11.04-rental-historical-snapshot-reader

- 新增历史 `valueFees` 快照读取转换：兼容旧的 `insurance/services` 对象形状和当前 `items` 数组形状，仅展开费用行，不回算金额、不虚构费用分组。
- 真实订单详情接口验证旧快照展开，订单契约测试 22/22 通过；租赁规则套件 4 个文件、20 项通过；后端 typecheck 通过。
- PC 管理端订单详情同步输出 `feeItems` 与 `feeGroups`，沿用同一历史快照展开规则。
- PC 与小程序历史快照详情断言均通过；订单契约回归保持 22/22 通过。

## 2026-11-04 · v2026.11.04-rental-guarantee-allocation-rule

- 新增纯规则 `allocateRentalGuaranteeDeduction`，固定车辆保证金优先、违章保证金其次，并计算不足部分客户补款。
- 超时自动处理 worker 改为按该规则分配到多个保证金台账，支持车辆保证金和违章保证金同时抵扣。
- 增加车辆保证金/违章保证金/补款边界测试。
- 验证：`npm.cmd --prefix backend run test:rental-rules`，4 个文件、19 项通过。

## 2026-11-04 · v2026.11.04-rental-incident-agreement-flow

- 修复异常协议签署路由注册位置：用户签署接口现在位于客户 `/api/v1`，不再错误挂在管理端路由下。
- 修复超时自动处理：24 小时未签署时按车辆保证金优先、违章保证金其次扣款，不足部分才生成客户补款；原来因条件判断错误导致扣款分支永远不执行。
- 验证：`npm.cmd --prefix backend test -- tests/admin-order-aftersale.contract.test.ts`，14/14 通过；后端 typecheck 通过，隔离临时库已清理。

## 2026-11-04 · v2026.11.04-rental-order-detail-fee-source

- 小程序订单详情移除服务费 `160` 元客户端默认值，缺少后端费用快照时按 0 展示，避免伪造收费。
- 费用快照明细展示费用五组中文标签，金额继续以后端 `amountCents` 快照为准。
- 总计“实付金额”改为绑定后端 `actualAmount`，不再把订单应付总额 `totalAmount` 当作实付。
- 后端订单详情对缺少费用分组的历史快照保留 `unclassified`，不再强制归入基本服务。
- 验证：`npm.cmd --prefix miniprogram run test:ui`，161/161 通过；根级 `npm.cmd run typecheck` 通过；`git diff --check` 通过。
- 订单接口定向回归：`npm.cmd --prefix backend test -- tests/orders.contract.test.ts`，22/22 通过，隔离临时库已清理。

## 2026-11-04 · v2026.11.04-rental-pending-configuration-list

- 费用中心新增租赁待配置清单服务与接口：PC `/api/admin/v1/value-fees/rental/pending-config`、移动 `/api/ops/v1/value-fees/rental/pending-config`；按现有平台/门店范围权限过滤。
- 清单逐项返回缺少费用板块、是否参与分润、分润剔除原因等配置问题，历史租赁目录保留空值，不使用默认收费或默认分润回填。
- 验证：`npm.cmd --prefix backend test -- tests/rental-value-fee-migration.test.ts`，1/1 通过；隔离临时库迁移、待配置清单和清理均完成。

## 2026-11-04 · v2026.11.04-value-fee-shared-crud-service

- 架构：新增 `backend/src/services/value-fee-admin-service.ts`，统一 PC 与移动管理端费用目录创建、版本更新、停用、启用和审计调用；两端路由仅保留身份、动作权限和请求参数边界。
- 验证：根级 `npm.cmd run lint`、后端/PC/移动 typecheck、`git diff --check` 通过；全量 `npm.cmd test` 仍保留非租赁存量失败，未宣称整仓通过。
- 回归：`npm.cmd --prefix backend test -- tests/admin-value-fees.http.test.ts`，11/11 通过，覆盖权限拒绝、版本冲突、审计回滚和并发更新/停用。

## 2026-11-04 · v2026.11.04-rental-value-fee-migration-test

- 新增 `backend/tests/rental-value-fee-migration.test.ts`，在隔离 MySQL 临时库完成 11 份迁移后核对租赁费用字段、复合索引及历史目录空值可存储状态。
- 验证：`npm.cmd --prefix backend test -- tests/rental-value-fee-migration.test.ts`，1/1 通过，临时库已由运行器清理。

## 2026-11-04 · v2026.11.04-value-fee-permission-parity

- 权限：移动管理员默认角色补齐费用中心查看、新增、编辑、停用动作；新增 PC/移动 HTTP 权限一致性测试，覆盖未登录、无动作权限和同权限目录结果一致。
- 验证：`npm.cmd --prefix backend test -- tests/ops-value-fees.http.test.ts`，2/2 通过，临时库已清理。
- 生产构建：`npm.cmd --prefix admin-console run build` 通过。
- 租赁定向回归：5 个测试文件、28 项通过，覆盖规则、迁移、费用 HTTP 和 PC/移动权限。

## 2026-11-04 · v2026.11.04-value-fee-scope-rule

- 新增 `isAdminValueFeeApplicable` 纯规则，明确平台、门店和资源范围的可见性判定。
- 验证：租赁纯规则套件 4 个文件、18 项通过。管理路由接入和跨范围 HTTP 测试仍待完成。
- 移动管理端已接入门店范围过滤；HTTP 测试扩展为 3/3 通过，确认本店费用可见、异店费用不可见。
- PC 管理端同步接入相同范围过滤；同一测试同时验证 PC 与移动门店账号均不能读取异店费用。
- 移动管理端更新/停用操作增加范围拒绝；异店费用写操作返回 403，HTTP 套件 3/3 通过。
- PC 管理端更新、启用、停用、删除同样增加范围拒绝；PC/移动费用 HTTP 回归合计 14/14 通过。
- 移动费用中心表单支持平台/门店/资源范围配置与回显；移动端 typecheck、lint 通过。

## 2026-11-04 · v2026.11.04-full-regression-evidence

- 全量 `npm.cmd test` 已实际执行到后端回归阶段：runtime 80/80 通过；后端 989 项中 857 通过、132 失败，失败集中在既有合作、服务目录、经营分配、媒体和其他非租赁存量路由，未归因于本轮租赁费用改动。
- 租赁定向回归仍通过：规则、迁移、费用中心和权限测试已独立验证；全量门禁因此保持未完成状态。
- `docs/modules/rental/PRODUCTION_READINESS.md` 已更新至 2026-11-04，并同步记录后端 989 项中 857 通过、132 失败的最新全量证据。
- 迁移测试新增第二次 `prisma migrate deploy` 升级检查；隔离 MySQL 测试 1/1 通过，证明已应用迁移可重复部署检查。

## 2026-11-04 · v2026.11.04-value-fee-audit-http-regression

- 验证：费用中心后端 HTTP 定向套件 11 项全部通过，覆盖版本冲突、权限拒绝、审计失败回滚、并发更新和并发停用。
- 隔离证据：11 份迁移、seed、临时库创建与清理成功。

## 2026-11-04 · v2026.11.04-value-fee-audit-service

- 架构：抽取共享 `value-fee-admin-audit` 服务，PC 与移动费用路由统一使用同一审计字段和写入逻辑。
- 验证：后端 typecheck 通过。

## 2026-11-04 · v2026.11.04-task5-smoke-gate

- 计划记录：任务 5 的移动真实目录权限 smoke 已完成，覆盖未登录 401、登录读取、更新成功和旧版本 409。

## 2026-11-04 · v2026.11.04-mobile-value-fee-version-guard

- 移动隔离 smoke 新增真实费用更新与版本冲突验证：首笔更新成功，复用旧版本提交返回 `409`，同时验证审计写入链路。
- 验证：11 份迁移、身份探针、未登录 401、目录读取 6 项、更新和冲突保护全部通过，临时库已清理。

## 2026-11-04 · v2026.11.04-ops-value-fee-audit-smoke

- 验证：移动费用目录审计改动通过隔离 smoke；未登录返回 401，登录读取返回 6 项，11 份迁移和临时库清理成功。

## 2026-11-04 · v2026.11.04-ops-value-fee-audit

- 移动管理端费用目录新增、更新、停用统一写入 `AdminAuditLog`，并保留版本校验、前后快照和停用原因。
- 验证：后端 typecheck、`git diff --check` 通过。

## 2026-11-04 · v2026.11.04-mobile-value-fee-auth-guard

- 移动隔离 smoke 新增未登录费用中心访问校验，确认 `/ops/v1/value-fees` 返回 401；登录后目录读取仍返回 6 项。
- 验证：隔离迁移、身份探针、权限边界和费用读取成功，临时库已清理。

## 2026-11-04 · v2026.11.04-mobile-value-fee-smoke

- 移动隔离 smoke 新增真实登录和 `/ops/v1/value-fees` 租赁目录读取，验证移动端调用统一费用中心接口。
- 验证：临时库 11 份迁移、身份探针、费用目录读取成功，返回 6 项并完成清理。

## 2026-11-04 · v2026.11.04-plan-gate-evidence

- 计划记录：根级 lint/typecheck、目标测试及 API/契约/结果文档已按实际证据收口；全量回归和生产外部验收仍保留未完成状态。

## 2026-11-04 · v2026.11.04-mobile-value-fee-config-fields

- 移动费用中心：计价单位、数量单位、数量上限、必选状态、分润参与和剔除原因改为可配置字段，不再在提交逻辑中写死。
- 验证：移动管理端 typecheck、根级 lint、`git diff --check` 通过。

## 2026-11-04 · v2026.11.04-production-build-gate

- 验证：PC 管理端生产构建、根级 typecheck、根级 lint 和 `git diff --check` 通过。

## 2026-11-03 · v2026.11.03-isolated-runner-regression

- 验证：隔离运行器门禁测试、`git diff --check` 和根级 lint 通过。
- 编排：PC E2E 支持受控 `ADMIN_CONSOLE_E2E_GREP` 筛选，CORS 配置保持在临时后端环境内。

## 2026-11-03 · v2026.11.03-fee-center-cross-end-regression

- PC 费用中心定向测试修复：营地资源页补回统一费用中心入口，清除入口治理测试回归。
- 验证：PC 费用中心 3 个测试文件、12 项通过；小程序 `test:ui` 161 项通过。

## 2026-11-03 · v2026.11.03-pc-isolated-browser-evidence

- 验证：通过 `ISOLATED_HTTP_SUITES=pc npm.cmd run test:isolated-http` 使用系统 Chrome 实际运行 PC 隔离套件；11 份迁移、seed 和身份校验成功，25 个浏览器用例均执行但失败。
- 租赁边界：费用中心浏览器用例因页面刷新期间按钮节点被替换而超时；其余失败主要为非租赁既有路由/页面状态问题，不能标记 PC E2E 或生产准备通过。

## 2026-11-03 · v2026.11.03-isolated-e2e-grep

- 编排：`scripts/run-isolated-http-tests.mjs` 支持可选 `ADMIN_CONSOLE_E2E_GREP`，仍沿用临时库、迁移和身份校验链路，可单独执行租赁浏览器用例。
- 结果：单独运行费用中心用例确认当前页面仍停留在登录页并显示 `Failed to fetch`，说明隔离浏览器登录链路仍需修复；未将该用例标记通过。

## 2026-11-03 · v2026.11.03-rental-fee-e2e-passed

- 修复：隔离 HTTP 编排为 PC 前端来源注入 `CORS_ALLOWED_ORIGINS`，解决浏览器登录 `Failed to fetch`。
- 验证：`ADMIN_CONSOLE_E2E_GREP=增值费用 ISOLATED_HTTP_SUITES=pc npm.cmd run test:isolated-http`，费用中心 E2E 1/1 通过；11 份迁移和临时库清理链路成功。

## 2026-11-03 · v2026.11.03-plan-evidence-sync

- 计划记录：按已执行证据勾选目录规则测试、费用选择测试和隔离迁移清理项；未验证的浏览器、真机、真实支付和全量回归仍保持未完成。

## 2026-11-03 · v2026.11.03-rental-fee-selection-contracts

- 测试：补充保险精确类型、保障方案单选、场景/生效时间过滤及费用快照选择契约。
- 验证：费用中心与客户费用纯规则共 11 项通过，后端 typecheck 通过。

## 2026-11-03 · v2026.11.03-rental-value-fee-rule-coverage

- 规则：租赁费用配置数量上限时，缺失 `quantityUnit` 现在会被拒绝；避免无计量单位的数量收费配置进入目录。
- 测试：补充五组费用、必选独立性、分润剔除原因、数量单位和非租赁分类放宽边界测试，7 项全部通过。

## 2026-11-03 · v2026.11.03-mobile-value-fee-operations

- 移动管理端费用中心补齐新增、编辑、停用操作入口及停用 API 客户端，使用后端版本号并发校验与权限接口。
- 验证：根级 lint、typecheck、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-production-readiness-doc-state-correction

- 文档：将已完成的 11 份隔离迁移与精确清理证据移入“已完成的生产准备证据”，移除同页“尚未完成”的矛盾表述。
- 记录：保留历史 `SUPER`/binary logging 失败条目作为审计记录，并明确当前 PC Playwright Chromium 缺失是尚未放行项。
- 验证：`git diff --check`、`npm.cmd --prefix backend run typecheck` 通过。

## 2026-11-03 · v2026.11.03-mobile-isolated-http-readiness

- 验证：移动管理端隔离 HTTP suite 成功完成临时库创建、11 份迁移、后端启动和 `/ready` 数据库身份探针，临时库已清理。
- 结论：移动端隔离环境启动链路通过；未把无输出的 mobile smoke 扩大解释为完整真机验收。

## 2026-11-03 · v2026.11.03-miniprogram-isolated-http-rental-p0

- 修正：小程序 P0 隔离 HTTP 费用封顶契约更新费用中心项目时，补齐 `group`、`quantityUnit`、`maxQuantity`、分润属性和排除原因字段，适配当前严格目录契约。
- 验证：租赁 P0 真实 API 8/8、P1 内容/支持 2/2、P2 托管 2/2 通过；后续非租赁 crowdfunding P2 路由缺失导致总 suite 退出。

## 2026-11-03 · v2026.11.03-cross-end-rental-evidence

- 验证：PC 费用中心测试 2 文件、11 项通过；小程序 UI/契约测试 161 项通过；移动管理端 lint 通过。
- 结论：租赁相关跨端定向证据完整；整仓全量仍受非租赁存量测试失败阻断，未宣称生产放行。

## 2026-11-03 · v2026.11.03-full-regression-audit

- 验证：全量 `npm.cmd test` runtime guard 80 项通过；后端全量 182 个文件中 845/977 项通过、132 项失败。
- 结论：租赁定向链路已通过，但全量门禁未通过；失败主要来自既有合作/佣金/销售业务路由及 schema 漂移，不能宣称整仓生产放行。
- 未覆盖：因后端全量阶段失败，PC/移动/小程序全量测试和总隔离 HTTP 编排未执行完成。

## 2026-11-03 · v2026.11.03-fulfillment-contracts-rule-aligned

- 测试调整：履约契约 fixture 为取车任务补充车辆保证金和违章保证金均为 `frozen` 的真实前置；清理逻辑同步删除测试保证金。
- 验证：订单 22 项、履约 13 项、支付/在线支付/车辆验收 39 项全部通过，合计 74 项；临时迁移、seed、清理成功。
- 业务边界：交车完成仍由双保证金支付和验车单证据校验共同约束。

## 2026-11-03 · v2026.11.03-orders-contract-rule-alignment

- 测试调整：将订单契约中的建单即车辆锁、取消必有释放锁等旧断言改为当前确认规则：建单不锁库存，库存确认与足额支付后才锁定；无锁订单取消不生成释放记录。
- 验证：`orders.contract.test.ts` 22 项全部通过，临时 MySQL 迁移、seed、清理成功。
- 未覆盖：履约契约仍有统一验收前置测试需要补齐，未放行整批履约回归。

## 2026-11-03 · v2026.11.03-rental-fulfillment-regression-audit

- 验证：普通订单、履约、支付、在线支付、车辆验收 5 个契约文件共 74 项；66 项通过，支付/在线支付/车辆验收全部通过。
- 未通过：履约 5 项、订单 3 项。当前失败表现为履约完成接口返回 409，以及旧订单测试仍期待未满足新支付/库存锁定规则的车辆锁记录；未将该批标记为生产通过。
- 后续：逐项核对失败请求前置状态，按已确认业务规则修正测试/实现，不增加旧逻辑兼容分支。

## 2026-11-03 · v2026.11.03-rental-rules-fee-http-evidence

- 验证：租赁纯规则 3 个文件、16 项通过；费用中心隔离 HTTP 套件 3 个文件、8 项通过；临时 MySQL 迁移、seed 和清理均成功。
- 覆盖：租赁状态/时限/费用计算、费用目录服务、客户费用快照和费用定价规则。
- 未覆盖：全量跨业务回归、真实支付渠道、真机和生产发布演练仍待完成。

## 2026-11-03 · v2026.11.03-enterprise-hosting-http-regression

- 验证：隔离编排运行企业主订单、托管运营管理、托管业务三套契约测试，3 个文件、15 项全部通过；11 份迁移和 seed 成功，临时库已清理。
- 覆盖：企业主订单转换/支付/履约、托管车辆操作权限、收益与托管主链。
- 未覆盖：全量跨业务回归仍有既有失败；真实支付、真机和生产发布演练仍待完成。

## 2026-11-03 · v2026.11.03-enterprise-isolated-http-evidence

- 验证：企业隔离 HTTP 契约测试完成，`enterprise-bookings.contract.test.ts` 3 项全部通过；临时库 11 份迁移和 seed 成功，测试库已精确清理。
- 迁移边界：历史 trigger 迁移重写后在当前 MySQL 权限环境成功执行，不依赖 `SUPER`。
- 未覆盖：企业/托管全套 HTTP 套件、真实支付渠道、真机和生产发布演练仍待完成。

## 2026-11-03 · v2026.11.03-hosting-cost-charge-pc-page

- 代码/API：新增 PC 管理端托管成本收款页面和 API 封装，支持状态筛选、独立成本原因展示、余额收款；新增托管中心路由和标题映射。
- 变更文件：`admin-console/src/api/hosting.ts`、`admin-console/src/modules/hosting/pages/HostingCostChargesPage.vue`、`admin-console/src/router/routes.ts`、`admin-console/src/layouts/AppShell.vue`。
- 验证：`npm.cmd run typecheck`、`npm.cmd --prefix admin-console run build` 通过；构建仅有既有 chunk size warning。
- 边界：转账收款、成本收款审核流及真实财务渠道仍待补齐；未提交、推送、合并或部署。

## 2026-11-03 · v2026.11.03-hosting-cost-charge-mobile-page

- 代码/API：新增移动管理端托管成本收款页面，支持全部/待收款/已收款筛选、独立成本原因展示和余额收款；从托管工作台增加入口。成本单继续使用独立 `HostingCostCharge` 账本，不参与车主收益计算。
- 变更文件：`mobile-admin/pages/hosting/cost-charges.vue`、`mobile-admin/pages/hosting/index.vue`、`mobile-admin/pages.json`。
- 验证：`npm.cmd --prefix mobile-admin run lint`、`git diff --check` 通过。
- 边界：PC 成本操作页、转账收款和成本收款审核流仍待补齐；未提交、推送、合并或部署。

## 2026-11-03 · v2026.11.03-enterprise-mobile-suborder-fulfillment

- 代码/API：移动管理端企业主订单详情增加已确认库存子订单的“完成履约”操作，调用现有子订单履约接口并刷新主订单状态；保留取消、退款子订单不可履约约束。
- 验证：`npm.cmd --prefix mobile-admin run lint`、`git diff --check` 通过。
- 边界：企业转账/账期授信及真实渠道仍未完成；隔离企业 HTTP 测试因临时 MySQL 迁移在基线迁移阶段未返回最终结果，未计为通过。

## 2026-11-03 · v2026.11.03-enterprise-mobile-admin-operations

- 代码/API：移动管理端企业主订单页接入主订单详情、子订单、共享保证金与发票状态；支持余额支付待处理保证金和生成统一发票，复用 PC 管理端同一接口及权限结果。
- 变更文件：`mobile-admin/pages/enterprise-orders/index.vue`、`mobile-admin/utils/enterprise-orders-api.mjs`。
- 验证：`npm.cmd --prefix mobile-admin run lint`、`npm.cmd run lint` 通过。
- 边界：移动端转账/账期授信、子订单车辆分配和异常处理操作仍待补齐；未提交、推送、合并或部署。

## 2026-11-03 · v2026.11.03-enterprise-admin-master-order-operations

- 代码/schema/API：新增 PC 管理端企业主订单详情接口；订单列表支持展开子订单、共享保证金和发票；支持对待处理共享保证金执行余额支付、生成统一发票并刷新事实状态。
- 变更文件：`backend/src/routes/admin-enterprise-bookings.ts`、`admin-console/src/api/enterprise.ts`、`admin-console/src/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue`。
- 验证：`npm.cmd run typecheck` 通过；`npm.cmd --prefix admin-console run build` 通过。构建仅有既有 chunk size warning。
- 边界：移动管理端同等企业操作、转账/账期授信、异常子订单处理及真实财务渠道仍待后续批次；未提交、推送、合并或部署。

## 2026-11-03 · v2026.11.03-enterprise-master-order-miniprogram-detail

- 变更文档：无业务规则变更；小程序新增企业主订单详情页面并注册企业业务分包路由。
- 代码/schema/API：`miniprogram/api/enterprise.ts` 新增主订单详情查询与余额支付类型化调用；新增 `miniprogram/pages/business/enterprise/detail.vue`，展示主订单金额、子订单、共享保证金和发票，并提供余额支付；后端既有详情与支付接口作为事实源，未新增数据库字段。
- 验证：根级 `npm.cmd run lint`、`npm.cmd run typecheck` 通过；`node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/enterprise.test.ts` 4 项通过。
- 边界：真实微信/支付宝支付、企业转账/账期授信、电子签和真机/HBuilderX 未在本批完成；未提交、推送、合并或部署。

## 2026-11-02 · v2026.11.02-rental-design-approved-implementation-plan

- 批准状态：用户明确批准端到端设计并要求继续推进；本轮形成六批次路线及第一批6项任务，实施计划待用户评审，不等于业务实现或生产交付完成。
- 变更文档：新增 `docs/superpowers/plans/2026-11-02-rental-business-line-implementation.md`；更新设计批准状态、统一开发计划入口及文档索引。本条补充既有记录，不改写历史批准时间。
- 代码/schema/API：未修改；拟影响契约、目录/快照、权限、三端配置及隔离测试；计划明确当前分支复用、无全局状态替换、无长期兼容双写、无开发库直接迁移。
- 专业协作：Software Architect主责六批依赖与首批文件/接口，Test Automation Engineer核对真实测试参数、隔离MySQL及跨端证据。Codex核对package scripts、状态及同步脚本、目录API、页面注册与核心设计后整合。采纳契约同步复用及小程序费用测试补注册；浏览器trace增强留到证据任务评估，未提前修改测试配置。
- 计划复核：采纳Software Architect的三项补充，明确保险精确标识、遗留目录空值/停用待配置迁移策略及到期判定纯函数接口，不新增未经确认经营政策。
- 已执行验证：根级 `npm.cmd run lint`退出0（844文件、阻断0、存量警告1）；`npm.cmd run typecheck`退出0，移动端是scaffold校验，不等于完整产物编译。计划文档、链接与差异检查见本轮交付。
- 未覆盖：未运行业务/隔离HTTP/浏览器测试，未写数据库、迁移、seed或触发真实渠道；尚无完整业务线生产证据。
- 兼容及回滚：本轮仅新增计划并修改批准状态/导航，按本批文档范围撤销即可；保留其他既有未提交修改，无数据库或外部状态回滚；未提交、推送、合并或部署。

## 2026-11-02 · v2026.11.02-handover-addition-deadline-start-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认追加补款30分钟从工作人员生成追加补款单时开始，刷新或重试支付不重置；移除倒计时起点待确认项。
- 代码/schema/API：未修改；三端同一后端截止时间、超时只取消本次追加、原订单交车条件不变。
- 验证：文档差异及待确认项清理核对；未运行lint/typecheck/业务测试，无数据库或外部服务操作。
- 专业协作：Codex直接整理明确答复，未新增Agent调用。
- 兼容与回滚：撤销本批文字与版本记录即可，保留其他未提交修改；无代码/schema回滚，未提交、推送或部署。

## 2026-11-02 · v2026.11.02-handover-addition-timeout-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认追加补款限时30分钟，超时只取消本次追加，不影响原订单正常交车。
- 设计同步：追加明细倒计时、超时关闭支付入口及保留记录、三端状态展示和超时流程图；倒计时起点建议待补款记录创建时间，明确标为待核对，不冒充已确认。
- 代码/schema/API：未修改；无数据库或外部服务操作，不表示超时任务及支付并发处置已实现。
- 验证：文档差异及规则文本核对；未运行lint/typecheck/业务测试。
- 专业协作：Codex直接记录明确答复，未新增Agent调用。
- 兼容与回滚：原订单交车条件、费用及状态保持既有规则；撤销本批文档与记录即可，无代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-handover-addition-price-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认交车追加按追加当时费用中心有效价格计费并冻结本次报价。
- 设计同步：追加报价记录版本、时间、单价、数量、计价依据及金额；后续目录改价不重算冻结追加报价，不覆盖原订单快照。同步线稿和流程图，移除价格时点待确认项；续租沿用对应项目已冻结规则，补款期限仍待确认。
- 代码/schema/API：未修改；仅整理已确认规则，无数据库或外部服务操作，不表示冻结追加报价已实现。
- 验证：文档差异检查及价格规则文本核对；未运行lint/typecheck/业务测试。
- 专业协作：Codex直接记录用户明确答复，未新增Agent调用。
- 兼容与回滚：保留原订单价格、已确认续租规则及其他未提交修改；撤销本批文字和版本记录即可，无代码/schema回滚，未提交、推送或部署。

## 2026-11-02 · v2026.11.02-handover-unpaid-addition-cancel-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第3.3及4.1节；用户确认未付款追加可以撤销，撤销后按原订单正常交车，原订单交车条件不变。
- 设计同步：PC/移动管理端撤销入口、小程序已撤销展示并关闭该笔支付入口、保留记录；补充流程图并移除相关待确认项。已付款追加不按未付款撤销，支付与撤销并发一致性留待实施验证，不新增退款政策。
- 代码/schema/API：未修改；仅记录规则与页面设计，无数据库及外部状态操作。
- 验证：文档差异及新增规则文本核对；未运行lint/typecheck/业务测试。
- 专业协作：本批由Codex直接记录明确答复，未新增Agent调用。
- 兼容与回滚：保留原订单、已生效费用及其他未提交修改；撤销本批文字与版本记录即可，无业务代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-handover-extra-services-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第3.3及4.1节；用户确认订单支付后不允许用户自行追加服务或附属产品包，交车时允许工作人员追加，补款完成后才生效。
- 设计同步：PC/移动管理端工作人员入口、小程序待补款展示与支付、追加明细线稿及流程图；未付追加不生效，原费用不覆盖。追加价格时点、支付期限及未付追加对整单交车的影响明确待确认，不套用其他流程时限。
- 代码/schema/API：未修改；仅更新规则与页面设计，不代表实际追加或支付链已实现。
- 验证：文档差异及新增段落核对；未运行lint/typecheck/业务测试，无数据库或外部服务操作。
- 专业协作：本次为明确业务答复的文档整理，Codex直接完成，未新增Agent调用。
- 兼容与回滚：保留原订单快照及已确认交车条件，仅撤销本批文档及记录；无代码/schema回滚，未提交、推送或部署。

## 2026-11-02 · v2026.11.02-renewal-daily-fees-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第3.4及4.1节；用户确认按日服务/附属产品包续租自动延续原选择，按新增计费天数收费，沿用原订单单价及累计收费天数上限。
- 设计同步：补累计封顶差额公式、80元示例、续租费用跨端线稿和流程图；上限不因续租重置，支付成功更新累计计费，失败/超时不改变原记录；不将冻结服务单价扩展至新增租金定价。
- 代码/schema/API：未修改；未执行数据库或外部渠道操作。既有30分钟全额支付、库存确认、无需重复签署规则不变。
- 验证：文档差异检查及累计封顶示例算术核对；未运行lint/typecheck/业务测试。
- 专业协作：本批为明确答复的文档整理，Codex直接完成，未新增Agent调用。
- 兼容与回滚：仅撤销本批文档及记录，不改历史快照、其他未提交修改或业务状态；无代码/schema回滚，未提交、推送或部署。

## 2026-11-02 · v2026.11.02-special-rental-extra-fees-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4节、第4.1节及第5节；用户确认特惠订单可额外付费选购服务或附属产品包，额外费用也不使用优惠券或会员折扣。
- 设计同步：特惠预订应付为套餐价加额外选购费用；套餐已含项目标明不另收费，额外项目显示计价明细；小程序及PC/移动管理端统一执行优惠限制，移除相关待确认项。分润属性不因特惠禁用优惠自动改变。
- 代码/schema/API：未修改；本批仅记录规则和页面展示，不表示报价、费用快照或三端页面已实现。
- 验证：文档差异和特惠规则一致性核对；未运行lint/typecheck/业务测试，无数据库或外部服务操作。
- 专业协作：本批为明确答复的文档记录，由Codex直接完成，未新增Agent调用。
- 兼容与回滚：保留既有特惠履约、套餐取消规则及历史快照；仅撤销本批文字与版本记录，无代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-rental-product-pack-quantity-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认附属产品包允许选择多件/多套，计价方式及数量上限由后台逐项配置；同步费用字段、配置表单、小程序数量选择线稿及未决项。
- 代码/schema/API：未修改；后续须由后端校验项目数量上限并冻结选购数量/单位/规则，PC与移动管理端配置规则一致。本次未增加仓储或实物库存需求，未预设实际价格或上限数值。
- 验证：文档差异及确认规则文本核对；未运行lint/typecheck/业务测试，无数据库或外部服务操作。
- 专业协作：本批为用户明确规则的文档记录，Codex直接更新，未新增Agent调用。
- 兼容与回滚：沿用配置只影响新订单、历史快照不变的规则；撤销本批文档与版本条目即可，无代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-rental-protection-selection-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认可配置多个保障方案，同一订单最多选择一个，不叠加收费；移除保障方案互斥待确认项。
- 代码/schema/API：未修改；设计同步小程序单选、PC/移动同规则及后端互斥校验。是否必选沿用费用项目配置；多个互斥方案同时必选视为配置冲突，须阻止生效并提示，不推定用户已确认所有保障必买。
- 验证：文档差异和相关规则文本核对；未运行lint/typecheck/业务测试，无数据库或外部服务操作。
- 专业协作：本批为明确答复的文档记录，Codex直接更新，未新增Agent调用。
- 兼容与回滚：不改变旧订单快照及其他已确认规则；撤销本批文字与版本记录即可，无业务代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-rental-fee-selection-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；用户确认每个费用项目独立配置必选/可选，分组不统一限定。先判断适用条件，适用的必选项自动计入且不可取消，可选项由用户选择，支持数量的项目可调整数量；页面展示收费依据。
- 代码/schema/API：未修改；PC与移动管理端采用相同配置规则。具体项目的必选/可选取值仍待逐项核对，不推定异地费对全部订单收取。
- 验证：文档差异及确认规则文本核对；未运行lint/typecheck/业务测试，无数据库或外部状态变更。
- 专业协作：本次为用户明确规则的文档记录，由Codex直接完成，未新增Agent调用。
- 兼容与回滚：保留其他已确认规则和已有未提交修改；仅撤销本批文字及版本记录即可，无代码/schema回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-rental-fee-discount-confirmed

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4节及未决项；用户确认参与分润的费用全部允许优惠，不参与分润全部不可优惠，优惠资格由分润属性派生，不增加独立配置开关。
- 代码/schema/API：未修改；仅更新确认规则。优惠适用范围、券先会员后、日租券互斥及特惠独立价格继续沿用既有规则；历史订单冻结属性不变。
- 验证：核对设计中的相关规则与待确认列表，执行文档差异检查；未运行业务测试，无数据库及外部服务操作。
- 专业协作：本次仅记录用户明确答复，由Codex直接更新，未新增Agent调用；前批代码审查结论不作为此规则已实现的证据。
- 回滚：撤销本条记录并恢复本次文档文字，无业务代码或数据库回滚；未提交、推送或部署。

## 2026-11-02 · v2026.11.02-rental-fee-detail-design

- 变更文档：`docs/superpowers/specs/2026-11-01-rental-business-line-design.md` 第4.1节；补充五个订单费用板块、具体收费项、计价/分润/优惠属性划分、逐项金额公式、示例、PC/移动管理/小程序线稿及费用流程图。
- 状态：用户指定的板块与示例已确认；字段、布局及具体项目计价策略仍按正文标为建议/待确认，不视作总体设计批准。优惠资格后续确认见 `v2026.11.02-rental-fee-discount-confirmed`。
- 代码/schema/API：未修改。记录后续影响面：费用目录与报价、建单/详情快照、共享类型、分润和三端页面；当前数组/对象快照不一致、保险按字符串识别、异地重复收费风险、应付误标实付、默认服务费160及移动订单详情缺口均待实施修正。
- 专业协作：Backend Architect主责后端费用审查；Frontend Developer协作页面和契约审查；Codex独立读取核心计算/类型/schema/页面并核对2360元示例。采纳分组与项目分离、单一计算来源、冻结逐行快照及保证金分账建议；未默认采纳任何具体费项必选、保险互斥或产品计价政策，待用户逐项核对。
- 验证：只读源码检查；文档空白检查及新增内容/示例算术检查见本轮交付。未运行lint/typecheck/业务测试，未访问数据库或真实渠道，不能据此声称实现或生产通过。
- 兼容边界：其他业务线不强制套用租赁五组；旧费用类型需逐项核对映射，后续不增加无真实依赖的兼容层；不改变既有订单金额及用户已确认流程。
- 回滚：只撤销本批第4.1节与本条记录；保留其他已有未提交修改，无数据库、资金或外部状态回滚。本轮未提交、推送或部署。

## 2026-11-01 · v2026.11.01-rental-process-design

- 变更文档：新增《房车租赁业务线端到端设计》；记录逐环节核对后的普通租赁、特惠、企业、托管、静态停放、支付、履约、异常费用、分润和提醒规则。
- 代码/schema/API：未修改；本批仅整理业务设计和跨端页面/流程边界。
- 已确认重点：支付成功须结合管理端库存确认才锁库存；订单异常费用需展示、异议、协议签署或24小时超时自动处置；企业主订单统一收款和共享保证金；托管费用中心配置冻结在新订单。
- 验证边界：未运行代码测试、数据库写入、真实支付、电子签、OSS/CDN、真机或生产验收；设计中的生产规则仍需实现后按隔离数据库和外部渠道验证。
- 回滚：删除本设计文档并恢复本条记录即可；不涉及数据库、外部服务或生产数据。

## 2026-11-01 · v2026.11.01-rental-state-model-confirmed

- 业务确认：后续实现采用订单生命周期、库存决策、支付汇总三条独立状态轴；退款处理中、异常挂起、已结算待补款和反向库存决策审核不得只用订单主状态表达。
- 代码/schema/API：未修改；仅更新设计记录。
- 验证边界：未运行代码或数据库测试；并发库存、退款在途和状态转换仍需隔离测试库验证。
- 回滚：恢复设计文档和本条记录即可，无数据库或外部状态变更。

## 2026-11-02 · v2026.11.02-rental-settlement-confirmed

- 业务确认：托管收益按租赁订单逐单结算，复核后计入车主钱包；车主自主提交提现，财务 PC 审核并执行付款；车主成本未处理完成前暂停收益付款，不自动抵扣。
- 设计补充：并发库存采用首个同时满足库存确认、支付成功并成功建锁的订单；组合退款先退余额再退渠道；企业授信逾期暂停新订单。
- 代码/schema/API：未修改；仅更新设计记录。
- 验证边界：未运行代码、数据库或外部渠道测试。

## 2026-11-01 · v2026.11.01-rental-baseline

- 变更文档：新增《业务全景与交付基线》，文档索引和统一需求入口增加链接。
- 范围：普通/特惠租赁、企业租车、车主托管、静态停放、库存计价、支付退款、合同、验收、售后、整备、结算与生产门槛；记录R01–R30业务目录、B01–B20问题及源码依据。
- 代码/schema/API：未修改；未运行迁移、seed、reset、开发库写入或生产操作。不是生产交付完成记录，也不批准未决经营政策。
- 验证证据：`git rev-parse --show-toplevel`确认项目根；初始`git status --short`为空，分支`codex/房车租赁业务梳理`，HEAD `481eea3`。`npm.cmd run dev:status`退出0，后端39217与PC5183均HTTP200，数据库迁移只读同步。文档差异及本批本地链接检查结果见本批最终交付；未执行lint/typecheck/业务测试，不能据历史结果声称通过。
- 专业协作：Backend Architect主责后端与托管；Frontend Developer核对三端；Test Automation Engineer核对验证与生产门槛，均只读。Codex独立复核主要资金/续租/企业/计价及环境事实；并发及退款回调风险保留待复现。
- 兼容边界：区分六域目标与旧依赖残留、存在实现与已运行验收、钱包冻结与外部预授权；不恢复旧路由满足旧测试。不涉及HBuilderX/真机、真实支付退款/签署/OSS、生产环境验收。
- 回滚：逐文件恢复本批文档及两处导航链接即可，无数据库回滚；不触及用户文件或外部状态。本批未提交、推送、合并或部署。
## 2026-11-02 · v2026.11.02-rental-execution-healthcheck

- 变更文档：本条记录当前六批次实施的执行状态与验证证据。
- 代码/schema/API：延续已批准的保证金用户侧查询与余额支付接口；未新增兼容层、旧数据迁移或生产操作。
- 验证：`npm.cmd --prefix backend run typecheck` 通过；`npm.cmd run lint` 通过（阻断项0，存量警告1）；小程序订单详情已核对保证金查询位于异步加载链路，接口 `items` 结构一致。
- 状态：实施目标仍为 active，仓库未中断；“planning……”属于目标编排状态未切换，不代表代码失败。后续继续按六批次推进，不能据本条记录声称生产完成。
- 兼容与回滚：当前开发阶段直接改写规则；撤销本条文档记录即可，不涉及数据库、资金或外部状态回滚。

## 2026-11-03 · v2026.11.03-rental-renewal-wallet-payment

- 代码/API：新增 `POST /api/v1/orders/:extensionId/renewal/pay-wallet`；续租申请创建后按创建时间 30 分钟截止，余额一次性足额支付后将续租标记为 `paid` 并直接更新原订单 `returnTime`，不重复执行库存审核。
- 小程序：续租页面在创建续租申请后立即调用余额支付接口，支付成功才提示续租完成。
- 验证：`npm.cmd --prefix backend run typecheck` 通过；`npm.cmd run lint` 通过（阻断项0，存量警告1）。
- 未完成边界：微信/支付宝续租渠道支付、续租超时自动失效 worker、还车异常挂起与保证金释放仍未完成；本条不能作为第三批完成证据。
- 兼容与回滚：开发阶段直接使用新规则，无旧实现兼容层；撤销本条代码和记录即可，不涉及生产数据。

## 2026-11-03 · v2026.11.03-rental-renewal-timeout

- 代码：现有租赁订单超时 worker 新增续租申请扫描；`pending_payment` 续租自创建起超过30分钟自动改为 `cancelled`，只写原订单日志，不修改原租期和库存。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：续租微信/支付宝渠道、还车异常挂起及保证金释放仍待实现。

## 2026-11-03 · v2026.11.03-rental-return-suspension

- 代码：还车验收完成时读取验收结果中的 `issueReports` 与 `metrics.damages`。发现车损则订单进入 `suspended`、车辆进入 `maintenance` 并创建维修任务；其他异常则订单进入 `suspended`，车辆可回收但不结束租期；无异常才沿用原流程进入结算/整备。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：异常费用协议、挂起期间超期减免、保证金释放和维修/整备双验收后的车辆恢复仍待实现。

## 2026-11-03 · v2026.11.03-rental-guarantee-release

- 代码：无损坏、无异常的还车验收完成时，自动释放车辆保证金剩余冻结金额，更新 `OrderGuaranteeLedger` 与 `WalletFreezeLedger`，并将金额原额返入用户钱包；违章保证金继续保持冻结，等待核查或自然日30日释放。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：异常订单协议、异常费用抵扣、违章保证金定时释放和真实渠道支付仍待实现。

## 2026-11-03 · v2026.11.03-rental-violation-guarantee-timeout

- 代码：租赁超时 worker 新增违章保证金自然日30日释放；仅处理已完成或已结算待补款订单的冻结剩余金额，更新两类保证金台账、释放钱包冻结并返还用户余额，已扣除部分不重复释放。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：异常订单协议、异常费用抵扣及微信/支付宝保证金渠道支付仍待实现。

## 2026-11-03 · v2026.11.03-rental-incident-agreement-gate

- schema/API：异常订单处理决定新增用户协议签署时间、签署人和签署证据字段；新增 `POST /api/v1/orders/incidents/resolutions/:id/agreement/sign`，仅关联用户本人可签署。
- 结算闸门：异常处理决定进入 `settled` 前必须存在用户签署记录，否则禁止扣保证金、生成补款或关闭异常订单。
- 验证：`npx prisma generate --schema prisma/schema.prisma` 通过；`npm.cmd --prefix backend run typecheck` 通过。迁移尚未应用到持久开发库。
- 未完成边界：24小时未签署自动结算、费用明细异议页面和真实电子签供应商回调仍待实现。

## 2026-11-03 · v2026.11.03-rental-agreement-deadline

- schema/API：异常处理决定新增 `agreementDueAt`，创建时固定为创建时间起24小时，并在详情返回，作为自动处置 worker 的确定截止时间。
- 验证：`npx prisma generate --schema prisma/schema.prisma` 与 `npm.cmd --prefix backend run typecheck` 通过；迁移尚未应用到持久开发库。
- 未完成边界：截止后自动扣款/生成补款的结算执行仍待接入，当前字段只提供可追溯截止时间。

## 2026-11-03 · v2026.11.03-rental-incident-auto-settlement

- 代码：租赁超时 worker 新增异常处理决定自动结算；超过 `agreementDueAt` 且用户未签署时，自动将决定置为 `settled`，按车辆保证金优先、违章保证金其次扣除可用冻结金额，并写入订单状态日志。
- 规则：自动路径不等待用户签署，符合 24 小时未签署自动扣款/结算规则；已签署协议的决定不重复处理。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：保证金不足部分生成客户补款单、用户侧费用明细异议页面和真实电子签回调仍待实现。

## 2026-11-03 · v2026.11.03-rental-incident-top-up-ledger

- schema：新增 `OrderIncidentTopUp` 独立异常补款单，关联订单和异常处理决定，保存金额、原因、证据、状态、支付截止时间。
- worker：24小时自动处置时，保证金不足部分自动生成 `pending` 客户补款单；原订单金额不回写，异常处理决定保持待补款状态。
- 验证：`npx prisma generate --schema prisma/schema.prisma` 与 `npm.cmd --prefix backend run typecheck` 通过；迁移尚未应用到持久开发库。
- 未完成边界：补款单详情接口、用户支付入口和补款支付成功后的异常订单关闭仍待实现。

## 2026-11-03 · v2026.11.03-rental-top-up-wallet-payment

- API：新增 `GET /api/v1/orders/:id/incident-top-ups` 查询用户本人订单补款单；新增 `POST /api/v1/orders/incident-top-ups/:id/pay-wallet` 余额支付。
- 规则：支付成功写入钱包流水；同一异常决定没有其他待支付补款时自动关闭异常处理决定；不修改原始租赁订单金额。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：小程序补款页面、微信/支付宝渠道支付和真实支付回调仍待实现。

## 2026-11-03 · v2026.11.03-rental-top-up-miniprogram

- 小程序：订单详情新增异常补款清单，展示补款原因、金额和支付状态；待支付补款可直接使用余额支付，成功后刷新订单详情。
- API：接入 `getIncidentTopUps` 与 `payIncidentTopUpByWallet`。
- 验证：`node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/value-fees-contract.test.ts` 通过。
- 未完成边界：微信/支付宝补款渠道和小程序电子签署协议页面仍待实现。

## 2026-11-03 · v2026.11.03-rental-top-up-expiry

- 代码：租赁超时 worker 新增异常补款单过期扫描；超过 `expiresAt` 的 `pending` 补款自动变为 `expired`，防止继续支付过期补款。
- 规则：异常处理决定不因补款过期自动关闭，保留待处理状态供运营重新生成或人工处理。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。

## 2026-11-03 · v2026.11.03-rental-top-up-online-payment

- 后端：统一在线支付服务新增 `incident_top_up` 业务类型；新增 `POST /api/v1/orders/incident-top-ups/:id/pay-online`，支持微信/支付宝创建补款支付单。
- 回调：渠道支付成功后更新补款单为 `paid`，同一异常决定没有其他待支付补款时自动结算。
- 小程序：新增 `payIncidentTopUpOnline` API 契约。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：真实渠道回调需在隔离环境验证，现场扫码保证金支付仍待接入。

## 2026-11-03 · v2026.11.03-rental-guarantee-online-payment

- API：新增 `POST /api/v1/orders/:id/guarantees/pay-online`，支持现场扫码场景使用微信/支付宝创建车辆保证金或违章保证金支付单。
- 回调：新增 `order_guarantee` 统一支付业务类型，渠道支付成功后将对应保证金台账置为 `frozen`，交车前双保证金校验可识别。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：保证金渠道退款、支付失败自动关闭 pending 台账、现场扫码页面和真实渠道隔离验收仍待完成。

## 2026-11-03 · v2026.11.03-enterprise-master-sub-orders-schema

- schema：新增 `EnterpriseMasterOrder` 与 `EnterpriseRentalSubOrder`，分别承载企业主订单统一收款/授信和独立车辆租赁执行；子订单可关联普通 `Order`、车辆及主订单。
- 迁移：新增 `20261103000300_enterprise_rental_orders`，未应用到持久开发库。
- 验证：`npx prisma generate --schema prisma/schema.prisma` 与 `npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：企业成交转换接口、主订单支付/授信、共享保证金、部分履约、主合同和发票仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-request-conversion

- API：新增 `POST /api/v1/enterprise-bookings/:id/convert`，仅已批准且合同/授信条件满足的企业需求可转换。
- 事务：创建一个企业主订单和按车辆数生成的独立租赁子订单，并将需求状态更新为 `converted`；转换幂等，不重复创建主订单。
- 规则：子订单先保留待车辆和库存确认状态，不伪造车辆或普通租赁订单。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：主订单收款/授信支付、子订单车辆报价与库存确认、共享保证金和部分履约仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-master-payment

- API：新增 `POST /api/v1/enterprise-master-orders/:id/pay-online`，企业主订单统一使用微信/支付宝收款，子订单不重复创建支付单。
- 回调：新增 `enterprise_master` 统一支付业务类型，支付成功后更新主订单支付状态和实收金额。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：企业余额/转账/授信账期、保证金、子订单库存确认与部分履约仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-master-wallet-payment

- API：新增企业主订单余额支付接口 `POST /api/v1/enterprise-master-orders/:id/pay-wallet`。
- 规则：余额支付仅扣主订单金额，写入企业主订单实收和钱包流水，子订单不重复扣款。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：企业转账审核、账期/授信结算、主订单保证金和子订单履约仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-wallet-payment-customer-route

- 调整：企业主订单余额支付改由用户侧 `v1/enterprise-master-orders/:id/pay-wallet` 提供，企业客户本人可直接支付；移除管理端同路径实现，避免路由重复。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。

## 2026-11-03 · v2026.11.03-enterprise-sub-order-vehicle-assignment

- API：新增 `POST /api/v1/enterprise-sub-orders/:id/assign-vehicle`，后台为企业子订单分配可用车辆。
- 规则：拒绝已退役、维修中、租赁中的车辆；成功后写入车辆快照、库存确认状态和子订单 `ready` 状态，为部分履约提供基础。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：子订单独立报价、库存冲突并发锁、无库存替换/退款和主订单回写仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-sub-order-duplicate-vehicle-guard

- 规则：企业主订单内车辆分配增加重复占用校验，同一车辆不能同时分配给多个未取消/未退款子订单。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：跨主订单并发库存锁、时间段冲突和车辆替换退款仍待实现。

## 2026-11-03 · v2026.11.03-rental-batch4-progress

- 计划状态：第四批特惠/企业已进入实施，企业主/子订单 schema、需求转换、主订单余额/在线收款和子订单车辆分配已落地。
- 未完成边界：企业共享保证金、转账/账期授信、部分履约、差额重报价、主合同和统一发票仍未完成。

## 2026-11-03 · v2026.11.03-enterprise-sub-order-requote

- API：新增 `POST /api/v1/enterprise-sub-orders/:id/requote`，企业确认差额后更新对应子订单报价，并重新汇总主订单应收金额。
- 规则：已支付主订单禁止直接改价，必须另走补款流程；未确认差额时拒绝更新。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。

## 2026-11-03 · v2026.11.03-enterprise-partial-fulfillment

- API：新增 `POST /api/v1/enterprise-sub-orders/:id/fulfill`，单台子订单可独立完成履约。
- 规则：子订单必须先确认车辆库存；主订单按有效子订单完成数量自动更新为 `partially_fulfilled` 或 `fulfilled`。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：子订单取还车验收、异常回写主订单、无库存子订单替换/退款仍待实现。

## 2026-11-03 · v2026.11.03-enterprise-inventory-resolution

- API：新增 `POST /api/v1/enterprise-sub-orders/:id/resolve-inventory`，无库存子订单可选择替换车辆或标记退款。
- 规则：只更新对应子订单的车辆、库存和退款状态，不影响其他已履约子订单；替换车辆继续要求车辆可用。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：退款资金单、主订单共享保证金回写、跨端企业订单页面仍待实现。

## 2026-11-03 · v2026.11.03-rental-execution-resume

- 计划状态：从“待实施前评审”修正为“执行中”，与实际已落地的规则、普通租赁、履约及企业部分实现同步。
- 修正：移除误生成在 `backend/backend/prisma/migrations` 下的重复迁移文件，唯一迁移目录为 `backend/prisma/migrations`。
- 验证：`npm.cmd --prefix backend run typecheck`、`npm.cmd run lint`、`npm.cmd --prefix backend run test:rental-rules`、`git diff --check` 均通过。
- 未完成边界：隔离 HTTP 写入验证受 MySQL `SUPER` 权限限制；企业共享保证金、合同/发票、托管/停放及生产准备仍未完成。

## 2026-11-03 · v2026.11.03-rental-migration-path-repair

- 修正：补齐异常补款与企业主/子订单的 MySQL 迁移 SQL，迁移现位于后端实际使用的 `backend/prisma/migrations` 路径。
- 验证：`npx prisma validate --schema prisma/schema.prisma`、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 边界：迁移尚未应用到持久开发库，需按开发环境流程在隔离库验证后再执行。

## 2026-11-03 · v2026.11.03-enterprise-shared-guarantee-ledger

- schema：新增企业主订单共享保证金台账，按车辆保证金、违章保证金分账，子订单可通过主订单回写使用。
- API：新增企业主订单保证金查询与配置接口；配置后只在主订单生成台账，不在子订单重复收取。
- 迁移：新增 `20261103000400_enterprise_shared_guarantee`。
- 验证：重新生成 Prisma Client、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 未完成边界：在线支付、异常抵扣、释放和子订单回写仍待接入。

## 2026-11-03 · v2026.11.03-enterprise-guarantee-online-payment

- 支付：新增 `enterprise_guarantee` 统一在线支付类型。
- API：新增 `POST /api/v1/enterprise-guarantees/:id/pay-online`，支付回调成功后将对应主订单共享保证金台账置为 `frozen`。
- 验证：Prisma Client 重新生成、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 未完成边界：企业保证金余额支付、异常抵扣优先级、释放及子订单回写仍待接入。

## 2026-11-03 · v2026.11.03-enterprise-guarantee-wallet-payment

- API：新增 `POST /api/v1/enterprise-guarantees/:id/pay-wallet`，企业主订单共享保证金支持余额支付。
- 规则：余额支付先校验可用余额，再写钱包冻结台账、扣减余额并将保证金置为 `frozen`；重复请求幂等返回已冻结台账。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 未完成边界：异常抵扣优先级、释放和子订单回写仍待接入。

## 2026-11-03 · v2026.11.03-enterprise-guarantee-deduction

- API：新增 `POST /api/v1/enterprise-sub-orders/:id/deduct-guarantee`，企业子订单异常可从主订单共享保证金抵扣。
- 规则：按车辆保证金优先、违章保证金其次自动分配；不足时拒绝整笔操作，成功后子订单进入 `suspended` 并返回分配明细。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 未完成边界：补款单、异常协议、保证金释放和主订单累计异常金额回写仍待接入。

## 2026-11-03 · v2026.11.03-enterprise-master-invoice

- schema：新增企业主订单统一发票记录，按主订单最终净应收金额生成，子订单作为明细快照来源。
- API：新增 `POST /api/v1/enterprise-master-orders/:id/invoice`，已收款企业主订单幂等生成一张发票记录。
- 迁移：新增 `20261103000500_enterprise_invoice`。
- 验证：Prisma Client 重新生成、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 未完成边界：真实税控开票、主合同电子签署及跨端页面仍待接入。

## 2026-11-03 · v2026.11.03-rental-static-parking-isolation

- 库存：企业子订单分配或替换车辆时增加静态停放占用校验。
- 规则：车辆关联 `StaticParkingVehicle` 且处于 `parked`、`checked_in` 或 `active` 时，禁止进入普通/企业租赁池。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-hosting-net-income-base

- 托管收益：托管收入统计改以订单 `commissionFeeSnapshot` 计算净订单额，剔除 `participatesInCommission=false` 的费用项目。
- 规则：费用中心的分润配置只作用于新冻结快照，不回算历史订单；无快照订单暂按实收金额展示。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-hosting-order-wallet-settlement

- API：新增 `POST /api/v1/hosting/income-ledger/:orderId/settle`，按单将托管订单净收益计入车主钱包。
- 规则：收益基于实际收款减去分润快照中不参与分润的费用；车主维修/运营成本不从收益自动抵扣；同一订单结算幂等。
- 验证：`npm.cmd --prefix backend run typecheck` 通过。
- 未完成边界：收益暂停状态、独立车主成本收款单及管理端页面仍待接入。

## 2026-11-03 · v2026.11.03-hosting-income-pause

- schema：托管车辆绑定新增 `incomePayoutPaused`。
- API：新增 `POST /api/v1/hosting/bindings/:id/income-payout-pause`，可暂停或恢复收益付款并记录原因。
- 规则：暂停只阻止收益入钱包，不自动抵扣车主成本；成本仍需独立收款处理。
- 迁移：新增 `20261103000600_hosting_income_pause`。
- 验证：Prisma Client 重新生成、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-hosting-independent-cost-charge

- schema：新增 `HostingCostCharge`，独立记录车主维修、保险、运营等成本收款，不与车主收益流水混合。
- API：新增托管绑定成本收款单创建与查询接口。
- 规则：成本收款单单独记账，不能自动从收益或分润中抵扣。
- 迁移：新增 `20261103000700_hosting_cost_charge`。
- 验证：Prisma Client 重新生成、`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-hosting-cost-wallet-collection

- API：新增 `POST /api/v1/hosting/cost-charges/:id/pay-wallet`，车主成本收款单支持独立余额支付。
- 规则：支付只结清独立成本单，写入车主钱包支出流水，不改变收益分润金额，也不与收益结算流水合并。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-hosting-exit-settlement

- API：新增 `POST /api/v1/hosting/bindings/:id/terminate` 托管退出接口。
- 规则：存在未结束租赁订单或未结清独立成本收款单时禁止退出；退出成功后绑定和合同置为 `terminated`，收益付款自动暂停。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-03 · v2026.11.03-production-readiness-baseline

- 新增 `PRODUCTION_READINESS.md`，记录当前生产准备已验证项和未放行边界。
- 计划状态：第六批生产准备已开始，当前静态检查、类型检查、schema 校验和租赁规则测试通过。
- 未放行：隔离 MySQL 写入迁移、HTTP 跨端回归、真机、真实支付渠道、监控和发布回滚演练。

## 2026-11-03 · v2026.11.03-migration-status-audit

- 只读核验：`prisma migrate status` 识别 11 份迁移，其中 8 份租赁/托管迁移尚未应用到 `daodao_dev`。
- 结论：迁移文件目录与 schema 当前一致；本轮未执行开发库写入，待隔离 MySQL 权限和清理编排完成后再验证。

## 2026-11-03 · v2026.11.03-isolated-migration-attempt

- 尝试在一次性 `daodao_test_run_rental_20261103` 库执行 `prisma migrate deploy`。
- 结果：历史 `20261021000000_mysql_baseline` 在当前超时窗口内失败，未进入租赁迁移；临时库已删除。
- 结论：隔离迁移证据仍未通过，不能宣称生产放行。

## 2026-11-03 · v2026.11.03-isolated-migration-final-result

- 隔离迁移进程已轮询至终态：`20261021000000_mysql_baseline` 完成，`20261021000100_mysql_business_constraints` 因 MySQL 错误 1419 失败。
- 原因：当前数据库账号无 `SUPER` 权限且启用 binary logging；不是租赁迁移 SQL 本身的验证结果。
- 临时数据库已删除；`daodao_dev` 未修改。
## 2026-11-03 · v2026.11.03-isolated-migration-passed

- 按用户批准重写历史约束迁移：移除 8 个依赖 `SUPER` 的 trigger 创建语句，保留 CHECK 约束和条件唯一索引。
- 隔离验证：一次性 MySQL 库成功应用全部 11 份迁移，包含 8 份租赁/托管迁移；验证后已删除临时库。
- 其他验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
- 兼容边界：当前开发阶段无运营数据；trigger 约束改由应用层校验和数据库 CHECK/索引承担。
## 2026-11-03 · v2026.11.03-full-test-gate

- 全量测试入口已实际启动；隔离数据库迁移和 seed 成功，后端测试进入执行。
- 结果：现有跨业务测试出现大量失败（部分路由未注册、历史合作/优惠券/履约断言失败），本轮中止后未宣称全量通过。
- 租赁定向规则测试仍独立通过；全量回归问题需单独拆分修复。
## 2026-11-03 · v2026.11.03-rental-targeted-contract-gate

- 隔离数据库迁移、seed 成功。
- 企业与托管定向契约测试通过：3 个测试文件、15 项测试。
- 全量回归仍有其他存量业务失败，未将全量测试标记为通过。
## 2026-11-03 · v2026.11.03-enterprise-master-list

- API：新增管理端企业主订单分页查询 `GET /api/admin/v1/enterprise-master-orders`，返回主订单、子订单和最近发票摘要。
- 权限：沿用 PC/移动管理端相同的 `ensurePcAdminUser` 规则。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。
## 2026-11-03 · v2026.11.03-mobile-enterprise-orders

- 移动管理端新增企业租赁订单列表页 `pages/enterprise-orders/index.vue`。
- 新增 API 客户端 `mobile-admin/utils/enterprise-orders-api.mjs`，接入主订单分页接口。
- 页面展示主订单收款、子订单数量和共享保证金摘要。
- 验证：根级 lint、移动管理端 scaffold lint、后端 typecheck、`git diff --check` 通过。
## 2026-11-03 · v2026.11.03-pc-enterprise-master-orders

- PC 管理端新增企业主订单页面 `EnterpriseMasterOrdersPage.vue`。
- 新增主订单 API 客户端 `fetchEnterpriseMasterOrders`。
- 新增路由 `/enterprise/master-orders`，沿用企业管理权限。
- 验证：`npm.cmd --prefix admin-console run build` 通过。
## 2026-11-03 · v2026.11.03-enterprise-customer-detail

- 小程序用户侧新增企业主订单详情接口 `GET /api/v1/enterprise-master-orders/:id`。
- 仅允许主订单所属企业账户访问；返回子订单、共享保证金台账和最近发票摘要。
- 验证：`npm.cmd --prefix backend run typecheck`、`git diff --check` 通过。

## 2026-11-04 · v2026.11.04-rental-full-regression-audit

- 全量 `npm.cmd test` 已执行至后端回归：runtime 80/80 通过；后端 186 个文件、991 项中 860 通过、131 失败。
- 失败项集中于既有非租赁合作、服务目录、经营分配、媒体等路由；租赁定向契约与规则测试仍按生产准备文档记录通过，未将全量回归误标为通过。
- 根级 `npm.cmd run lint`、`npm.cmd run typecheck`、`git diff --check` 均通过。
- 生产边界：真实支付渠道、真机/HBuilderX、生产迁移、发布与回滚演练仍未执行。

## 2026-11-04 · v2026.11.04-rental-plan-remainder-audit

- 对计划剩余项完成只读专业审查：租赁三轴契约已同步，但 `Order.status` 仍为通用字符串，旧租赁状态写入点尚未具备专门白名单审计证据。
- 第一批 diff 范围与后续批次改动存在交叉，已记录为未完成项；不能把整棵工作树直接视为第一批范围闭合。
- 隔离迁移成功和精确清理不等于持久库恢复能力；尚未进行备份恢复或逆向 SQL 演练，因此生产放行保持关闭。

## 2026-11-04 · v2026.11.04-rental-order-lifecycle-axis-cleanup

- 租赁 `Order.status` 已统一为生命周期轴：`pending/ready/in_use/suspended/settled_pending_payment/completed/cancelled`。
- 在线支付、转账凭证、库存确认及超时 worker 不再把 `paid/confirmed/refunded` 写入租赁订单生命周期；支付和库存继续使用独立字段/流水表达。
- 验证：后端 typecheck 通过；履约契约 13/13、在线支付契约 15/15 通过，相关隔离临时库已由运行器精确清理。
- 回滚证据仍缺失：本机 MySQL 账号没有 `PROCESS` 权限，独立临时库的 `mysqldump` 在 tablespace 导出阶段失败；未触碰开发库，生产放行继续关闭。

## 2026-11-04 · v2026.11.04-rental-migration-backup-restore

- 在两个独立 `daodao_test_run_*` 临时库完成 12 份迁移、备份、恢复和结构核对；`mysqldump --no-tablespaces` 恢复后两库均为 190 张表，临时库已精确删除。
- 该验证不覆盖 tablespace 导出权限；本机账号缺少 `PROCESS`，因此明确使用 `--no-tablespaces`。
# 2026-11-04 费用中心字段统一

- 版本：rental-fee-center-2026-11-04
- 变更文档：费用中心设计与实施计划
- 代码/API：管理端费用中心将费用板块展示改为费用类型；“不参与分润”文案明确覆盖所有分润和所有优惠；用户费用选项响应不再返回旧费用板块和剔除原因。
- 数据库：新增迁移将租赁费用的费用类型按现有费用板块回填，供新模型读取。
- 验证：根 `npm run typecheck` 通过；待完成定向 HTTP/契约测试和运行时验收。
- 兼容边界：当前项目尚未正式运营，后续应继续清理数据库旧 `group` 与 `commissionExclusionReason` 字段及其写入路径。
- 回滚：开发环境回滚迁移并恢复旧费用响应字段；生产发布需另行授权。

## 2026-11-05 费用中心最终模型
- ValueFee 已统一为 feeType 与 excludeFromCommission，删除 group 和 commissionExclusionReason。
- 开发库已重建并应用最终迁移。
# 2026-11-09 · v2026.11.09-rental-cancellation-settlement

- 退款规则：押金全额退款；优惠券、会员权益及其他平台优惠按订单冻结快照原路返还；计费租金、附加服务费、门店服务费、保险及其他非押金费用按取消标准等比例退款。
- 代码/API：新增取消结算费用分类、权益返还台账和幂等键；用户端与管理端取消统一创建结算记录及现金退款单；删除重新出租冲抵字段和重复优惠券退款回调路径。
- 验证：Prisma schema validate、Prisma Client generate、后端 typecheck、租赁规则单元测试 19/19 通过。完整数据库迁移、四端构建、真实支付渠道和真机退款仍需后续验证。
- 兼容边界：历史签署合同不回写；未正式运营阶段直接删除旧重新出租结算字段，不保留兼容入口；不执行生产数据操作。
# 2026-11-10 · v2026.11.10-task7-cancellation-benefit-review

- 代码/API：取消返还按订单快照状态区分预占释放与已核销返还；已有取消结算按订单幂等回放；会员权益返还失败进入 `needs_manual_review` 并阻止现金退款单创建；会员权益-only 取消也创建结算记录；管理端补齐优惠券返还台账。
- 验证：`rental-order-rules` 隔离测试 19/19 通过；后端 typecheck 通过；取消路由合同断言覆盖 settlement 回放、会员快照和人工复核现金保护。
- 兼容/回滚：不修改金额规则、准驾规则或支付渠道；回滚限于本批取消结算代码与测试，保留已有资金/权益台账。

# 2026-11-10 · Grokbot报告一手证据核对

- 新增 `Grokbot报告与房车租赁流程一手证据核对.md`。
- 记录 Grokbot URL 当前需登录且指定路径 404，无法取得报告正文；未将不可访问内容当作已核对事实。
- 基于源码、现有租赁结果文档和迁移/测试边界整理可复核问题基线、已证实/不成立/待确认分类、解决方向和遗漏项。
- 验证：只读源码/文档核对；未修改业务代码、schema、迁移或测试，未执行写入型测试、支付渠道、真机或生产操作。
- 回滚：删除本次新增结果文档及本 changelog 条目即可，不影响业务运行。
## 2026-11-12 — Task 5 续租流程修正（进行中）

- 文档：更新 `.superpowers/sdd/rental-remediation/progress.md` 的 Task 5 状态。
- 代码：续租申请先进入待审核；管理端确认后才进入待支付；确认时校验订单状态、原还车时间、车辆档期冲突；钱包支付成功后才延长订单还车时间并同步车辆锁；小程序改为提交申请后等待门店确认。
- 验证：`npm.cmd --prefix backend run typecheck` 通过；`npm.cmd run test:ui --prefix miniprogram` 166/166 通过；后端隔离测试因本地 MySQL `127.0.0.1:13307` 未启动未执行。
- 兼容边界：现有旧续租记录若为 `approved`，需要后续数据核查；本批未执行数据库迁移、测试库写入或生产操作。Task 5 尚未完成独立审查。

## 2026-11-12 — Task 6 支付密码基础能力（进行中）

- 代码：新增支付密码哈希、失败次数和锁定字段及迁移；新增设置、短信验证码重置接口；小程序支付密码页改为调用真实接口，移除假成功定时器。
- 验证：Prisma Client 重新生成成功；`npm.cmd --prefix backend run typecheck` 通过；尚未执行数据库迁移和写入型测试。
- 未完成：余额支付、充值退款、提现、续租支付和异常补款尚未统一接入支付密码校验；短信渠道真实送达和隔离数据库验证待后续完成。

## 2026-11-12 — Task 6 敏感余额操作接入（进行中）

- 代码：充值退款、分润提现、续租余额支付、异常补款余额支付统一要求 `paymentPassword`；小程序钱包和异常补款页面增加输入支付密码，微信/支付宝支付不增加平台密码校验。
- 验证：后端 typecheck 通过；小程序 UI 166/166 通过；Task 5 管理端续租合同测试 14/14 通过；`npm.cmd --prefix backend test -- tests/payment-password.unit.test.ts` 在隔离 `daodao_test_run_*` 数据库上 2/2 通过。
- 未完成：其他业务线余额支付调用方仍需逐项核对；短信真实送达、密码错误锁定的隔离数据库测试和完整支付敏感操作回归待后续完成。
- 追加：静态停放余额支付/续费、企业主订单余额支付、托管成本余额支付也已在后端接入同一支付密码校验；在线支付仍不校验平台支付密码。

## 2026-11-12 — Task 6 调用方回归补齐（进行中）

- 代码/API：普通租赁订单余额及余额+微信/支付宝组合支付、营地余额支付、旅游余额支付、托管收益提现补充支付密码校验；企业主订单、静态停放支付/续费和托管收益页面补齐密码输入与请求字段。
- 验证：`npm.cmd --prefix backend run typecheck` 通过；静态停放续费 API/页面专项测试 8/8 通过；`git diff --check` 通过。
- 兼容边界：微信/支付宝渠道支付不要求平台支付密码；PC/移动管理端管理员代付不套用户密码；HBuilderX、真实短信送达、HTTP 隔离回归和浏览器/真机验收仍待完成。

## 2026-11-13 — Task 6 短信重置与并发锁定补齐（进行中）

- 代码/API：小程序支付密码页新增短信验证码发送与重置闭环；`sendCode` 支持 `payment-password-reset`；支付密码错误次数更新改为按当前失败次数条件更新，避免并发请求覆盖计数。
- 验证：`npm.cmd --prefix backend run typecheck`、`npm.cmd run lint`、`npm.cmd run test:ui --prefix miniprogram`（166/166）通过。
- 未完成：全入口 HTTP/契约拒绝与通过回归、真实短信渠道送达、并发锁定专门测试、HBuilderX 和最终独立审查。

## 2026-11-13 — 隔离后端测试迁移阻塞修复

- 环境：清理 3 个被中断后遗留的 `daodao_test_run_*` 测试库；这些库的 `_prisma_migrations` 中基线迁移处于已开始未完成状态，导致后续部署重复等待。
- 验证：重新创建隔离库后完整应用 33 个迁移并完成 seed；`tests/payment-password.unit.test.ts` 2/2 通过；`tests/rental-payment-progression.contract.test.ts` 24/24 通过；测试库由仓库编排器完成清理。
- 边界：未修改 `daodao_dev`、迁移文件或生产数据；基线迁移包含大量外键变更，首次执行需等待完成，不应在中途终止。

## 2026-11-13 — Task 6 HTTP 回归收口

- 验证：`rental-payment-progression.contract.test.ts` 24/24；`payments.contract.test.ts` 16/16；`campsite.contract.test.ts` 3/3；`tour.contract.test.ts` 2/2；`hosting.contract.test.ts` 8/8；全部使用隔离 `daodao_test_run_*` 数据库并完成清理。
- 测试夹具：为余额支付/提现账户补充支付密码和资金来源；为保证金交车用例补充已签署租赁合同，满足 Task 4 交车门禁。
- 状态：Task 6 的代码与隔离回归范围完成；真实短信送达、HBuilderX 编译和真机/浏览器验收仍属于最终整体验收边界。下一顺序进入 Task 7 异常结算预审。

## 2026-11-13 — Task 7 异常结算安全边界修正（进行中）

- 代码/API：异常协议超过 24 小时未签署时仅生成系统提醒，不再自动写入签署时间、扣保证金、生成补款或结算；管理员确认结算不再强制用户签署，并校验扣款不超过已确认责任金额上限；保证金扣减改写入独立 `OrderGuaranteeLedger`，不再改动用户钱包余额或 `WalletFreezeLedger`。
- 验证：`npm.cmd --prefix backend test -- admin-order-aftersale.contract.test.ts` 使用新建隔离 `daodao_test_run_*` 数据库通过 14/14；`npm.cmd --prefix backend run typecheck` 通过。
- 兼容边界：钱包补偿仍按既有钱包流水处理；本批尚未完成保证金不足时的补款幂等、订单完成/归档门禁、管理员/小程序确认状态 UI、HBuilderX 和真实渠道验收。
- 回滚说明：本批仅修改异常结算服务、路由及契约断言，未修改生产数据；如需回退，应同时恢复超时 worker 与异常结算路由的同一版本，避免台账与钱包路径混用。

### 追加进展

- 保证金不足时，管理员确认会按可用保证金扣减并生成待支付补款；存在待补款时订单转为 `settled_pending_payment`。
- 还车完成和订单归档均增加未支付补款门禁；后端类型检查及异常售后隔离契约 14/14 通过。
- 钱包补款和微信/支付宝补款回调在全部补款支付完成后，会将异常结算标记为已结算，并把仍处于 `settled_pending_payment` 的原订单推进为 `completed`。
- 全量门禁：`npm.cmd run lint`、`npm.cmd run typecheck`、`npm.cmd run build --prefix admin-console` 均通过。
- 驾驶证核验边界调整：系统仅要求存在当前用户的 OCR 识别会话并校验姓名、有效期；车辆准驾类型与系统参数匹配改由人工核验，不再因缺少或不匹配 `licenseTypes` 配置阻断下单。
- 回归修正：钱包契约 fixture 已补充 6 位支付密码，提现相关用例在隔离 MySQL 上恢复为 5/5；微信转账单测 mock 已补齐 `$queryRaw` 事务接口。

## 2026-11-14 — Task 10 须知版本留痕（进行中）

- 代码/API：订单创建现在要求提交当前车辆租车须知版本并明确同意；后端拒绝空须知、过期版本和未同意请求，并在订单保存 `rentalNoticeVersion`、`rentalNoticeAcceptedAt`、`rentalNoticeAcceptedById`。
- 小程序：确认页将当前须知版本和同意标记随订单创建请求提交。
- 数据库：新增 MySQL migration `20261114000100_order_rental_notice_acceptance`。
- 验证：`npm.cmd run lint`、`npm.cmd run typecheck`、`npm.cmd --prefix backend run prisma:generate` 通过。
- 未完成：现有订单创建契约 fixture 仍需批量补齐须知字段；须知留痕专项 HTTP 测试、HBuilderX、响应式和最终全量门禁待完成。
