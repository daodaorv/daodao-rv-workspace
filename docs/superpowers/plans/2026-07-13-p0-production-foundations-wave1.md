# P0 Production Foundations Wave 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:test-driven-development` task-by-task. The repository Git object database is damaged, so do not create commits or worktrees; replace every commit checkpoint with the external snapshot checks documented below.

**Goal:** 让租赁订单不可物理删除、系统密钥写后不可读，并让用户端、PC 管理端和移动管理端在同一套服务端授权与跨店规则下运行。

**Architecture:** 先建立隔离测试库和破坏性操作守卫，再用合同测试关闭订单删除入口并增加隐藏/归档状态。系统配置拆分存储配置与安全响应，按字段合并 KEEP/REPLACE/CLEAR；授权层通过数据库水合 ActorContext，并把动作、端类型、数据范围、目标归属和旧状态条件放进同一裁决链。

**Tech Stack:** Fastify 5、Prisma 6、PostgreSQL 16、Zod 3、Vue 3、Element Plus、uni-app、Vitest 3、Node test runner

---

## 执行约束

- 每个生产改动必须先看到对应测试因“能力缺失”而失败，再写最小实现。
- 后端合同测试只允许连接数据库名以 `_test` 结尾的隔离库，并设置 `NODE_ENV=test`、`ALLOW_TEST_DATA_MUTATION=true`。
- 禁止使用当前 `daodao_dev` 运行 seed、reset、测试数据 clear 或合同测试清理。
- 当前工作区无可靠 Git 提交能力。每个任务完成后运行：

```bash
git --git-dir=/private/tmp/daodaorv-byte-snapshot.e36egC \
  --work-tree=/Volumes/luck/codex-xm/daodaorv diff --check
```

- 不运行会把四端界面切回英文或旧删除语义的生成脚本。

## 文件边界

### 测试隔离与守卫

- Create: `backend/src/lib/test-data-mutation-guard.js`
- Modify: `backend/tsconfig.json`
- Create: `scripts/test-data-mutation-guard.test.mjs`
- Create: `scripts/run-backend-tests.mjs`
- Modify: `backend/package.json`
- Modify: `backend/tests/setup.ts`
- Modify: `backend/prisma/seed.ts`
- Modify: `backend/prisma/manual-verification-seed.ts`
- Modify: `backend/src/services/test-data-service.ts`
- Modify: `scripts/reset-test-database.mjs`
- Modify: `scripts/hosting-owner-car-test-cleanup.mjs`
- Modify: `.env.example`
- Modify: `backend/.env.example`

### 交易不可变与四端入口

- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20260713010000_order_immutability/migration.sql`
- Create: `backend/prisma/migrations/20260713010500_validate_order_immutability_foreign_keys/migration.sql`
- Create: `backend/prisma/migrations/20260713011000_order_immutability_indexes/migration.sql`
- Create: `backend/prisma/migrations/20260713012000_order_archive_index/migration.sql`
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/admin-orders.ts`
- Modify: `backend/src/routes/admin-action-permissions.ts`
- Modify: `backend/src/services/system-role-service.ts`
- Modify: `backend/tests/orders.contract.test.ts`
- Create: `backend/tests/admin-orders.contract.test.ts`
- Create: `backend/tests/order-immutability.contract.test.ts`
- Modify: `backend/tests/admin-rbac-action-enforcement.contract.test.ts`
- Modify: `miniprogram/api/order.ts`
- Modify: `miniprogram/types/order.ts`
- Modify: `miniprogram/pages/order/list.vue`
- Modify: `miniprogram/tests/contract/p0-api-contract.test.mjs`
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/api/order.ts`
- Modify: `admin-console/src/modules/orders/order-utils.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderListPage.vue`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `admin-console/tests/order.api.spec.ts`
- Modify: `admin-console/tests/order-list-page-flow.spec.ts`
- Modify: `admin-console/tests/order-detail-page-flow.spec.ts`

### 敏感配置

- Modify: `backend/src/services/system-settings-service.ts`
- Modify: `backend/src/routes/admin-system.ts`
- Create: `backend/tests/system-settings-service.test.ts`
- Modify: `backend/tests/admin-system.contract.test.ts`
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/api/system.ts`
- Modify: `admin-console/src/modules/system/system-settings-page-logic.ts`
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`
- Modify: `admin-console/tests/system.api.spec.ts`
- Modify: `admin-console/tests/system-settings-page-flow.spec.ts`

### 统一授权与跨店

- Create: `backend/src/services/authorization-service.ts`
- Modify: `backend/src/plugins/auth.ts`
- Modify: `backend/src/types/fastify.d.ts`
- Modify: `backend/src/routes/admin-helpers.ts`
- Modify: `backend/src/routes/admin-action-permissions.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Modify: `backend/src/services/fulfillment-service.ts`
- Modify: `backend/src/services/order-fulfillment-service.ts`
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/v1/payments.ts`
- Modify: `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `backend/tests/auth.contract.test.ts`
- Create: `backend/tests/surface-authorization.contract.test.ts`
- Create: `backend/tests/authorization-service.test.ts`
- Modify: `backend/tests/admin-data-scope.contract.test.ts`
- Modify: `backend/tests/fulfillment.contract.test.ts`

