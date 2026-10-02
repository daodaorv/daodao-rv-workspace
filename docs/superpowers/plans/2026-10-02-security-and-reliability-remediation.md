# 安全与可靠性整改实施方案

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复体检发现的认证绕过、静态停放越权/金额错误、公开上传主动内容风险，并建立依赖、测试和发布门禁，防止同类问题回归。

**Architecture:** 先修复服务端事实与权限边界，再同步四端契约和回归测试；依赖升级与发布流程作为独立门禁，不把客户端隐藏按钮当作授权。数据库迁移采用向前兼容策略，发布失败时保留人工数据库恢复决策。

**Tech Stack:** Fastify 5、Prisma、PostgreSQL、Zod、JWT/refresh session、Vue/uni-app、GitHub Actions、Docker/宝塔。

**Spec:** `outputs/codebase-assessment-20260930/叨叨房车代码评估报告.md`、本次体检结果及 `docs/项目现状总览.md` 的整改基线。

## Global Constraints

- 所有客户资源查询必须同时约束资源 ID 和当前账号 ID；后台资源必须执行权限与数据范围校验。
- 验证码必须服务端保存哈希、绑定手机号、设置 TTL、限制尝试次数并一次性消费。
- 任何客户端字段都不能直接决定 `PAID`、退款批准或财务入账状态。
- 公开上传禁止 HTML、SVG、JS、XML 等主动内容；必须校验扩展名、MIME 和文件魔数。
- 依赖升级必须同时通过根 `npm run lint`、`npm run typecheck`、`npm test`、四端构建和安全回归。
- 不按 Account 关系数量直接拆表，不强制所有文件小于 500 行；拆分只由职责、查询证据和回归风险决定。
- 生产发布必须经 GitHub Actions；不得手工覆盖宝塔目录、生产数据库或私有媒体。

## Review Focus

- 任意手机号、错误验证码、重放验证码和缺失微信凭证必须被拒绝。
- 用户 A 不能读取、续费、退款或修改用户 B 的静态停放申请。
- 退款金额不能超过已支付未退款余额，并且并发请求只能成功一次。
- 公开上传的主动内容必须被拒绝或作为不可执行附件下载。
- H5 发布失败不能留下后端/PC 与 H5 不兼容的混合版本。

---

### Task 1: 验证码与微信登录认证边界

**Files:**
- Modify: `backend/src/routes/v1/auth.ts` and the shared verification service
- Inspect/remove after reference verification: `backend/src/modules/auth/` (unregistered legacy implementation)
- Test: `backend/tests/auth.contract.test.ts` 或现有认证契约测试
- Update: `docs/modules/system/CHANGELOG.md`

**Interfaces:**
- Produces: `issueVerificationCode(phone, purpose)`、`verifyVerificationCode(phone, purpose, code)`，验证成功后一次性消费。

- [ ] **Step 1: 写失败测试**：覆盖验证码错误、过期、超过尝试次数、重放、手机号不一致、注册已存在账号和缺失微信凭证。
- [ ] **Step 2: 运行认证专项测试确认当前实现失败**：`npm --prefix backend test -- auth.contract.test.ts`。
- [ ] **Step 3: 实现验证码存储和校验**：使用哈希值、用途、手机号、过期时间、尝试次数和消费时间；禁止日志输出明文验证码。
- [ ] **Step 4: 收紧注册/验证码登录/微信登录路由**：验证码登录、注册和密码重置必须消费有效凭证；保留生产平台登录503门禁；清理未注册旧实现的默认手机号逻辑。
- [ ] **Step 5: 运行专项测试并通过**。
- [ ] **Step 6: 更新系统 CHANGELOG，记录接口、验证、兼容边界和回滚方式。**

### Task 2: 静态停放续费与退款财务边界

**Files:**
- Modify: `backend/src/routes/v1/hosting.ts`
- Inspect/Modify: `backend/prisma/schema.prisma` and required migration
- Test: `backend/tests/static-parking.contract.test.ts`
- Test: new HTTP authorization/financial regression tests
- Modify: `mobile-admin/utils/api.js` to remove unused `/ops/v1/static-parking...` exports or align them with the current route contract
- Update: `docs/modules/mall/CHANGELOG.md` or the owning hosting module record

**Interfaces:**
- Produces: customer renewal request state separate from payment state; refund request state separate from approved refund ledger.

