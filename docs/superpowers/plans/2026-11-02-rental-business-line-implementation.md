# 房车租赁业务线实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 专业Agent按项目规则提供领域审查；Codex主责实现与整合。用户未授权提交、推送、合并、部署或生产数据操作，不执行技能模板中的自动提交步骤。

**Goal:** 将已批准租赁设计按六批次落实为四端一致、可验证且具备生产交付证据的业务线。

**Architecture:** 以小程序为业务锚点、后端为计算与状态唯一事实源，沿用现有字典同步机制建立租赁专用契约，不新建共享包。先交付规则及费用目录基础，再将普通租赁交易链与其全部消费者一次切换；履约、特惠/企业、托管/停放依次接入，不保留无真实依赖的旧业务旁路。

**Tech Stack:** TypeScript、Node.js/Fastify、Prisma/MySQL 8.4、Vue、uni-app、Vitest、Node test、Playwright；不新增依赖。

**Spec:** [已批准设计](../specs/2026-11-01-rental-business-line-design.md)。2026-11-02用户明确确认设计并要求继续推进。本计划状态：执行中；第一批已落地，第二至第四批已部分落地，当前继续收口第四批并补齐第五批依赖。

## Global Constraints

- 当前分支 `codex/房车租赁业务梳理`、工作区 `D:/codex-xm/daodaorv`，保留已有未提交文档；沿用该分支，不另建分支或worktree。
- PC和移动管理端原则上同能力、同权限规则，不形成上下级审批；复杂财务页面按设计集中PC。
- 金额内部用分，费用行及优惠/调整/退款归属可核对；展示元，不用应付冒充实付，不回填默认收费。
- 费用五组为基本服务、保障服务、增值服务、其他服务、附属产品包；分组不决定项目必选或计价。
- 参与分润允许优惠、不参与分润不可优惠，无独立优惠开关；特惠整体禁用优惠优先。
- 建单冻结目录规则；交车新增按追加时有效目录冻结；续租沿用对应已冻结按日项目单价和累计封顶。
- 建单不锁车；库存确认与一次性足额支付均满足才锁车；普通支付建单起30分钟，转账审核建单起4小时，已付待库存确认从支付成功起4小时。
- 交车追加从补款单生成起30分钟，刷新或重试不重置；付款生效，撤销或超时仅取消追加，原单交车条件不变。
- 可写自动化只用本次新建且精确清理的 `daodao_test_run_*`；HTTP写入前核对 `/ready/identity`；不向 `daodao_dev` seed/reset或运行写测试。
- 开发库迁移先临时库验证、影响审查和备份；本计划不直接执行开发库迁移。生产操作及真实外部付款另需明确授权。
- 接口、schema、权限、seed/fixture、调用方与文档同步；代码改动运行根级lint/typecheck，批次结尾记录实际验证证据与边界。

## Review Focus

1. 其他业务复用订单状态及费用目录：租赁契约隔离，不全局替换枚举；任务1、3测试非租赁调用不受强制五分类影响。
2. 错误收费条件或篡改数量：先校验适用范围，再必选/可选与互斥，后端校验逐项上限；任务2、3、4覆盖。
3. 旧快照读写结构不一致或配置变更回算：任务2冻结结构，第二批切换真实建单与详情读写并验证旧快照转换。
4. 金额重复：异地收费单一来源、保证金只在实际抵扣计清偿、退款只冲一次；任务2先纯规则验证，第二/三/五批验证真实流水。
5. 支付/撤销/超时竞态：任务2固定时限边界，第二/三批验证同单并发与回调幂等，不靠等待真实30分钟验证。

## 1. 六批次交付与依赖