### 结果文档

- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `docs/development-environment.md`
- Modify: `跨端共享业务定义.md`
- Modify: `miniprogram/docs/小程序端API.md`

## Task 1: 建立隔离测试库与破坏性操作三重守卫

**Files:**
- Create: `backend/src/lib/test-data-mutation-guard.js`
- Create: `scripts/test-data-mutation-guard.test.mjs`
- Create: `scripts/run-backend-tests.mjs`
- Modify: `backend/tsconfig.json`
- Modify: `backend/package.json`
- Modify: `backend/tests/setup.ts`
- Modify: `backend/prisma/seed.ts`
- Modify: `backend/prisma/manual-verification-seed.ts`
- Modify: `backend/src/services/test-data-service.ts`
- Modify: `scripts/reset-test-database.mjs`
- Modify: `scripts/hosting-owner-car-test-cleanup.mjs`

- [x] **Step 1: 写纯函数 RED**

在 `scripts/test-data-mutation-guard.test.mjs` 固定六个用例：production、空 NODE_ENV、非 `_test` 库、缺少开关、大小写错误开关均抛错；只有 `NODE_ENV=test + db=daodao_test + ALLOW_TEST_DATA_MUTATION=true` 返回解析结果。

```js
test('allows destructive test data mutation only with all three guards', () => {
  assert.deepEqual(assertTestDataMutationAllowed({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/daodao_test?schema=public',
    ALLOW_TEST_DATA_MUTATION: 'true'
  }), { nodeEnv: 'test', databaseName: 'daodao_test' })
})
```

- [x] **Step 2: 运行 RED**

Run: `node --test scripts/test-data-mutation-guard.test.mjs`

Expected: FAIL，原因是共享 guard 模块不存在。

- [x] **Step 3: 写最小共享 guard**

`backend/src/lib/test-data-mutation-guard.js` 导出：

```js
export function assertTestDataMutationAllowed(env = process.env) {
  const nodeEnv = String(env.NODE_ENV ?? '').trim().toLowerCase()
  if (!['development', 'test'].includes(nodeEnv)) {
    throw new Error('test data mutation requires NODE_ENV=development or test')
  }
  if (env.ALLOW_TEST_DATA_MUTATION !== 'true') {
    throw new Error('test data mutation requires ALLOW_TEST_DATA_MUTATION=true')
  }
  let databaseName = ''
  try {
    const url = new URL(String(env.DATABASE_URL ?? ''))
    databaseName = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '')
  } catch {
    throw new Error('test data mutation requires a valid DATABASE_URL')
  }
  if (!/_test$/.test(databaseName)) {
    throw new Error('test data mutation requires a *_test database')
  }
  return { nodeEnv, databaseName }
}
```

在 `backend/tsconfig.json` 开启 `allowJs` 并包含 `src/**/*.js`，使同一源文件既可被 backend 编译复制，也可被根 MJS 脚本导入。

- [x] **Step 4: 运行 GREEN**

Run: `node --test scripts/test-data-mutation-guard.test.mjs`

Expected: 6 tests PASS。

- [x] **Step 5: 写入口守卫 RED**

在纯单测中对子进程运行 `seed.ts`、manual seed、reset 和 cleanup，缺任一条件时断言非零退出且输出中包含 guard 原因；fake Prisma 方法断言没有被调用。

- [x] **Step 6: 把 guard 放到首次写入之前**