- [ ] **Step 1: 写失败测试**：跨账号续费/退款返回 404 或 403；未审核、未支付申请被拒；退款超过可退余额被拒；并发退款只有一个成功；重复业务编号幂等。
- [ ] **Step 2: 运行专项测试确认失败**：`npm --prefix backend test -- static-parking.contract.test.ts`。
- [ ] **Step 3: 为客户查询增加 `id + accountId` 约束，并校验申请状态、支付状态和可操作状态。**
- [ ] **Step 4: 续费先创建待支付事实，支付成功后在事务中生成支付流水和已支付状态；客户端不得直接写 `PAID`。**
- [ ] **Step 5: 退款使用行锁/事务计算已支付未退款余额，保留申请、审核、批准和入账状态，增加幂等键与审计。**
- [ ] **Step 6: 清理无调用方的旧移动端静态停放 API，或补齐准确的当前契约；不得保留会误导后续开发的 404 入口。**
- [ ] **Step 7: 运行后端专项、类型检查、四端契约测试并更新 CHANGELOG。**

### Task 3: 公开上传安全策略

**Files:**
- Modify: `backend/src/lib/public-upload-policy.ts`
- Modify: `backend/src/lib/upload-asset.ts`
- Modify: 公开上传路由调用方
- Test: upload/security contract tests
- Update: `docs/modules/system/CHANGELOG.md` or media module CHANGELOG

- [ ] **Step 1: 写失败测试**：HTML、SVG、JS、XML、伪造扩展名和错误魔数上传必须失败；允许的 JPG/PNG/WebP 必须成功。
- [ ] **Step 2: 实现统一白名单、MIME、魔数、大小和文件名策略；拒绝主动内容扩展名。**
- [ ] **Step 3: 对公开文件设置安全响应头；私有文件只允许鉴权下载。**
- [ ] **Step 4: 用实际 HTTP 响应验证 Content-Type、Content-Disposition、CSP 和公开路径行为。**

### Task 4: 运行时依赖升级与安全门禁

**Files:**
- Modify: `backend/package.json`, `backend/package-lock.json`
- Modify: `mobile-admin/package.json`, `mobile-admin/package-lock.json`
- Modify: `miniprogram/package.json`, `miniprogram/package-lock.json`
- Modify: `.github/workflows/quality-gate.yml`
- Update: dependency/security CHANGELOG

- [ ] **Step 1: 建立当前漏洞基线**：记录 `npm audit --omit=dev` 的直接依赖、受影响版本和可利用配置。
- [ ] **Step 2: 升级 Fastify、@fastify/static、find-my-way、nanoid、Prisma 及可安全升级的前端依赖。**
- [ ] **Step 3: 运行后端 API、静态文件、HTTP/2、构建和四端回归。**
- [ ] **Step 4: CI 增加依赖审计和镜像扫描；新增高危运行时漏洞阻断，历史不可升级项必须有豁免记录和截止日期。**

### Task 5: 发布一致性与数据库兼容门禁

**Files:**
- Modify: `.github/workflows/deploy-production.yml`
- Modify: `deploy/h5-release.sh`
- Modify: `deploy/server-release.sh`
- Test: `deploy/test-server-release.py` and new failure-injection tests
- Update: `docs/github-actions-baota-deployment.md`

- [ ] **Step 1: 写失败注入测试**：H5 发布失败时验证整体发布状态失败，并保留明确的后端/PC 回滚决策。
- [ ] **Step 2: 将四端版本 manifest、健康检查和兼容性检查纳入同一发布协调结果。**
- [ ] **Step 3: 对数据库迁移执行旧代码兼容性检查；禁止迁移后自动盲目降级数据库。**
- [ ] **Step 4: 增加停机窗口、备份大小、磁盘容量和备份保留策略检查。**
- [ ] **Step 5: 发布成功必须核对三个 `version.txt`、`/api/ready`、前端首页和关键静态资源。**

### Task 6: 回归与交付门禁

- [ ] **Step 1:** 在隔离 PostgreSQL 执行后端迁移、seed、认证专项、静态停放专项和上传专项。
- [ ] **Step 2:** 执行 `npm run lint`、`npm run typecheck`、`npm test`。
- [ ] **Step 3:** 执行 PC、移动管理端、小程序构建及 API 契约测试。
- [ ] **Step 4:** 进行浏览器、微信开发者工具和真机边界验收；第三方支付/合同仍单独标注。
- [ ] **Step 5:** PR 必须附测试结果、依赖审计、迁移兼容性、回滚演练和未验证边界。
- [ ] **Step 6:** 完成后刷新 codebase index 并确认索引状态就绪。

## 证据纠正与实施状态