| 批次 | 主要范围 | 完成证据 | 当前状态 |
|---|---|---|---|
| 1 规则基线 | 租赁专用三轴、时限、费用快照、计算纯规则、费用目录及PC/移动配置 | 契约同步、规则测试、目录API及配置页面真实隔离验证 | 已实现，隔离HTTP迁移权限验证待补 |
| 2 普通租赁 | 五组报价与详情、优惠、建单、组合支付、库存、审核恢复、取消/退款、提醒 | 同单三端明细一致；并发锁/支付/超时/退款隔离集成通过 | 主链已实现，隔离HTTP与并发证据待补 |
| 3 履约 | 驾驶人/合同、双保证金、验收签字、现场追加、续租、还车挂起、异常协议/费用/抵扣、维修恢复 | 从取车到结清及拒签/24小时异常全链证据 | 主链已实现，隔离HTTP/现场端到端证据待补 |
| 4 特惠/企业 | 特惠套餐与额外选购禁优惠；企业主子单、共享保证金、授信、部分履约、主合同及净额发票 | 套餐不重复收费；单车异常回写主子单；授信逾期控制 | 主/子订单、转换、主订单支付、车辆分配、重报价、部分履约、无库存处理已实现；共享保证金、资金单、合同/发票及跨端页面待补 |
| 5 托管/停放 | 逐单净额分润入钱包、独立成本收款/暂停收益付款、退出；静态停放隔离 | 分润净额对账；成本不自动抵扣；停放车辆不能出租 | 已开始：净收益、逐单钱包结算、收益暂停、独立成本收款及静态停放隔离已实现；退出验收和跨端页面待补 |
| 6 生产准备 | 全链回归、真机、真实渠道、监控、MySQL预生产迁移与恢复、发布回滚 | 可复核测试/运行/外部验收记录及剩余阻断清单 | 已开始：schema、类型、根级检查和租赁规则验证通过；隔离迁移、HTTP/真机/真实渠道及发布演练待补 |

每批分别交付代码、数据库迁移（适用时）、契约、中文页面、对应流程图/线稿及结果记录。后五批在进入该批前补精确文件与逐任务执行清单；本文件先锁定完整顺序及第一批可执行范围，不把未核对路径写成确定接口。各批未通过不能标记整条业务线生产可交付。

## 2. 第一批文件及模块归属

Codex负责全部文件实现和集成；Software Architect审查跨端契约、Backend Architect审查目录/迁移，Frontend Developer审查配置页面，Test Automation Engineer核对测试，权限接口追加Security Architect审查。审查Agent只读，不与实现者并行改同一文件。

- 契约唯一源：新增 `miniprogram/types/rental-contract.ts`。
- 同步生成：新增 `scripts/sync-rental-contract.mjs`，输出 `backend/src/lib/rental-contract.ts`、`admin-console/src/shared/rental-contract.ts`、`mobile-admin/utils/rental-contract.mjs`；改根 `package.json`。
- 纯规则：新增 `backend/src/services/rental-order-rules.ts`；改 `backend/src/services/rental-value-fee-pricing.ts`、`customer-value-fee-service.ts`；新增无数据库配置 `backend/vitest.rental-unit.config.ts`。
- 目录：`backend/prisma/schema.prisma`、新MySQL迁移、`backend/src/services/value-fee-service.ts`、`backend/src/routes/admin-value-fees.ts`、`backend/src/routes/v1/value-fees.ts`；直接引用的fixture/seed一次同步。
- PC：`admin-console/src/api/value-fees.ts`、`admin-console/src/modules/value-fees/value-fee-page-logic.ts`、`pages/ValueFeeCenterPage.vue`。
- 小程序目录消费：`miniprogram/utils/value-fee-contract.ts`及对应测试；常规测试注册 `miniprogram/package.json`。
- 移动：新增 `backend/src/routes/ops-value-fees.ts`及 `mobile-admin/pages/value-fees/index.vue`、`mobile-admin/utils/value-fees-api.mjs`、`mobile-admin/utils/value-fees-page-logic.mjs`；改 `backend/src/app.ts`、`mobile-admin/pages.json`与工作台权限入口。
- 结果：本计划、设计、`docs/contract-sync.md`、`跨端共享业务定义.md`、受影响端API说明、`docs/modules/rental/CHANGELOG.md`。

