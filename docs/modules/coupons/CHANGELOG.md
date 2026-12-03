## v2026.12.01-ui-direction-b-batch6 · 2026-12-01

- 小程序特惠商城、优惠券详情和我的优惠券，以及 PC 和移动管理端优惠券中心按已确认的第六批线框落地方向 B。领取、购买和立即使用为实心主操作，分享和兑换优惠券用描边。
- 本批按已确认建议调整移动管理端子页顶栏和同一可视操作区的实心主按钮层级。沿用「平台」及各端原有状态和类型用词，沿用现有 API、字段、业务规则和数据库结构。
- 更新本 CHANGELOG。根目录 lint、typecheck、PC 构建和定向测试的命令及结果见第六批仓外交付证据。小程序和移动管理端需在 HBuilderX 中人工编译验证。
- 撤销本条页面改动提交后，这些页面可回到 `fbe85cfde8e4024ac73b7c3d418c914cb41a4024`。方向 B 工作树回滚点为 `a8df0fee6115b02e426ec4ccbeb790651b604701`。无需回滚数据。

# 优惠券模块变更记录

## v2026.11.26-mobile-coupon · 2026-11-26

微信平台员工接入优惠券中心，共用 PC 模板、复制、试算及生命周期动作。补齐模板复制时的抵扣类型、单位与数量，状态变更和审计统一事务。新增按模板分页的领用查询，不返回手机号。契约见《跨端契约现状》，回滚可撤回微信入口及接口，已产生的审计与优惠券数据继续保留。 隔离契约 5 项通过，覆盖撤权、状态冲突、审计和日租抵用券复制；后端类型检查通过。

## V2026.10.12-orphan-api-cleanup · 2026-10-12

- 代码/API：删除 `miniprogram/api/coupon.ts` 中没有任何仓库内调用、且后端未注册对应 `/v1/coupons/:id/share` 路由的 `shareCoupon` 包装函数；保留优惠券领取、可用性、我的优惠券、邀请统计和分享中心已注册接口。
- 影响范围：未修改后端路由、Prisma schema、数据库数据、邀请分享接口或优惠券页面。
- 验证：`codebase-index` 预编辑上下文确认无直接调用；精确检索确认无 `shareCoupon`/`coupons/:id/share` 业务引用或注册路由；小程序 UI/单元测试 133/133 通过，`git diff --check` 通过。
- 兼容边界：仓库外调用方未在本次源码证据范围内；如确有外部需求，应按现行后端契约重新设计，不恢复无后端实现的旧包装。
- 回滚：恢复该函数即可，无数据库或运行时回滚。

## V0.1.1 · 2026-09-26

- 变更文档：`docs/modules/coupons/CHANGELOG.md`，记录并发领取的修复与验证边界。
- 代码/结构/API：`claimCoupon` 在同一数据库事务内使用库存字段条件原子递增，预留成功后才建立用户券；库存已满时沿用现有“优惠券已领完”响应。无 API 字段或数据库迁移。
- 验证证据：针对 `backend/tests/coupon.contract.test.ts` 的末张券双人并发领取测试、后端类型检查及全仓测试；首次生产工作流 36219221348 在该测试发现两次领取均成功，发布未开始。修复后的最终检查和发布状态以工作流结果为准。
- 兼容边界：用户券唯一约束和其他领取条件保持原样；邀请奖励调用同一服务，也获得库存原子检查。未对生产数据执行领取或清理。
- 回滚说明：回滚该后端服务提交即可恢复旧实现，不涉及数据迁移；旧实现有超发风险。

## V2026.09.30-daily-rental-foundation · 2026-09-30

- 文档：更新《后续开发目标与执行计划》的最终范围、实施裁定及未完成项。
- 代码：新增日租券纯计价函数，以每日租金分值计算一券一天抵扣；无schema/API变更，尚未接入订单。
- 验证：vitest run --config vitest.daily-unit.config.ts，3 项通过；独立配置不初始化数据库。全量及业务链路尚未验证。
- 兼容：现有券和订单行为未变，daily分类不能视为已完成日租券。
- 回滚：移除新增计算函数、测试及独立测试配置；无数据迁移。

## V2026.09.30-daily-rental-coupon-schema · 2026-09-30

- 代码/schema/API：Coupon 增加 `couponKind`、`unit`、`quantity`；UserCoupon 增加 `remainingUnits`、`reservedUnits`；新增数据库迁移 `20260930160000_daily_rental_coupon_fields`。优惠券后台可创建“日租抵用券”，按天数登记，统一留在优惠券中心。
- 服务：新增 `reserveDailyRentalCoupon`，以事务条件更新方式锁定用户日租券天数，并写入订单关联字段；新增按每日租金计算抵扣的纯函数。普通订单路由尚未调用该锁定函数，不能视为已完成下单链路。
- 验证：backend/admin-console typecheck 通过；日租计算独立测试 3 项、优惠券页面测试 4 项通过。数据库迁移尚未在真实业务库部署。
- 兼容：默认券种仍为金额券；现有用户券初始化为其模板数量或 1；未改写历史订单金额。
- 回滚：回退新增代码、管理端字段与迁移；执行数据库回滚前须确认测试库和生产数据边界。

## V2026.09.30-daily-rental-order-integration · 2026-09-30

