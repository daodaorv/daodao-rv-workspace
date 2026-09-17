# P0 Production Foundations Wave 1 Design

> 状态：已批准实施。批准依据是用户要求继续完成审计报告中的全部修正任务；本规格采用报告推荐的方案 A 和跨店默认规则。
>
> Git 约束：项目原 `.git` 对象库损坏，当前不能可靠提交。实施期间以只读外部快照 `/private/tmp/daodaorv-byte-snapshot.e36egC`（HEAD `5289de0a26c461593c0dfda5b5e49089400a3756`）和恢复 bundle 作为差异与回滚基线。

## 1. 目标

第一批 P0 只解决三个共享底座问题：

1. 租赁交易记录不再能通过用户端或管理端物理删除，并提供用户隐藏、运营归档和恢复能力。
2. 系统配置中的敏感值写后不可读，更新采用明确的 KEEP / REPLACE / CLEAR 协议。
3. 后端统一执行主体、动作、数据范围、资源归属和状态授权；移动端只能操作分配给本人的任务，跨店订单按取还车阶段分配写权限。

这三个底座完成后，再进入身份挑战、真实支付、原子库存、证据资产和可靠通知等后续 P0 波次。

## 2. 已确认事实

### 2.1 交易删除

- 用户端 `DELETE /api/v1/orders/:id` 会删除支付、状态日志和订单。
- 管理端 `DELETE /api/admin/v1/orders/:id` 会删除转账凭证、支付、状态日志和订单。
- 用户端路由把 `mobile_admin` 视为全局管理员并跳过订单归属检查，且只有 `pc_admin` 才执行管理动作权限校验；移动管理员目前可凭订单 ID 删除任意用户订单。
- `Payment`、`PaymentRefund`、`OrderStatusLog`、`FulfillmentTask` 等关系对 `Order` 使用 `onDelete: Cascade`。
- `backend` 的 `pretest -> prisma:seed`、根脚本 `scripts/reset-test-database.mjs`、管理端测试数据清理接口和人工验收清理脚本均包含物理删除或 `migrate reset --force`，当前没有统一环境/库名/显式开关保护。
- 现有旧式直接改订单状态接口已经使用 HTTP 410，能够复用为废弃契约模式。

### 2.2 敏感配置

- 系统配置已经定义 `sensitiveFields`，但列表、详情和保存响应仍返回数据库原值。
- 更新会把请求中的完整 `config` 规范化后覆盖保存；空字符串会清除旧值。
- 任一字段解析失败时，现有服务会静默回退整类默认值，可能在一次无关配置更新中清空同类已有配置。
- 通知配置的 `customerServiceWebhookUrl` 可能携带访问令牌，但当前敏感字段清单为空。系统设置路由函数本身只检查 `userType=pc_admin`；`/api/admin` 统一动作钩子目前会再执行 `system.settings.manage`，ActorContext 重构必须保留这一 fail-closed 保护，不能依赖路由函数的端类型检查代替动作授权。
- 审计日志会调用脱敏 helper，但 API 响应不会。

### 2.3 授权与跨店

- JWT 鉴权只验证签名，不回查账号状态、会话撤销状态或当前角色。
- `permissionCatalog.dataScopeType` 当前主要是展示元数据，订单和履约路由没有统一执行。
- 未识别的 PC 角色会在现有 `resolveDataScope` 中默认获得 platform 范围，违反默认拒绝原则。
- 移动端任务列表按 `assigneeId=request.user.sub` 查询，但 `/api/ops` 同时允许所有 `userType=pc_admin`；门店、财务和内容角色都使用该类型，可以绕过 PC 数据范围。
- `Order` 已有 `pickupStoreId`、`returnStoreId` 和状态；`FulfillmentTask` 没有独立 `storeId`，需从任务类型和订单推导责任门店。

## 3. 方案选择

### 方案 A：在现有领域模型上建立共享边界（采用）

保留现有 Fastify、Prisma、角色目录和订单状态机，新增统一 ActorContext 与目标授权 helper；交易增加软隐藏/归档字段；系统设置服务增加合并协议。每个改动先由合同测试锁定，再逐路由迁移。