### Task 1：租赁契约与四端同步

**Files:** 上述契约/同步文件；新增 `scripts/tests/sync-rental-contract.test.mjs`，修改根 `package.json` 的runtime测试及lint入口。

**Interfaces:** 产生 `RentalLifecycleStatus`、`RentalInventoryDecisionStatus`、`RentalPaymentStatus`、`RentalFeeGroup`、`RentalFeeSnapshot`。

- 生命周期：`pending/ready/in_use/suspended/settled_pending_payment/completed/cancelled`。
- 库存决策：`pending/confirmed/rejected/change_review`。
- 支付汇总：`unpaid/paid/refund_pending/refunded`；欠补款由生命周期及金额对账表达，不将 `completed` 复制进支付轴。
- 展示分组编码：`basic_service/protection_service/value_added_service/other_service/accessory_package`，配中文标签。
- 费用快照字段：`feeId/code/name/group/feeType/version/pricingUnit/quantityUnit/priceCents/quantity/maxQuantity/maxDays/billableQuantity/amountCents/participatesInCommission/commissionExclusionReason`。`group`及产品计量规则在租赁域校验；非租赁不强制套五组。

- [x] 先写同步测试：三份生成文件等于唯一源；任一副本漂移则check失败；中文标签和分组编码唯一。
- [x] 运行 `node --test scripts/tests/sync-rental-contract.test.mjs`，确认目标缺失导致失败，再实现同步脚本和契约。
- [x] 新增 `sync:rental-contract`、`check:rental-contract`，check接入根lint；执行同步、check及上述测试。
- [x] 保留其他业务通用枚举，本批不把未实现状态写入真实订单；第二批已切换租赁订单写入：`Order.status` 仅使用 `pending/ready/in_use/suspended/settled_pending_payment/completed/cancelled`，支付与库存确认继续分别写入独立字段；旧 `paid/confirmed/refunded` 租赁订单状态写入已移除，其他业务实体仍保留各自状态。

### Task 2：状态、时限、费用纯规则

**Files:** 上述纯规则文件；新增 `backend/tests/rental-order-rules.test.ts`、`backend/tests/rental-fee-rules.test.ts`；改已有 `rental-value-fee-pricing.test.ts`。纯配置仅include这些纯测试，不加载数据库setup；根test注册独立脚本 `test:rental-rules`。

**Interfaces:** 消费Task1，产生下列后端纯函数，所有金额为整数分、时间为服务端毫秒。

- `canLockRentalInventory(input: { inventoryDecisionStatus: RentalInventoryDecisionStatus; paymentStatus: RentalPaymentStatus; fullyPaid: boolean }): boolean`。
- `getRentalDeadline(kind: 'initial_payment'|'transfer_review'|'inventory_confirmation'|'handover_addition', startedAtMs: number): number`，分别30分钟/4小时/4小时/30分钟；截止时刻视为到期。
- `isRentalDeadlineExpired(deadlineMs: number, nowMs: number): boolean`，有效时间下 `nowMs >= deadlineMs` 才返回true，无效时间拒绝。
- `calculateRentalDailyFeeExtension(fee: RentalFeeSnapshot, previousRentalDays: number, nextRentalDays: number): { additionalBillableDays: number; amountCents: number }`。
- `isRentalFeeDiscountEligible(participatesInCommission: boolean, orderKind: 'ordinary'|'special'): boolean`。