`seed.ts`、manual seed 直接运行分支、`seedManualVerificationTestData`、`clearManualVerificationData`、reset 脚本和 cleanup 函数在创建 PrismaClient、启动 Docker reset 或查询记录前调用 guard。`backend/tests/setup.ts` 同样调用，防止绕过 npm wrapper 直接运行 Vitest。

- [x] **Step 7: 用测试 wrapper 传播隔离环境**

`scripts/run-backend-tests.mjs` 只接受 `TEST_DATABASE_URL` 或从本地开发 URL派生 `_test` URL；创建/迁移隔离库后，以统一 env 依次运行 Prisma migrate、seed 和 Vitest。`backend/package.json` 删除破坏性的 `pretest`/`pretest:contract`，把 `test` 与 `test:contract` 指向 wrapper。

- [x] **Step 8: 验证入口**

Run:

```bash
node --test scripts/test-data-mutation-guard.test.mjs
npm --prefix backend run typecheck
```

Expected: PASS；非测试库手动运行 `npm --prefix backend run prisma:seed` 必须在写库前失败。

> 2026-07-14 回归审计与修复：从仓库根目录裸跑 backend Vitest 时不会加载 `backend/vitest.config.ts`，曾可绕过 `tests/setup.ts` 并读取 `backend/.env`。现已在共享 Prisma 构造边界增加测试环境三重守卫，并用真实子进程 RED/GREEN 证明任意 Vitest 工作目录下，连接非 `*_test` 数据库都会在测试 hook 与 `new PrismaClient()` 前失败。

## Task 2: 将两个订单 DELETE 固定废弃为 410

**Files:**
- Modify: `backend/tests/orders.contract.test.ts`
- Create: `backend/tests/admin-orders.contract.test.ts`
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/admin-orders.ts`

- [x] **Step 1: 翻转用户端删除测试为 RED**

将旧测试改名为 `cancels an order but rejects physical deletion without changing transaction records`。删除前记录 `Order`、`Payment`、`PaymentRefund`、`OrderStatusLog`、`FulfillmentTask` 计数；DELETE 断言：

```ts
expect(response.statusCode).toBe(410)
expect(response.json()).toEqual({
  code: 410,
  message: 'order deletion is disabled; use visibility or archive actions',
  data: { reasonCode: 'ORDER_DELETE_DISABLED' }
})
```

并以 customer、mobile_admin、未知订单 ID 三种主体/目标重复断言相同响应和零数据变化。

- [x] **Step 2: 写管理端 DELETE RED**

新增 `rejects admin physical deletion before looking up the order`，对存在与不存在 ID 均固定 410，且 spy/fake client 断言没有 `findFirst`、transaction、audit 写入。

- [x] **Step 3: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/orders.contract.test.ts tests/admin-orders.contract.test.ts -t "physical deletion"`

Expected: FAIL，当前返回 200/404 并执行物理删除。

- [x] **Step 4: 最小 GREEN**

两个 handler 只保留认证/管理动作 hook，进入 handler 后立即：

```ts
return reply.status(410).send({
  code: 410,
  message: 'order deletion is disabled; use visibility or archive actions',
  data: { reasonCode: 'ORDER_DELETE_DISABLED' }
})
```

不得读取 params、订单、状态或数据库。

- [x] **Step 5: 运行 GREEN 与回归**

Run: `npm --prefix backend exec -- vitest run tests/orders.contract.test.ts tests/admin-orders.contract.test.ts`

Expected: PASS。

## Task 3: 增加订单隐藏/归档字段与 Restrict 外键

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20260713010000_order_immutability/migration.sql`
- Create: `backend/prisma/migrations/20260713010500_validate_order_immutability_foreign_keys/migration.sql`
- Create: `backend/prisma/migrations/20260713011000_order_immutability_indexes/migration.sql`
- Create: `backend/prisma/migrations/20260713012000_order_archive_index/migration.sql`
- Create: `backend/tests/order-immutability.contract.test.ts`
- Modify: `docs/development-environment.md`

- [x] **Step 1: 写 schema/数据库 RED**

测试断言 Prisma Order 类型可读写 `customerHiddenAt/archivedAt/archivedById/archiveReason`，且存在支付/退款/日志/任务时直接删除 Order 被数据库拒绝。

- [x] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/order-immutability.contract.test.ts`

Expected: FAIL，字段不存在且外键仍为 Cascade。

- [x] **Step 3: 修改 Prisma schema**