- 当前认证入口是 `backend/src/app.ts:68,165` 注册的 `backend/src/routes/v1/auth.ts`。该入口 send-code 是占位响应，login-with-code 未验证验证码，reset-password 未验证验证码即修改密码；注册拒绝已有手机号，不应描述为注册接口重置既有账号。生产微信/支付宝/抖音登录已返回503，默认账号仅在test分支使用，未证明生产平台登录可绕过。
- `backend/src/modules/auth/` 是未注册旧实现，实施前核对所有引用、测试与seed后直接清理，不建立重复认证系统。
- 上轮后端漏洞审计实际为9 high、0 moderate、0 low；移动端/小程序各为9 high、2 moderate、10 low。数量是受影响包数量，不是独立漏洞或已利用事件数。
- 退款接口可创建任意金额记录，但本次没有证明其直接调用支付渠道或实际转账；整改针对越权申请和财务事实污染。
- 全面体检尚未完成真实浏览器/可访问性、压测、第三方联调和生产服务器配置检查；这些列为后续验收项，不宣称已检查或已通过。
- 2026-10-02 首批整改已合并（PR #10，main ba1b816）：验证码校验、静态停放归属与金额/幂等事务、公开上传主动内容拦截、Fastify/static/nanoid依赖升级及CI审计报告已实现。复选框表示完整验收项，未勾选项不得视为全部完成。验证码共享存储、真实HTTP财务负向/并发覆盖、上传响应头、其余依赖升级、联合发布回滚及外部验收仍需按下列门禁推进。生产发布曾被合作服务幂等响应契约失败阻断，尚不能声明上线。

### 2026-10-02 交付审计更新

- 已完成并验证：认证验证码边界、静态停放账户归属/支付/退款金额/幂等事务、主动内容上传拦截、运行时依赖首批升级、合作服务幂等响应一致性、根 lint/typecheck/test、CI 质量门禁、PC 与两端 H5 构建、GitHub 到宝塔生产发布。
- 已补强：分润导出在结果超过 10000 条时明确返回 413，禁止静默截断；对应接口仍需按业务需要增加游标导出时，应沿用该失败闭环。
- 已补强：用户静态停放申请查询支持分页并返回 total/pages，取消固定100条截断；后台运营列表已保留 page/pageSize/total 契约。
- 未完成且不得伪称完成：验证码多实例共享存储、完整真实支付渠道退款闭环、外部短信/微信凭证、微信开发者工具/真机验收、生产容量与备份保留策略的现场复核、全部依赖漏洞清零。
- 生产证据：Actions `36993606179` 成功；`zulin.daodaorv.com`、`ydadmin.daodaorv.com`、`h5.daodaorv.com` 的 `version.txt` 均为 `e02671c`，`/api/ready` 返回 `ready`。

## 补充治理任务与验收

- [ ] 静态停放申请列表取消固定100条截断，增加page/pageSize/total，四端同步；测试第101条记录可检索。
- [ ] 分润导出 `backend/src/routes/v1/share.ts` 的10000条读取改为明确分页/游标或受控导出；验收完整性、权限和内存上限，不用固定截断伪装完整导出。
- [ ] 逐支审计11个有独有提交的远端分支，核验patch是否已合入、是否未完成；分别形成合并/保留/归档结论，不自动全合并或删除。
- [ ] CI为每个job分配独立测试库；禁止数据库重置测试与浏览器验收并行使用同一库。
- [ ] 发布前检查备份、H5 releases和磁盘容量，设定经运维确认的保留数、维护窗口和告警阈值；删除前证明存在可恢复副本。
- [ ] 对验证码、支付、退款、上传、路由权限进行独立代码评审；每个问题附修复前失败与修复后通过证据。

## 优先级、依赖和完成定义

| 批次 | 优先级 | 顺序与退出条件 |
| --- | --- | --- |
| A | P0 | Task 1/2：认证与静态停放修复；真实HTTP越权、验证码、金额和并发回归通过 |
| B | P1 | Task 3/4：上传与依赖；实际文件响应头、锁文件审计、四端构建通过 |
| C | P1/P2 | Task 5与治理任务：联合发布、迁移兼容、端口绑定、容量和分支归档验收 |
| D | 交付 | Task 6：完整回归、独立评审、文档/索引更新；发布须明确授权并等待线上验证 |

各任务先核验实际调用关系和已有实现；接口/金额单位/状态变更同步小程序API、共享定义、PC与移动端。数据库变化必须同时核对schema、migration、seed和历史数据转换。第三方凭证不足时采用明确拒绝，不使用测试手机号、任意验证码或假支付成功回退。