- [x] 先写失败测试：库存确认单独/支付单独均false，两条件+足额true；部分支付false；时限边界前1毫秒与截止时刻；无效/负数/非整数金额与时间输入拒绝。
- [x] 测试20元×数量2、累计上限5天：3→6天为8000分，6→8天为0；无上限按新增天数；新天数小于旧天数明确报错。
- [x] 测试普通参与/不参与分润的优惠资格与特惠覆盖限制；未抵扣保证金不作为费用收入。完整流水抵扣归第三批，不以纯测试替代。
- [x] 运行 `npm.cmd --prefix backend run test:rental-rules` 确认失败，再实现函数；注册脚本为 `vitest run --config vitest.rental-unit.config.ts`，重复命令至通过。
- [x] 第二批已统一接入订单超时 worker 与在线支付回调的租赁时限、足额支付、库存确认和延迟回调处理；在线支付契约 15/15 通过，异常/超时规则套件通过。

### Task 3：目录字段、MySQL迁移及后端契约

**Files:** 上述schema、迁移、目录service及routes；改 `backend/tests/admin-value-fees.contract.test.ts`、`admin-value-fees.http.test.ts`、`customer-value-fee-service.test.ts`，新增 `backend/tests/rental-value-fee-migration.test.ts`。

**Interfaces:** 目录沿用现API并增加 `group/quantityUnit/maxQuantity/participatesInCommission/commissionExclusionReason`；优惠资格为只读派生值，不接受独立可写开关。保险业务标识规范为精确的 `feeType='insurance'`，新增 `isRentalInsuranceFee(feeType: string): boolean` 精确判定，不能按展示中文、分组或字符串包含判断保险；已有其他保险标识在显式数据转换中逐项归一，不保留运行时模糊别名。

- [x] 写失败测试：五组枚举、合法数量上限、件/套单位；租赁必需字段校验；非租赁不强制分类；不分润须说明剔除原因；非法独立优惠开关拒绝。
- [x] 写适用/选择测试：条件未满足不收必选费；适用必选自动纳入；保险单选，多个互斥必选为冲突；数量为正整数且不得超过项目上限，每单费数量只能1。
- [x] 通过仓库后端编排运行目标测试，确认失败，再改schema/service/API及直接fixture，不用默认“全部参与分润/统一上限”填补未定经营值。
- [x] 迁移测试覆盖空库建表和既有目录升级；新增 `20261104000100_rental_legacy_fee_group_conversion` 按明确旧 `feeType` 映射费用板块，保留价格和分润属性，未知项仍待配置。`backend/tests/rental-value-fee-migration.test.ts` 在真实隔离 MySQL 验证字段/索引、历史目录空值、待配置清单、旧目录带数据转换及重复部署；历史 `valueFees` 快照读取及真实订单详情接口已增加显式旧形状展开证据（订单契约 22/22 通过）。新增属性在存储层允许遗留空值，不能用默认分润值回退。
- [x] 临时库验证成功后检查本次库清理结果。开发库应用列单独操作，预先审查待迁移、备份及当前后端兼容；本轮不应用开发库。
- [x] 真实建单/详情快照统一切换归第二批；小程序与 PC 订单详情均读取冻结费用快照，兼容旧快照展开并通过订单契约 22/22 回归；首批不单独发布生产。

### Task 4：PC配置和小程序目录消费

**Files:** PC目录文件、小程序目录适配文件；改 `admin-console/tests/value-fee-center.spec.ts`、`value-fee-runtime.spec.ts`、`value-fee-source-hygiene.spec.ts`、`miniprogram/tests/unit/value-fees-contract.test.ts`及 `miniprogram/package.json`。

**Interfaces:** 消费Task3目录；表单提交具体项目及分组、计价、数量限制和分润属性，不提交客户端金额为事实源。