在 `Order` 增加四字段与两个索引：

```prisma
customerHiddenAt DateTime?
archivedAt       DateTime?
archivedById     String?
archiveReason    String?

@@index([accountId, customerHiddenAt, createdAt])
@@index([archivedAt, createdAt])
```

交易事实关系的 `onDelete: Cascade` 改为 `Restrict`；只改 Order/Account 到租赁交易事实的关系，不扩大到内容、收藏等可删除对象。

- [x] **Step 4: 生成并审查迁移**

使用 Prisma diff 生成 SQL，确认只包含四字段、两个索引和目标外键的 DROP/ADD；禁止出现 DROP TABLE、TRUNCATE 或无关列变更。四字段与 FK 快速切换迁移使用显式 `BEGIN/COMMIT`、`SET LOCAL lock_timeout = '5s'`，每对 DROP/ADD 合并在同一个 `ALTER TABLE`，12 个新 FK 均以 `NOT VALID` 建立，立即约束新写入但不在短事务内扫描存量数据。独立的 `20260713010500_validate_order_immutability_foreign_keys` migration 在另一个带有限 `lock_timeout` 的原子事务中执行 12 个 `VALIDATE CONSTRAINT`，失败时整体回滚并可重试，最终数据库合同必须确认 `convalidated=true`。两个热表索引分别拆成只有一条 `CREATE INDEX CONCURRENTLY` 的独立 migration，避免 Prisma 对多语句 migration 使用隐式事务而触发 PostgreSQL `25001`；`docs/development-environment.md` 必须记录这两个 migration 的失败恢复流程，只有索引有效、ready 且 `pg_get_indexdef` 精确匹配时才允许 `migrate resolve --applied`，否则在事务外并发删除后标记 rolled back 并重新 deploy。

- [x] **Step 5: 运行 GREEN**

Run:

```bash
npm --prefix backend run prisma:generate
npm --prefix backend exec -- vitest run tests/order-immutability.contract.test.ts
npm --prefix backend run typecheck
```

Expected: PASS。

## Task 4: 实现用户订单 hide/unhide 与列表可见性

**Files:**
- Modify: `backend/tests/orders.contract.test.ts`
- Modify: `backend/src/routes/v1/orders.ts`

- [x] **Step 1: 写四个 RED**

测试名：

- `hides only the current customer's terminal order`
- `rejects hiding an active order with 409`
- `keeps hide and unhide idempotent without touching transaction children`
- `filters visible hidden and all order lists for the current customer`

`visibility` 只允许 `visible|hidden|all`，默认 visible；他人订单统一 404，mobile_admin/pc_admin 通过用户端 hide 统一 403。

- [x] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/orders.contract.test.ts -t "hide|visibility"`

Expected: FAIL，路由和字段不存在。

- [x] **Step 3: 最小实现**

扩展 `listOrdersSchema` 与 `buildOrderWhere`，并新增严格 customer owner helper。hide/unhide 使用条件 update：

```ts
await prisma.order.updateMany({
  where: { id: order.id, accountId: actor.accountId },
  data: { customerHiddenAt: hidden ? new Date() : null }
})
```

hide 仅终态，unhide 仅本人且幂等；两者不写 OrderStatusLog，因为它们不是业务状态。

- [x] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/orders.contract.test.ts`

Expected: PASS。

## Task 5: 实现 PC 订单 archive/unarchive 与审计

**Files:**
- Modify: `backend/src/services/system-role-service.ts`
- Modify: `backend/src/routes/admin-action-permissions.ts`
- Modify: `backend/src/routes/admin-orders.ts`
- Create: `backend/tests/admin-orders.contract.test.ts`
- Modify: `backend/tests/admin-rbac-action-enforcement.contract.test.ts`

- [x] **Step 1: 写 RED**

固定：`orders.archive` 权限、reason 必填、仅终态、重复归档/恢复幂等、第三门店 404、归档与审计同事务、默认列表只显示 active，`archiveStatus=archived|all` 可恢复。

- [x] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/admin-orders.contract.test.ts tests/admin-rbac-action-enforcement.contract.test.ts -t "archive"`

Expected: FAIL，动作码、路由和字段不存在。

- [x] **Step 3: 最小实现**

新增 action rule：

```ts
{ methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/(?:archive|unarchive)$/, actionCode: 'orders.archive' }
```

归档事务内更新四字段并创建 `AdminAuditLog(action=orders.archive|orders.unarchive)`；审计只存订单号、状态、时间、reason，不存支付资料。

- [x] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/admin-orders.contract.test.ts tests/admin-rbac-action-enforcement.contract.test.ts`