优点：风险最小，能分批交付，兼容现有四端。缺点：在全部路由迁移完成前需要维护兼容 wrapper 和覆盖矩阵。

### 方案 B：先重写订单、权限和配置服务

新建完整领域层后一次性切换全部路由。

优点：最终结构更统一。缺点：当前 Git、测试隔离和第三方能力不稳定，一次切换的回归面过大。

### 方案 C：只修两个 DELETE 和几个配置响应

优点：修改少。缺点：无法阻止级联删除、空串误清密钥、PC 子角色走 `/api/ops` 越权，也不能形成跨店规则，因此拒绝。

## 4. 交易不可变设计

### 4.1 数据模型

`Order` 增加：

- `customerHiddenAt DateTime?`
- `archivedAt DateTime?`
- `archivedById String?`，保存操作者快照 ID，不建立级联关系
- `archiveReason String?`

增加 `[accountId, customerHiddenAt, createdAt]` 和 `[archivedAt, createdAt]` 索引。

订单到支付、退款、状态日志、履约任务、续租、事故和保证金的关系由 `Cascade` 改为 `Restrict`。账号到订单的关系也改为 `Restrict`，防止删除账号时级联删除交易。测试清理必须先显式删除子记录，生产接口不得调用订单 `delete` / `deleteMany`。

### 4.2 API 契约

- 旧用户端和管理端 `DELETE /orders/:id` 保留路由，但固定返回 HTTP 410：

```json
{
  "code": 410,
  "message": "order deletion is disabled; use visibility or archive actions",
  "data": {
    "reasonCode": "ORDER_DELETE_DISABLED"
  }
}
```

- 用户 `POST /v1/orders/:id/hide`：
  - 仅订单本人；
  - 仅 `cancelled|completed|refunded`；
  - 幂等设置 `customerHiddenAt`；
  - 不修改订单、支付、退款、任务、日志或车辆锁。
- 用户 `POST /v1/orders/:id/unhide`：仅本人，幂等清空 `customerHiddenAt`。
- 用户列表默认只返回 `customerHiddenAt=null`；`visibility=hidden|all` 可用于恢复入口。
- 管理端 `POST /v1/orders/:id/archive`：
  - 要求 `orders.archive`；
  - 仅终态订单；
  - 请求必须包含 `reason`；
  - 按跨店阶段授权目标；
  - 写 `archivedAt/archivedById/archiveReason` 和不可变审计日志。
- 管理端 `POST /v1/orders/:id/unarchive`：相同权限与数据范围，清空归档字段并追加审计。
- 管理端列表支持 `archiveStatus=active|archived|all`，默认 `active`。

### 4.3 四端体验

- 小程序“删除订单”改为“隐藏记录”，说明不会删除交易或凭证；提供隐藏记录筛选和恢复动作。
- PC 删除按钮改为“归档”，归档必须填写原因；列表提供在营/已归档筛选和恢复。
- 移动端没有交易删除或归档能力。

### 4.4 测试数据破坏性操作守卫

所有会执行 `delete`、`deleteMany`、原生 `DELETE`、`migrate reset --force` 或覆盖式 seed 的测试数据入口必须复用同一个 fail-closed 守卫，并同时满足：

1. `NODE_ENV !== 'production'`；
2. 从 `DATABASE_URL` 解析出的数据库名匹配 `/_test$/`；
3. `ALLOW_TEST_DATA_MUTATION === 'true'`。

任一条件不满足时必须在首次数据库写入前失败，不允许把 UI 二次确认、记录命名包含 `[TEST]` 或调用者具备管理权限视为数据库安全边界。守卫至少覆盖：

- `backend/prisma/seed.ts` 及 `pretest` / `pretest:contract` 链路；
- `backend/prisma/manual-verification-seed.ts`；
- `scripts/reset-test-database.mjs`；
- `POST /api/admin/v1/system/test-data/seed` 与 `POST /api/admin/v1/system/test-data/clear`；
- `scripts/hosting-owner-car-test-cleanup.mjs` 以及真实 API smoke / E2E 调用的共享清理入口。