- [x] 写失败测试：PC分组与名称分离，项目必选/可选独立；件/套及上限显示；不分润自动显示不可优惠；特惠不可优惠不反向改分润属性。
- [x] 改列表和抽屉，收费预览使用真实项目规则；小程序适配完整保留新字段，不以默认1或160元填补缺失收费。
- [x] 将 `value-fees-contract.test.ts` 注册进现有 `test:ui`，确认根测试能覆盖，不仅手动执行。
- [x] 运行下述PC与小程序定向命令，完成后补已有 `admin-console/tests/e2e/value-fees.spec.ts`，由隔离编排验证真实目录新增/修改/停用。
- [x] 普通订单确认页/详情页的五组金额清单已接入冻结报价结果；后端输出 `feeItems/feeGroups`，小程序展示五组费用，PC 详情同步输出，订单契约 22/22 与小程序 UI 161/161 通过。

### Task 5：移动配置入口及权限

**Files:** 上述新增ops route/移动页面与工具、app注册和工作台；新增 `backend/tests/ops-value-fees.contract.test.ts`、`ops-value-fees.http.test.ts`、`mobile-admin/tests/unit/value-fees-page-logic.test.mjs`，更新移动常规测试注册。

**Interfaces:** 建议 `/api/ops/v1/value-fees` 的列表/详情/创建/版本更新/停用能力；同一后端目录service和 `value-fees.view/create/update/disable` 权限，不复制计价规则。端点是本计划的新接口设计，并非当前已存在。

- [x] 先写权限失败测试：`backend/tests/ops-value-fees.http.test.ts` 已覆盖未登录、无动作权限、移动门店范围过滤，以及 PC/移动同权限目录结果一致；移动管理员和门店运营角色补齐费用中心动作权限，未放宽 `ensurePcAdminUser`。
- [x] 提取目录读写与审计到同一个service，PC/ops薄路由只负责身份/动作范围校验；事务中检查版本，移动与PC并发改价只能一方成功。共享实现为 `backend/src/services/value-fee-admin-service.ts`，根级 typecheck/lint 已通过。
- [x] 实现移动卡片/表单、范围选择、版本冲突提示、工作台权限入口，中文文案，与PC相同业务能力，无PC二次审核；移动费用页已支持平台/门店/资源范围录入和回显。
- [x] 运行新增后端定向测试（临时库）、移动常规测试；扩充 `mobile-admin/scripts/real-api-smoke.mjs` 真实目录权限用例，不仅ready/identity探针。只在隔离HTTP编排下写入。

### Task 6：首批整合验收及结果记录

- [x] 根级执行 `npm.cmd run lint`、`npm.cmd run typecheck`，再执行本批目标测试；修复本批引入的问题，不掩盖存量失败。
- [x] 批次收口执行 `npm.cmd test`（已包含隔离HTTP）及 `npm.cmd --prefix admin-console run build`，不无理由重复隔离全套。两条命令均已实际执行；PC 生产构建通过。全量测试运行到后端终态，runtime 80/80 通过，后端 991 项中 860 通过、131 项为既有非租赁存量失败，未伪报全量通过。
- [x] 已核对临时库身份与精确清理证据、四端契约同步、PC及移动目录操作和非租赁回归结果；未覆盖真机/HBuilderX、真实支付渠道、生产迁移及发布回滚边界已记录在 `docs/modules/rental/PRODUCTION_READINESS.md`。
- [x] 更新API/共享业务定义/contract-sync及模块CHANGELOG，只写实际结果；保留流程图/线稿并更新已实现状态。
- [x] 已对照第一批文件范围审查 diff，并完成 Code Reviewer、Reality Checker 专业审查及 Codex 独立验收；采纳状态轴统一、支付轴/库存轴分离和迁移恢复证据建议，未采纳“以删除 migration 作为回滚”的做法。独立临时库已完成 12 份迁移、`mysqldump --no-tablespaces` 备份、恢复到第二临时库并核对 190 张表一致，两个临时库均已精确删除；未触碰 `daodao_dev`。

## 3. 验证命令与使用边界

以下现有命令已核对支持参数；新命令须对应任务创建后才能执行。

