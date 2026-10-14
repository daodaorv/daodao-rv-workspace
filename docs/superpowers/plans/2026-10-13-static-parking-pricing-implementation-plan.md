# 静态停放独立整套餐价实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将静态停放价格收敛为场地×车型×1/3/12个月独立整价，并让申请与续费严格使用正确的成交时点价格。

**Architecture:** 后端作为唯一价格裁决者，`StaticParkingPlan.packageFee` 是唯一当前价格源；申请保存创建时整价，续费按申请的场地/车型和请求周期查询当前上架套餐并保存成交金额。PC 负责维护三组整价，小程序只展示后端套餐并发起续费，移动管理端不参与定价。

**Tech Stack:** Fastify、Prisma/PostgreSQL、Zod、Vue 3/TypeScript、UniApp/Vue、Vitest、现有 Docker/隔离临时数据库编排器。

**Spec:** `docs/superpowers/specs/2026-10-13-static-parking-pricing-design.md`

> **完成状态审计（2026-10-13，当前工作树）：**下方勾选只表示该步骤的全部条件有源码/测试及既有执行记录支撑，不表示本轮重新运行写入型测试。证据以 `docs/modules/static-parking/CHANGELOG.md` 的 `independent-package-price-implementation`、`renewal-lifecycle`、`isolated-http-verification-status` 记录，及当前 schema、migration、路由、页面和测试断言为准。早期完整 HTTP 失败是阶段记录，后续根 `npm test` 通过是较晚时点；保留库迁移、真实支付、HBuilderX、真机和生产均未据此完成。计划中列出的部分测试文件最终以别的文件名落地，见各步备注。

## Global Constraints

- `packageFee` 使用整数分且必须为正数；周期只允许 `1`、`3`、`12`。
- 删除 `baseMonthlyFee`、`vehicleMultiplierBps`、`periodDiscountBps`、`monthlyFee`，不保留兼容字段、双写或月均价回退。
- `daodao_dev` 和既有 `daodao_test` 均为保留库；写入型测试只使用新建的 `daodao_test_run_*` 临时库。
- 不改写已有申请、支付或续费金额；不执行生产发布、真实支付、真机或 HBuilderX 发布操作。
- 每次代码修改后刷新并复核 codebase-index；每个结果文档变更同步对应模块 CHANGELOG。

## Review Focus

- 当前上架套餐缺失时续费返回 409，且不创建续费、不扣款、不创建支付单；由后端续费契约测试覆盖。
- 管理端输入季度整价 `250000` 分时必须原样保存，不得反推为 `249999` 分；由套餐契约测试覆盖。
- 客户端伪造申请周期或金额不得改变后端使用的套餐周期和整价；由申请契约测试覆盖。
- 同一场地、车型、周期不能创建第二个套餐；由唯一约束和管理端契约测试覆盖。
- 钱包、微信、支付宝续费金额必须一致，幂等重放只能产生一笔续费；由续费支付路径契约测试覆盖。

---

### Task 1: 先锁定新价格契约与数据迁移

**Files:**
- Create: `backend/prisma/migrations/20261013100000_static_parking_independent_package_prices/migration.sql`
- Modify: `backend/prisma/schema.prisma`
- Test: `backend/tests/static-parking-packages.contract.test.ts`
- Test: `backend/tests/static-parking-renewal.contract.test.ts`（如现有续费测试未覆盖，创建）

**Interfaces:**
- Consumes: 当前 `StaticParkingPlan`、`StaticParkingApplication`、`StaticParkingRenewal` Prisma 模型。
- Produces: `StaticParkingPlan` 只含 `packageFee` 价格字段；`@@unique([parkingType, vehicleType, months])`；续费测试使用当前上架组合价格。