Expected: PASS。

## Task 6: 同步小程序隐藏/恢复体验

**Files:**
- Modify: `miniprogram/api/order.ts`
- Modify: `miniprogram/types/order.ts`
- Modify: `miniprogram/pages/order/list.vue`
- Modify: `miniprogram/tests/contract/p0-api-contract.test.mjs`
- Modify: `miniprogram/tests/unit/source-hygiene.test.ts`

- [x] **Step 1: 写 RED**

API 合同断言不再导出/调用 `deleteOrder`，改为 `hideOrder`、`unhideOrder`；页面终态动作显示“隐藏记录”，隐藏筛选显示“恢复记录”，确认文案明确不会删除交易或凭证。

- [x] **Step 2: 运行 RED**

Run: `npm --prefix miniprogram run test:ui`

Expected: FAIL，源码仍调用 DELETE 并显示不可恢复删除。

- [x] **Step 3: 最小实现与 GREEN**

`getUserOrders` 增加 visibility，API 使用 POST；页面保留稳定按钮尺寸和现有列表结构，不新增营销说明卡。

Run: `npm --prefix miniprogram run test:ui`

Expected: PASS。

## Task 7: 同步 PC 归档/恢复体验

**Files:**
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/api/order.ts`
- Modify: `admin-console/src/modules/orders/order-utils.ts`
- Modify: `admin-console/src/modules/orders/pages/OrderListPage.vue`
- Modify: `admin-console/src/modules/orders/pages/OrderDetailPage.vue`
- Modify: `admin-console/tests/order.api.spec.ts`
- Modify: `admin-console/tests/order-list-page-flow.spec.ts`
- Modify: `admin-console/tests/order-detail-page-flow.spec.ts`

- [ ] **Step 1: 写 RED**

断言 API 序列化 `archiveStatus`、`archiveOrder({id,reason})`、`unarchiveOrder(id)`；页面没有“删除订单”，归档要求非空原因，已归档记录显示归档人/原因并可恢复。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix admin-console test -- order.api.spec.ts order-list-page-flow.spec.ts order-detail-page-flow.spec.ts`

Expected: FAIL，现有 API 与页面仍使用 DELETE。

- [ ] **Step 3: 最小实现与 GREEN**

复用 Element Plus dialog/input，不新增依赖；动作按钮使用已有图标体系和 tooltip。

Run:

```bash
npm --prefix admin-console test -- order.api.spec.ts order-list-page-flow.spec.ts order-detail-page-flow.spec.ts
npm --prefix admin-console run typecheck
```

Expected: PASS。

## Task 8: 让系统配置响应写后不可读

**Files:**
- Create: `backend/tests/system-settings-service.test.ts`
- Modify: `backend/tests/admin-system.contract.test.ts`
- Modify: `backend/src/services/system-settings-service.ts`

- [ ] **Step 1: 写安全响应 RED**

fixture 覆盖 10 个字段：`webServiceKey`、`securityJsCode`、`bankAccountNo`、`apiV3Key`、`merchantPrivateKey`、`appSecret`、`apiAccessKey`、`apiAccessSecret`、`eventCallbackSecret`、`customerServiceWebhookUrl`。list/detail/PUT 的 JSON 均不得包含原值；字段值必须为空串，`configuredSensitiveFields` 精确列出数据库非空字段。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/system-settings-service.test.ts tests/admin-system.contract.test.ts -t "write-only|configured sensitive"`

Expected: FAIL，当前响应回读原值且 notification 清单为空。

- [ ] **Step 3: 最小安全 payload**

`SystemSettingPayload` 增加 `configuredSensitiveFields`；`createSystemSettingPayload` 从归一化存储值计算 configured，再把每个 sensitive field 设为空串。`redactSystemSettingConfig` 不再作为 API payload 的替代物。

- [ ] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/system-settings-service.test.ts tests/admin-system.contract.test.ts -t "write-only|configured sensitive"`

Expected: PASS。

## Task 9: 实现敏感配置 KEEP/REPLACE/CLEAR 与严格候选解析