- 代码/API：普通租赁报价和创建订单识别 `daily_rental_day`；按车辆报价快照的每日租金计算日租抵扣，不抵扣保险、服务费、异地费或押金。创建订单事务原子锁定券天数并写入订单关联；可取消订单释放锁定天数。
- 服务：新增日租券释放函数；金额券仍按原有单张券核销路径执行。
- 验证：backend typecheck 通过；日租计算测试 3 项通过。尚未完成真实数据库迁移、支付回调、改期/提前还车最终核销及四端界面验收。
- 兼容边界：现有订单仍保留金额快照；日租券必须是 `couponKind=daily_rental_day` 且 `unit=day` 才进入新路径。
- 回滚：回退订单路由和券服务改动并停用新增券种；数据库字段回滚须先确认数据状态。

## V2026.09.30-daily-rental-finalization · 2026-09-30

- 代码/API：订单还车履约节点完成时，日租券由 reservedUnits 转入最终核销；同一订单重复完成不会重复核销。订单取消仍释放预占天数；未取车取消与还车完成分别走释放/核销路径。
- 兼容边界：只处理 `couponKind=daily_rental_day` 且 `unit=day` 的券，金额券逻辑不变；最终核销依据订单 pricingSnapshot 的 rentalDays。
- 验证：backend typecheck 通过；端到端履约与真实数据库核销尚未完成，仍需专项契约测试和隔离数据库验证。
- 回滚：回退履约服务和券服务改动；已产生的日租券锁定流水须按订单逐笔核对。

- 迁移修正：补回并验证 `20260930160000_daily_rental_coupon_fields/migration.sql`，此前测试库只生成了 Prisma Client 未应用字段迁移，导致 seed 报 `Coupon.couponKind` 缺失；现已在 `daodao_test` 应用 150 个迁移并通过 seed。
- 新增验证：`fulfillment.contract.test.ts` 11 项、`coupon.contract.test.ts` 5 项全部通过。


## V2026.09.30-daily-rental-contract-hardening · 2026-09-30

- 代码/API：优惠券返回载荷新增 `couponKind`、`unit`、`quantity`、`remainingUnits`、`reservedUnits`、`usableDays`，日租券在可用性查询中会按剩余天数拦截；发放记录仍统一由优惠券中心管理。
- 订单一致性：订单只预留报价实际可抵扣的天数，取消和还车核销从 `pricingSnapshot.dailyRentalRedeemedDays` 读取，避免“部分天数抵扣却按整单天数锁定/释放”的错误。
- 验证：backend typecheck 通过；`fulfillment.contract.test.ts` 11 项、`coupon.contract.test.ts` 5 项通过。
- 边界：本次仅完成后端日租券契约加固；小程序展示、支付退款、改期/提前还车策略和四端专项验收仍未完成。
- 回滚：回退本条订单快照、券服务和接口载荷改动；数据库字段迁移不得在已有真实数据后直接删除。


## V2026.09.30-miniprogram-daily-rental-display · 2026-09-30

- 小程序：优惠券标准化模型识别日租抵用券，并以“可抵扣 N 个租赁日”展示剩余天数，不再把日租券按金额券显示。
- 验证：小程序优惠券单元测试通过，完整 UI/契约测试通过，H5 构建通过。
- 边界：本次只调整展示与字段标准化；优惠券发放入口仍统一由优惠券中心负责。


## V2026.09.30-refund-reservation-release · 2026-09-30

- 退款：普通租赁订单全额退款审核通过时，如果日租抵用券仍处于订单预留状态，则按订单快照返还预留天数；部分退款或已完成还车核销的订单不重复返还。
- 验证：`admin-finance.contract.test.ts` 19 项通过，backend typecheck 通过。
- 边界：真实微信/支付宝渠道退款仍需在配置真实商户凭证和回调环境后做真机验收。


## V2026.09.30-one-day-per-coupon-correction · 2026-09-30

- 规则纠正：日租抵用券严格按“1 张券 = 1 个可使用日”处理。PC 创建日租券时不再填写多日数量，后端发放实例固定为 1 个可用日；`quantity` 不再作为单张用户券的余额。
- 兼容边界：现有已发放多单位测试数据不会被自动拆分；真实运营数据启用前需按一张一日重新生成或迁移。
- 验证：backend、admin-console typecheck 通过；小程序优惠券测试需重新执行。
## 2026-10-12 · miniprogram-orphan-availability-helper-cleanup

- 版本/日期：`2026.10.12-miniprogram-orphan-availability-helper-cleanup-v1`，2026-10-12。
- 代码/API：删除小程序 `miniprogram/api/coupon.ts` 中没有调用方的 `checkCouponAvailability` 及其专用参数/结果类型；后端 `/v1/coupons/check-availability` 和后端契约测试保留，不把客户端封装清除误判为后端接口下线。
- 验证：删除前以 `codebase-index` 调用关系和全仓精确检索核对；小程序 UI/单元测试 133/133 通过，索引刷新后 `main` 为 `ready` 且无陈旧条目；其余优惠券列表、详情、领取、我的优惠券和邀请链路未修改。
- 兼容边界：仓库外客户端调用不在当前源码证据范围；新增页面应重新按现行后端契约接入。
- 回滚：从 Git 历史恢复 helper 与两个类型即可。