合同测试内部按唯一 fixture ID 显式清理子记录属于受测试进程控制的清理，但测试进程本身也必须在启动时经过同一三重守卫。生产运行时不得暴露任何绕过变量或默认开启该开关。

## 5. 敏感配置设计

### 5.1 响应

`SystemSettingPayload` 增加 `configuredSensitiveFields: string[]`。敏感字段清单集中在系统设置服务，并至少包含现有 9 项和 `notification.customerServiceWebhookUrl`。所有列表、详情和保存响应：

- 敏感字段值始终返回空字符串；
- `configuredSensitiveFields` 只说明哪些字段在数据库持久配置中有非空值，按 `sensitiveFields` 定义顺序返回；环境变量回退是否生效不计入该列表；
- 不返回原值、固定掩码长度、前后缀或哈希；
- 审计日志也使用同一安全 payload。

运行时 resolver 继续从数据库或环境变量读取真实值，不消费 API payload。存储/运行时配置类型、API 安全响应类型和 PC 表单草稿类型必须分开，禁止把脱敏后的空字符串反向当作运行时配置。

### 5.2 更新协议

请求结构：

```json
{
  "config": {},
  "clearSensitiveFields": [],
  "reason": "轮换支付凭证"
}
```

对定义在 `sensitiveFields` 中的字段：

- 字段缺失：KEEP。
- 空字符串：KEEP。
- 兼容旧客户端传入 `[REDACTED]`：KEEP。
- 非空新值：REPLACE。
- 字段列入 `clearSensitiveFields`：CLEAR。
- 同一字段同时 REPLACE 和 CLEAR：400。
- `clearSensitiveFields` 包含非敏感或不存在字段：400。

非敏感字段继续按 schema 更新。保存前先读取旧配置，执行字段级合并，再做完整 schema 校验和 upsert。

完整 schema 校验必须对“旧值与本次更新合并后的候选配置”使用严格 `parse` / `safeParse`，失败分支返回 400；禁止任何更新解析失败后回退整类默认配置、部分写入或吞掉错误。历史配置只读归一化和运行时 resolver 不得因此消费 API 脱敏 payload。一次请求内的 KEEP / REPLACE / CLEAR 与非敏感字段更新必须原子完成。

### 5.3 权限

- GET 与 PUT 都要求数据库中的活跃账号、PC 管理端主体和 `system.settings.manage`。
- 门店、财务、内容角色默认没有该权限。
- 所有敏感字段清单集中在服务定义，新增 schema 字段时测试强制判断是否需要加入清单。

## 6. 统一授权设计

### 6.1 ActorContext

新增共享授权服务，单次请求解析：

- `accountId`
- `userType`
- `status`
- `roleCodes`
- `actions`
- `scope.type`: `self|assigned_tasks|store|region|all|denied`
- `scope.storeId`
- `scope.organizationId`
- `surface`: `customer|pc|ops`

解析必须回查 `Account`；账号不存在、非 active、端类型不匹配或角色无法解析时默认拒绝。JWT 中的角色只用于定位，不作为最终授权事实。

### 6.2 共享函数

- `resolveActorContext(app, request, surface)`
- `authorizeAction(app, request, actor, actionCode)`
- `scopeWhere(actor, resource, operation)`
- `authorizeTarget(app, request, actor, target)`

现有 `ensurePcAdminUser`、`getAdminAuthorizationContext`、`ensureAdminStoreScope` 作为过渡 wrapper 调用新服务，不再自行推导 platform。

### 6.3 移动端规则

- `/api/ops` 只接受 active `mobile_admin`，不接受任何 `pc_admin` 子角色。
- 列表、工作台、详情、上传和状态更新都要求 `assigneeId=accountId`。
- 更新必须使用带 `assigneeId` 与旧状态条件的原子 `updateMany` 或事务内复验，防止授权后被重新指派的竞态。
- PC 继续使用 `/api/admin` 履约路由，并执行 `fulfillment.dispatch` 与门店范围。

### 6.4 跨店订单规则

读取：

- 平台范围可读全部。
- 门店范围在 `pickupStoreId=本店 OR returnStoreId=本店` 时可读。
- 第三门店返回 404，避免泄露订单存在性。