**Files:**
- Modify: `backend/tests/system-settings-service.test.ts`
- Modify: `backend/tests/admin-system.contract.test.ts`
- Modify: `backend/src/services/system-settings-service.ts`
- Modify: `backend/src/routes/admin-system.ts`

- [ ] **Step 1: 写协议 RED**

逐个固定：缺失/空串/`[REDACTED]` 为 KEEP，非空为 REPLACE，`clearSensitiveFields[]` 为 CLEAR，REPLACE+CLEAR 冲突 400，未知/非敏感 clear 400，非法 public config 400 且 DB/audit 均不变。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/system-settings-service.test.ts tests/admin-system.contract.test.ts -t "KEEP|REPLACE|CLEAR|strict candidate"`

Expected: FAIL，当前整类覆盖且解析失败回默认。

- [ ] **Step 3: 写纯合并函数**

```ts
export function mergeSystemSettingUpdate<C extends SystemSettingsCategory>(
  category: C,
  current: SystemSettingsConfigMap[C],
  config: unknown,
  clearSensitiveFields: unknown
): { config: SystemSettingsConfigMap[C]; sensitiveActions: Record<string, 'kept' | 'replaced' | 'cleared'> }
```

先验证 clear 列表，再按字段合并，最后对完整候选 `definition.schema.strict().parse(...)`。失败直接抛 400，不 upsert。

- [ ] **Step 4: 路由原子保存与安全审计**

PUT schema 增加 `clearSensitiveFields: z.array(z.string()).default([])`。upsert 先读取 current，再合并再写；审计 before/after 使用安全 payload，metadata 只存 `sensitiveActions`，原始 DB 审计 JSON 不含真实值。

- [ ] **Step 5: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/system-settings-service.test.ts tests/admin-system.contract.test.ts`

Expected: PASS。

## Task 10: 同步 PC 系统设置写后不可读表单

**Files:**
- Modify: `admin-console/src/api/types.ts`
- Modify: `admin-console/src/api/system.ts`
- Modify: `admin-console/src/modules/system/system-settings-page-logic.ts`
- Modify: `admin-console/src/modules/system/pages/SystemSettingsPage.vue`
- Modify: `admin-console/tests/system.api.spec.ts`
- Modify: `admin-console/tests/system-settings-page-flow.spec.ts`

- [ ] **Step 1: 写 RED**

固定：payload 归一化保留 configured 状态但不回填 secret draft；空 draft 保存为 KEEP；非空 draft进入 config 触发 REPLACE；显式 clear 进入 `clearSensitiveFields`；clear 与非空 draft 冲突前端阻断；Webhook 同规则。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix admin-console test -- system.api.spec.ts system-settings-page-flow.spec.ts -t "sensitive|write-only"`

Expected: FAIL，当前完整值回填并完整 PUT。

- [ ] **Step 3: 最小实现**

storage/public record 与 form draft 分型。页面对每个 secret 显示“已配置/未配置”，输入框只表示替换值；清除用显式 checkbox/popconfirm，普通空输入绝不清除。`alipayPublicKey` 保持非敏感，Webhook 改为密码输入草稿。

- [ ] **Step 4: 运行 GREEN**

Run:

```bash
npm --prefix admin-console test -- system.api.spec.ts system-settings-page-flow.spec.ts
npm --prefix admin-console run typecheck
```

Expected: PASS。

## Task 11: 数据库水合 ActorContext 并即时拒绝失效账号

**Files:**
- Create: `backend/src/services/authorization-service.ts`
- Modify: `backend/src/types/fastify.d.ts`
- Modify: `backend/src/plugins/auth.ts`
- Modify: `backend/tests/auth.contract.test.ts`

- [ ] **Step 1: 写 RED**

测试名：

- `uses the active database account instead of forged JWT claims`
- `rejects an access token immediately after the account is disabled`
- `rejects a validly signed token when the account is missing`
- `rejects refresh rotation for a disabled account`

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/auth.contract.test.ts -t "database account|disabled account|account is missing"`

Expected: FAIL，当前只验 JWT 签名。

- [ ] **Step 3: 最小 ActorContext**

```ts
export interface ActorContext {
  accountId: string
  status: string
  surface: 'customer' | 'pc' | 'ops'
  userType: string
  roleCodes: string[]
  actionCodes: string[]
  storeId: string | null
  organizationId: string | null
}
```