- [ ] **Step 1: 编写失败测试**：断言管理端接受并原样保存独立整价，拒绝旧价格字段；断言重复组合被拒绝；断言申请使用套餐周期/整价而非客户端伪造值；断言续费按当前上架套餐价、缺失套餐 409 且无资金副作用。当前 `backend/tests/static-parking-packages.contract.test.ts` 已有上述主要断言（含 250000 分、伪造周期/金额、409）；续费案例也在此文件和 `static-parking-renewal-lifecycle.contract.test.ts`，未另建计划所列 `static-parking-renewal.contract.test.ts`。仅部分追加案例有明确 RED 记录，整组“先失败”的证据不足；缺失套餐的资金副作用为余额与流水最终计数间接覆盖，尚缺紧邻断言。
- [ ] **Step 2: 运行后端静态停放定向测试，确认因旧字段/旧续费逻辑失败。**现有日志只明确记录维度不可变、钱包同键并发、确认金额等局部 RED；没有本步骤所述整组旧契约失败运行记录。
- [x] **Step 3: 修改 Prisma schema 和 migration**：删除四个旧字段，增加组合唯一约束；迁移只负责结构变更，不重置数据库。`schema.prisma` 与 `20261013100000_static_parking_independent_package_prices/migration.sql` 已含唯一约束、正价检查及四字段删除；迁移没有重置语句。
- [x] **Step 4: 修改后端管理套餐写入和续费查询逻辑**：`packageFee` 必填；周期限制为 1/3/12；续费按申请套餐场地/车型查询当前 active 套餐，钱包与渠道路径共用同一金额裁决。管理路由、用户路由和套餐/续费合同测试可对照；真实渠道扣款仍是另一个验收边界。
- [x] **Step 5: 在隔离临时库应用 migration 并运行定向测试，确认全部通过。**模块日志记录临时库迁移成功、后端静态停放定向测试 3 文件/8 项通过；本轮未重跑，也不代表保留库已迁移。

### Task 2: PC 管理端改为三周期独立整价

**Files:**
- Modify: `admin-console/src/modules/hosting/pages/StaticParkingPackages.vue`
- Modify: `admin-console/src/api/types/hosting.ts`（若类型仍声明旧字段）
- Modify: `admin-console/tests/e2e/static-parking-packages.spec.ts`

**Interfaces:**
- Consumes: Task 1 的管理套餐请求字段 `packageFee`、`months`、组合唯一错误。
- Produces: PC 表单分别维护 1/3/12 个月整价，不再计算折扣或月均价。

- [ ] **Step 1: 编写/调整失败的页面流程测试**：三周期可分别填写、编辑回填、提交金额不发生公式换算，重复组合显示中文错误。断言已在 `admin-console/tests/static-parking-packages-page-flow.spec.ts` 落地（计划所列 `tests/e2e/static-parking-packages.spec.ts` 仍承担浏览器流程）；仅部分保存提示有明确 RED→GREEN，缺整组页面测试先失败的记录。
- [ ] **Step 2: 运行 PC 定向测试确认旧折扣 UI/请求断言失败。**没有旧折扣 UI/请求导致定向测试失败的运行记录。
- [x] **Step 3: 删除月价、季度折扣、年度折扣和计算属性，改为三个周期的独立金额输入和保存请求。**`StaticParkingPackages.vue` 当前按 1/3/12 个月分别维护 `packageFee`，不再以折扣公式换算；页面流程断言覆盖季度 250000 分原样提交。
- [x] **Step 4: 运行 PC typecheck 与静态停放流程测试。**模块日志记录 PC 页面流程 4/4、静态停放浏览器专项通过及根 `npm run typecheck` 退出 0（包含 PC）；均为既有运行记录，非本轮重跑。

### Task 3: 小程序接入当前套餐价和续费选择

**Files:**
- Modify: `miniprogram/api/hosting.ts`
- Modify: `miniprogram/pages/hosting-sub/static-parking/index.vue`
- Modify: `miniprogram/docs/小程序端API.md`
- Modify: `miniprogram/tests/unit/campsite.test.ts` 或新增对应静态停放单测
- Modify: `miniprogram/tests/contract/p0-api-contract.test.mjs`

**Interfaces:**
- Consumes: Task 1 的套餐公开响应和续费接口。
- Produces: 小程序按后端返回的 `packageFee` 展示；续费只允许当前上架的 1/3/12 个月周期，缺少周期套餐时阻断并显示中文提示。

- [ ] **Step 1: 编写失败的请求/页面测试**：当前套餐价展示、缺失套餐阻断、续费请求周期和错误提示。相关断言已落在新增的 `miniprogram/tests/unit/static-parking-renewal.test.mjs`，但没有整组断言先失败的运行记录。
- [ ] **Step 2: 运行小程序定向测试确认旧页面缺少续费选择或错误契约。**未找到针对旧页面/旧契约的明确失败运行证据。
- [x] **Step 3: 增加续费 API 封装与页面操作，禁止客户端自行计算金额；提交后刷新申请记录。**`miniprogram/api/hosting.ts` 与静态停放页面使用后端套餐 `packageFee`、提交周期及 `confirmedAmount`，成功后重取申请；页面单测覆盖缺套餐阻断。
- [x] **Step 4: 更新小程序 API 文档并运行小程序单测、契约测试。**`miniprogram/docs/小程序端API.md` 已更新；模块日志记录 UI 144/144，后续根 `npm test` 退出 0（含小程序真实 API 契约）。这不等于 HBuilderX/真机或真实渠道验收。