```powershell
# 后端：编排创建/迁移/播种/清理本次临时库，不绕过wrapper
npm.cmd --prefix backend test -- tests/customer-value-fee-service.test.ts tests/rental-value-fee-pricing.test.ts tests/admin-value-fees.contract.test.ts tests/admin-value-fees.http.test.ts
# PC纯页面逻辑
npm.cmd --prefix admin-console test -- tests/value-fee-center.spec.ts tests/value-fee-runtime.spec.ts tests/value-fee-source-hygiene.spec.ts
# 小程序纯契约与租金规则
node --no-warnings --experimental-strip-types --test miniprogram/tests/unit/value-fees-contract.test.ts miniprogram/tests/unit/rental-quote.test.ts
# 静态验证及批次收口
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd --prefix admin-console run build
```

`test:isolated-http`不转发文件筛选参数，不能在后面追加测试文件假装定向运行；如独立需要验证某端，用编排支持的 `ISOLATED_HTTP_SUITES` 选择整端并及时恢复本shell变量。默认后端Vitest加载数据库setup，纯规则须用Task2独立配置，不能直接绕过wrapper运行默认配置。

## 4. 第二至六批实施前的固定检查

- 第二批重点模块：`backend/src/routes/v1/orders.ts`、`v1/payments.ts`、`admin-orders.ts`、`services/order-timeout-worker.ts`、支付/库存/优惠服务；PC orders、小程序order、移动新增订单管理。先列全部调用及迁移，再一次切换租赁状态/快照，去除保险固定回算、旧快照旁路、异地双计和默认服务费。
- 第三批重点模块：取还车验收、fulfillment、guarantees、aftersale、renewal及任务三端；补拒签全退、30分钟追加、续租累计封顶、异常24小时处置、两保证金分账及维修/整备双验收集成证据。
- 第四批先定位特惠及企业服务真实写入链，再实现主/子单、授信和合同车辆明细；不把需求状态converted当真实成交。
- 第五批核对租赁最终净实收的费用行与托管关系快照，再实现逐单钱包结算；成本独立收款、只暂停收益付款，不自动抵扣。静态停放不得进入租赁池。
- 第六批先转换并验证仍为PostgreSQL的生产发布流程，再演练MySQL迁移/恢复；真实微信/支付宝、电子签正式模板、私有媒体、HBuilderX产物及真机由独立证据验收，不用本地mock替代。生产部署单独授权。
- 每个业务环节在实现前对照已批准设计补齐对应各端线稿/流程图；现设计4.1已具费用图，其他章节仅有摘要的部分仍需补齐，不能声称全业务图已完成。

## 5. 本轮证据及评审结论

- 已确认：设计获用户批准；当前HEAD `481eea3`，分支及工作区与前述一致；业务代码无未提交改动，已有文档改动保留。
- 已执行：根级 `npm.cmd run lint`退出0（844文件，阻断0，存量警告1）；`npm.cmd run typecheck`退出0。移动检查是scaffold validator，不等同完整编译或真机验证。
- 未执行：业务测试、迁移、开发库写入、真实支付/退款、电子签、浏览器/真机及生产发布；本轮不把计划标为实现完成。
- 专业审查：Software Architect确认共享字典同步可复用、禁止全局状态替换；Test Automation Engineer确认临时库编排、筛选参数及小程序费用测试漏注册。采纳两者结论；首次失败trace增强留到浏览器证据任务再评估，不为当前计划修改无关配置。
- 自审：六批覆盖设计主链；第一批所有接口均有归属任务、输入边界及验证；经营配置实际值留后台录入，不擅自填默认收费政策。
- 计划专业复核后已补齐：保险精确业务标识、遗留目录字段空值及停用待配置策略、纯规则到期判定接口；无需重新确认已批准经营规则。
- 按 `writing-plans` 技能，实施计划须先经用户评审，再执行任务；这一步不重复确认经营规则。评审前仅完成只读核对、静态基线和结果文档，未修改产品代码。