authenticate 只信 token.sub，回查 active Account，以 DB 的 userType/roles 覆盖 token claim，并设置 `request.actor`；重复 preHandler 调用时幂等复用。refresh 同样检查 active Account。

- [ ] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/auth.contract.test.ts`

Expected: PASS。

## Task 12: 统一 admin 动作与默认拒绝数据范围

**Files:**
- Modify: `backend/src/services/authorization-service.ts`
- Modify: `backend/src/routes/admin-helpers.ts`
- Modify: `backend/src/routes/admin-action-permissions.ts`
- Modify: `backend/tests/admin-data-scope.contract.test.ts`

- [ ] **Step 1: 写 RED**

固定未知角色/缺绑定门店为 denied，不再 platform；现有 pc_admin 为 all，store_operator 为 store；权限拒绝写审计。兼容 helper 的外部签名不变。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/admin-data-scope.contract.test.ts`

Expected: FAIL，未知角色当前默认 platform。

- [ ] **Step 3: 最小实现与 GREEN**

`authorizeAction` 从 ActorContext DB 权限判断；`scopeWhere` 返回 Prisma where；`authorizeTarget` 对越界目标抛 404。admin helper 仅作为 facade 调用新服务。

Run: `npm --prefix backend exec -- vitest run tests/admin-data-scope.contract.test.ts tests/admin-rbac-action-enforcement.contract.test.ts`

Expected: PASS。

## Task 13: 封口 `/api/ops` 并在事务内复验本人任务

**Files:**
- Modify: `backend/src/services/system-role-service.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Modify: `backend/src/services/fulfillment-service.ts`
- Create: `backend/tests/authorization-service.test.ts`
- Modify: `backend/tests/fulfillment.contract.test.ts`
- Create: `backend/tests/surface-authorization.contract.test.ts`

- [ ] **Step 1: 写 RED**

固定 PC 三类子角色访问 workbench/detail/evidence/status 均 403；mobile 列表只本人；已知他人 taskId 404；事务内 assignee 或旧状态变化时条件更新 count=0，分别 404/409，且不写 log/completion/order。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/authorization-service.test.ts tests/fulfillment.contract.test.ts tests/surface-authorization.contract.test.ts -t "ops|assignee|reassigned"`

Expected: FAIL，ops 接受 pc_admin 且写入只按 id。

- [ ] **Step 3: 最小实现**

`/api/ops` 仅允许 `actor.surface=ops && userType=mobile_admin`。集合 where 固定 `assigneeId=actor.accountId`；写事务使用 `updateMany({where:{id,assigneeId, status:oldStatus}})`，count=0 后查询最小状态以区分 404/409。

- [ ] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/authorization-service.test.ts tests/fulfillment.contract.test.ts tests/surface-authorization.contract.test.ts`

Expected: PASS。

## Task 14: 执行跨店双店可读、阶段写与任务归店

**Files:**
- Modify: `backend/src/services/authorization-service.ts`
- Modify: `backend/src/routes/admin-orders.ts`
- Modify: `backend/src/routes/fulfillment.ts`
- Modify: `backend/src/services/fulfillment-service.ts`
- Modify: `backend/src/services/order-fulfillment-service.ts`
- Modify: `backend/tests/admin-data-scope.contract.test.ts`
- Modify: `backend/tests/fulfillment.contract.test.ts`

- [ ] **Step 1: 写跨店矩阵 RED**

取车店 A、还车店 B、第三店 C：A/B 列表与详情可读，C 列表无记录且详情 404；pending/paid/confirmed/ready 只 A 写；in_use/completed 现场动作只 B 写；pickup 归 A，return/cleaning/repair/maintenance/inspection 归 B。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/admin-data-scope.contract.test.ts tests/fulfillment.contract.test.ts -t "cross-store|pickup store|return store"`

Expected: FAIL，订单目前全局可见，cleaning 归取车店且 return 继承取车执行人。

- [ ] **Step 3: 最小实现**

集合 scope 为 `{ OR: [{pickupStoreId: storeId}, {returnStoreId: storeId}] }`；目标写授权在事务内按旧状态解析责任店。任务责任店统一 resolver：pickup→pickupStore，return/cleaning/repair/maintenance/inspection→returnStore；跨店后续任务默认 `assigneeId=null`，不继承另一店执行人。

- [ ] **Step 4: 运行 GREEN**