### Task 4: 移动管理端与共享契约收口

**Files:**
- Modify: `mobile-admin/utils/api.js`、`mobile-admin/utils/api-logic.mjs`（仅当存在旧价格字段或续费调用）
- Modify: `跨端共享业务定义.md`
- Modify: `docs/contract-sync.md`
- Modify: `docs/modules/static-parking/CHANGELOG.md`
- Modify: `docs/文档索引.md`（若新增入口需要导航）

**Interfaces:**
- Consumes: Task 1–3 的最终字段和接口。
- Produces: 移动管理端不再声明定价职责；契约、当前状态和变更记录与源码一致。

- [ ] **Step 1: 精确检索四个旧字段及旧续费公式，补齐失败的契约一致性检查。**本轮在业务源码指定范围的精确检索未见四旧字段，测试和历史文档保留拒绝旧字段的字样；但没有“契约一致性检查先失败”的记录。
- [x] **Step 2: 删除移动端无调用旧字段映射；同步当前契约与模块变更记录。**`mobile-admin/utils/api.js`、`api-logic.mjs` 未见旧价格字段或续费定价调用，无需删除映射；`跨端共享业务定义.md`、`docs/contract-sync.md` 及本 CHANGELOG 已同步四端职责与现行价格契约。
- [ ] **Step 3: 运行精确检索、文档链接检查和相关端 typecheck/测试。**精确检索已做，既有根 typecheck/测试记录包含相关端；尚无完整文档链接检查的执行证据，故不勾。

### Task 5: 全量验证与索引复核

**Files:**
- Modify: 受 Task 1–4 影响的文件；不覆盖其他脏改动。

- [x] **Step 1: 创建本次 `daodao_test_run_*` 临时库，应用 migration、seed，并通过 `/ready/identity` 核对 HTTP 后端实际数据库身份。**后续根 `npm test` 成功记录与 `scripts/run-isolated-http-tests.mjs` 的固定编排共同支撑：新建临时库→迁移→seed→启动后端→`/ready/identity` 数据库名匹配→HTTP 测试；日志记载用毕无残留。本轮未重新创建数据库。
- [x] **Step 2: 运行后端、PC、小程序和移动管理端风险匹配测试；禁止写入 `daodao_dev` 或既有 `daodao_test`。**根 `npm test` 脚本覆盖四端并调用隔离 HTTP 编排，模块日志记录后续退出 0；测试编排使用临时库，未有保留库写入的证据。本轮未重跑。
- [x] **Step 3: 运行根 `npm run lint`、`npm run typecheck` 和完整 `npm test`；若真实 HTTP/OSS/HBuilderX/真机边界不可用，记录为未验证，不伪造通过。**模块日志分别记录最终 lint/typecheck 与后续完整 `npm test` 退出 0；本地 HTTP/OSS 已由后续隔离批次覆盖，真实微信/支付宝支付、HBuilderX、真机、生产仍未验证。
- [ ] **Step 4: 刷新 `codebase-index`，再次确认当前分支、索引就绪和无陈旧条目。**本次文档审计结束后复核当前索引；此前每次代码修改后的刷新记录及“无陈旧条目”证明不完整，不能追认原实施步骤完成。
- [ ] **Step 5: 运行 `git diff --check`，核对 CHANGELOG、契约、迁移和测试均已纳入结果文档。**本轮 `git diff --check` 退出 0，另对两份目标文件逐行检查尾随空白；但计划、模块 CHANGELOG、迁移和部分测试仍为未跟踪文件，普通 `git diff --check` 不覆盖它们，且没有原实施批次逐文件纳入检查记录。

## Self-review

- Spec coverage: 数据字段、唯一约束、申请冻结、续费时点、三种支付路径、四端职责、错误边界、测试和回滚均分别落入 Task 1–5。
- Step scan: 每项任务按失败测试、确认失败、最小实现、定向验证和全量验收拆分；未指定与现有代码无关的重构。
- Type consistency: Task 1 输出 `packageFee/months/parkingType/vehicleType` 契约，Task 2/3/4 分别消费同一字段；续费统一沿用现有 `POST /v1/hosting/static-parking/:id/renew` 路径和 `months` 载荷。
- Review focus: 五个重点失败模式均在 Task 1–3 中绑定了测试。
- Proportion: 计划只列文件、接口、验证和不可自行决定的规则，没有抄写实现代码。
- Known boundary: 真实第三方支付、HBuilderX、微信开发者工具、真机和生产迁移不属于本地自动化完成证明。