写入：

- `pending|paid|confirmed|ready|cancelled`：责任门店为取车店。
- `in_use|completed|refunded`：责任门店为还车店。
- `pickup` 任务：取车店。
- `return|cleaning|repair|maintenance|inspection` 任务：还车店。
- 财务最终态、全局对账和系统配置仍要求 platform。

目标授权必须在写事务中使用目标 ID、责任门店和允许旧状态再次校验；只在事务外查询一次不构成授权。

## 7. 错误与审计

- 未认证：401。
- 已认证但动作或端类型不允许：403。
- 数据范围或资源归属不允许：404。
- 状态不允许或并发条件已变化：409。
- 废弃删除：410 + `ORDER_DELETE_DISABLED`。
- 配置清除协议冲突：400。

所有 403、跨范围 404、归档/恢复、敏感配置替换/清除都写审计。敏感配置审计只记录字段动作 `kept|replaced|cleared`，不记录值。

## 8. 测试设计

### 8.1 交易不可变

- 两个 DELETE 先红后绿为 410。
- DELETE 后订单及支付、退款、状态日志、任务计数不变。
- `mobile_admin` 调用用户端 DELETE 同样固定 410，且不得查询目标订单或写入任何表。
- 用户只能隐藏自己的终态订单，非终态 409，重复隐藏幂等。
- 管理端归档要求动作、原因、责任门店与终态；归档和恢复均有审计。
- Prisma 外键迁移验证删除有交易子记录的订单被拒绝。
- seed、reset、管理端测试数据清理和共享 cleanup 在三重条件任一缺失时均于首次写入前失败；仅完整测试库环境允许执行。
- 小程序和 PC 不再调用 DELETE。

### 8.2 敏感配置

- 列表、详情、PUT 响应不含旧值。
- `notification.customerServiceWebhookUrl` 与现有 9 项敏感字段遵循相同写后不可读协议。
- KEEP / REPLACE / CLEAR 各自独立测试。
- 空串和 `[REDACTED]` 不覆盖旧值。
- 非敏感字段可与 KEEP 同时更新。
- 冲突或非法 clear 字段返回 400。
- 任一字段 schema 校验失败返回 400，旧配置整类保持不变且不会回退默认值。
- 无 `system.settings.manage` 返回 403。
- 审计 JSON 不含旧值和新值。

### 8.3 授权与跨店

- active / disabled / missing account。
- PC 平台、取车店、还车店、第三门店。
- 每个订单阶段的读写矩阵。
- mobile 只能看到和修改本人任务；已知他人 taskId 返回 404。
- 任意 PC 子角色访问 `/api/ops` 返回 403。
- 授权后重指派或状态变化时条件写失败为 409。

## 9. 迁移与发布

1. 先将测试/CI 数据库改为独立的 `*_test` 库并显式设置 `ALLOW_TEST_DATA_MUTATION=true`，生产和日常开发环境不设置该变量。
2. 部署只增字段、索引和外键限制的迁移。
3. 部署后端 410、隐藏/归档、敏感配置和授权服务。
4. 部署 PC 与小程序新动作。
5. 运行数据审计，确认没有孤立支付、退款、任务或日志。
6. 将数据库应用账号移除交易表 DELETE 权限作为生产运维加固；迁移账号保留受控权限。
7. 观察 403/404/409/410、归档量、敏感字段轮换和移动任务拒绝指标。

回滚只允许回滚 UI 和新动作入口；已经写入的隐藏/归档字段及不可变交易保护不回滚为物理删除。

## 10. 完成标准

- 生产代码中不存在可达的租赁订单物理删除路径。
- 订单及其支付、退款、日志和履约记录不能因用户或账号删除被级联移除。
- 任一生产、非测试库或未显式授权的进程都不能执行 seed、reset 或测试数据清理。
- 任一系统设置响应、日志或错误不含保存的敏感值。
- 移动端只能处理本人任务，PC 子角色不能走移动端旁路。
- 跨店读取和分阶段写规则有完整合同测试。
- 受影响后端、PC、小程序和移动端测试、类型检查与项目总闸门通过；外部 Git 快照 `diff --check` 通过。