Run: `npm --prefix backend exec -- vitest run tests/admin-data-scope.contract.test.ts tests/fulfillment.contract.test.ts`

Expected: PASS。

## Task 15: 移除 mobile_admin 对用户业务资源的全局旁路

**Files:**
- Modify: `backend/src/routes/v1/orders.ts`
- Modify: `backend/src/routes/v1/payments.ts`
- Modify: `backend/src/routes/v1/campsites.ts`
- Modify: `backend/src/routes/v1/tours.ts`
- Modify: `backend/tests/surface-authorization.contract.test.ts`

- [ ] **Step 1: 写 RED**

mobile_admin 访问已知他人订单、支付、营地预订和旅游订单统一 403，记录不变化；customer 仍只能 self；PC 正式管理动作只走 admin prefix。

- [ ] **Step 2: 运行 RED**

Run: `npm --prefix backend exec -- vitest run tests/surface-authorization.contract.test.ts`

Expected: FAIL，四类 v1 路由当前把 mobile_admin 当全局管理员。

- [ ] **Step 3: 最小实现与 GREEN**

删除 `mobile_admin` 全局判断；用户路由按 customer/self 授权，确有共享 PC 兼容入口时必须显式调用 action+target scope，不使用 userType shortcut。

Run: `npm --prefix backend exec -- vitest run tests/surface-authorization.contract.test.ts tests/orders.contract.test.ts tests/payments.contract.test.ts tests/campsite.contract.test.ts tests/tour.contract.test.ts`

Expected: PASS。

## Task 16: 同步长期契约并执行总闸门

**Files:**
- Modify: `docs/contract-sync.md`
- Modify: `docs/项目现状总览.md`
- Modify: `docs/development-environment.md`
- Modify: `跨端共享业务定义.md`
- Modify: `miniprogram/docs/小程序端API.md`

- [ ] **Step 1: 翻转错误结果口径**

删除“订单删除已闭环”和“系统权限已闭环”的旧结论，记录：DELETE 410、hide/archive、配置写后不可读、隔离测试库、ActorContext、ops 本人任务、跨店矩阵及剩余外部验收边界。

- [ ] **Step 2: targeted verification**

```bash
node --test scripts/test-data-mutation-guard.test.mjs
npm --prefix backend run typecheck
npm --prefix admin-console run typecheck
npm --prefix mobile-admin run typecheck
npm --prefix backend test -- orders.contract.test.ts admin-orders.contract.test.ts admin-system.contract.test.ts auth.contract.test.ts admin-data-scope.contract.test.ts fulfillment.contract.test.ts surface-authorization.contract.test.ts
npm --prefix admin-console test -- order.api.spec.ts order-list-page-flow.spec.ts order-detail-page-flow.spec.ts system.api.spec.ts system-settings-page-flow.spec.ts
npm --prefix miniprogram run test:ui
npm --prefix mobile-admin run test:unit
```

- [ ] **Step 3: 四端总闸门**

```bash
npm run lint
npm run typecheck
npm test
```

Expected: 所有命令 exit 0；readiness 依赖真实第三方凭证的 blocked 不冒充测试失败或成功。

- [ ] **Step 4: 外部快照与源码卫生**

```bash
git --git-dir=/private/tmp/daodaorv-byte-snapshot.e36egC --work-tree=/Volumes/luck/codex-xm/daodaorv diff --check
rg -n "deleteOrder|orders\.delete|order\.delete\(|order\.deleteMany\(" backend/src admin-console/src miniprogram --glob '!**/node_modules/**'
rg -n "customerServiceWebhookUrl|apiV3Key|merchantPrivateKey|apiAccessSecret" backend/tests admin-console/tests
```

Expected: `diff --check` 无输出；生产订单物删搜索无可达路径；测试 fixture 中出现的密钥只用于断言响应/审计不包含它们。

## 自审结果

- 规格三大底座均有独立任务与跨端验证。
- 交易 DELETE、隐藏/归档、外键 Restrict 和测试数据守卫没有混成一个不可回归的大提交。
- 配置响应、合并协议、PC 表单和原始审计分别有测试。
- ActorContext、surface、本人任务、条件写、跨店读取/阶段写和 mobile_admin 旁路分别有测试。
- 真实支付、身份挑战、跨店计价、车辆调拨、证据资产私有化和可靠通知明确留在下一波，不在本计划伪造完成。
