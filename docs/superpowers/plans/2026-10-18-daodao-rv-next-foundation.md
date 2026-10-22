# 叨叨房车全新平台基础建设实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 建立完全独立于旧系统的 RuoYi-Vue3-TypeScript + Spring Boot + MySQL 新平台基础，并完成小程序需求倒推的第一批可验证领域设计。

**Architecture:** 新系统使用 `backend-next` 和 `admin-console-next` 两个独立目录。后端采用 RuoYi Spring Boot 作为平台底座，业务模块按客户、车辆、产品、订单、履约、托管、众筹、财务、内容和售后拆分；管理端采用 RuoYi-Vue3-TypeScript，先实现平台壳层和运营工作台骨架。旧 `backend`、`admin-console`、旧数据库和 Docker 配置不被引用、不被修改。

**Tech Stack:** Java 17+、Maven、Spring Boot/RuoYi、Spring Security/JWT、MyBatis、MySQL 8、Redis、Vue 3、TypeScript、Vite、Pinia、Element Plus、Flyway 或 Liquibase。

**Spec:** `backend-next/docs/总体设计.md`、`backend-next/docs/小程序需求倒推矩阵.md`、`backend-next/docs/领域模型.md`、`backend-next/docs/database/数据库设计原则.md`、`admin-console-next/docs/菜单与岗位.md`。

## Global Constraints

- 小程序用户流程是业务需求源，不以旧 PC、旧后端和旧数据库为事实源。
- 旧系统只读参考，不复制旧实现，不做兼容双写，不修改旧目录。
- 新系统数据库使用独立数据库名 `daodao_rv_next_dev`，不得连接旧开发库。
- 日常开发默认本地 Java、MySQL、Redis 和 Vite；Docker 仅用于集成、CI、预发布和部署。
- 金额使用整数分或 `DECIMAL(18,2)`，禁止浮点数；资金流水不可变。
- 状态必须通过后端动作接口转移，禁止页面直接覆盖状态字段。
- 新增代码和设计文档必须使用中文用户文案，并保留本地凭证边界。

## Review Focus

- 旧目录误引用：测试必须确认新工程配置和 import 不指向旧 `backend` 或 `admin-console`。
- 数据库误连：本地配置检查必须确认数据库名为 `daodao_rv_next_dev`，不能使用旧开发库。
- 订单金额精度：数据库和领域测试必须拒绝浮点金额并保持金额快照可追溯。
- 非法状态转移：状态机测试必须拒绝跳过审核、支付或履约阶段的动作。
- 资金不可变：账本测试必须证明退款、冻结和提现通过新流水实现，而不是覆盖余额。

### Task 1: 完成业务域与状态机设计

**Files:**
- Modify: `backend-next/docs/领域模型.md`
- Create: `backend-next/docs/domains/客户与身份.md`
- Create: `backend-next/docs/domains/车辆与产品.md`
- Create: `backend-next/docs/domains/订单与履约.md`
- Create: `backend-next/docs/domains/托管众筹与资产.md`
- Create: `backend-next/docs/domains/财务资金与售后.md`

**Interfaces:**
- Consumes: `backend-next/docs/小程序需求倒推矩阵.md`
- Produces: 每个聚合的实体、状态、动作、权限角色、事务边界和未决问题。

- [ ] 从小程序需求矩阵逐项确认每个领域的用户动作、平台动作和终态。
- [ ] 为租赁订单、支付、退款、履约任务、托管申请、提现、售后工单和内容审核补充状态转移表。
- [ ] 为跨域动作标出事务边界，例如“订单支付 + 钱包流水”“托管审核 + 核验任务”。
- [ ] 记录无法从当前小程序需求确认的事项，禁止自行补成已确认需求。
- [ ] 运行文档一致性检查，确认每个小程序业务入口至少映射一个后端聚合和一个 PC 职责。

### Task 2: 输出 MySQL ER 与字段字典

**Files:**
- Modify: `backend-next/docs/database/数据库设计原则.md`
- Create: `backend-next/docs/database/ER-核心实体.md`
- Create: `backend-next/docs/database/字段字典-v1.md`
- Create: `backend-next/docs/database/约束与索引-v1.md`
- Create: `backend-next/docs/database/V1__platform_foundation.sql`

**Interfaces:**
- Consumes: Task 1 的实体、状态机和事务边界。
- Produces: 可审阅的核心 ER、字段字典、唯一约束、索引和第一版可执行 schema。

- [ ] 设计系统、客户、门店、车型、车辆、产品、订单、订单费用快照、任务、钱包账户和审计的核心实体。
- [ ] 为所有状态字段补充合法值、状态动作和操作审计字段。
- [ ] 为订单编号、支付幂等键、钱包流水号、提现申请号和媒体对象键设计唯一约束。
- [ ] 编写只包含新数据库的 `V1__platform_foundation.sql`，不得引用旧表名或旧数据库。
- [ ] 使用 MySQL 8 临时数据库执行创建、回滚/重建和约束检查。

### Task 3: 初始化 RuoYi Spring Boot 新后端

**Files:**
- Create: `backend-next/pom.xml`
- Create: `backend-next/ruoyi-admin/**`
- Create: `backend-next/ruoyi-framework/**`
- Create: `backend-next/ruoyi-system/**`
- Create: `backend-next/ruoyi-common/**`
- Create: `backend-next/config/application-local.yml.example`
- Create: `backend-next/scripts/verify-local-foundation.ps1`

**Interfaces:**
- Consumes: Task 2 的数据库脚本和平台技术方案。
- Produces: 能在本地启动、连接 `daodao_rv_next_dev`、返回健康检查和基础认证配置的新后端骨架。

- [ ] 固定 RuoYi 与 Spring Boot 分支版本，并将版本和来源记录到 `backend-next/README.md`。
- [ ] 配置本地 MySQL、Redis、JWT 密钥路径和文件目录，示例文件不包含真实凭证。
- [ ] 增加 `/api/system/v1/health` 或等价健康接口，响应数据库名称和应用版本，但不返回密码或密钥。
- [ ] 增加平台管理员最小登录/鉴权测试；不实现业务 CRUD。
- [ ] 用本地 Maven 启动并验证健康接口、数据库身份和迁移状态。

### Task 4: 初始化 RuoYi-Vue3-TypeScript 新管理端

**Files:**
- Create: `admin-console-next/package.json`
- Create: `admin-console-next/src/**`
- Modify: `admin-console-next/docs/线框说明.md`
- Create: `admin-console-next/tests/smoke/**`

**Interfaces:**
- Consumes: Task 3 的登录、健康和动态菜单接口；`admin-console-next/wireframes/pc-admin-wireframe.html`。
- Produces: 新管理端可本地启动、登录并渲染运营工作台骨架，不连接旧 API。

- [ ] 初始化 Vue3 + TypeScript + Vite + Pinia + Element Plus 工程。
- [ ] 实现新菜单树、岗位视图、工作台占位数据和全局搜索占位交互。
- [ ] API 基址只读取新系统配置，不出现旧 `admin-console` 或旧 backend 地址。
- [ ] 增加登录、刷新、无权限和新 API 地址的前端 smoke 测试。
- [ ] 本地启动并确认线框中的一级菜单均可进入对应占位页面。

### Task 5: 基础工程集成验证

**Files:**
- Create: `backend-next/docs/验证记录-v1.md`
- Create: `admin-console-next/docs/验证记录-v1.md`
- Modify: `backend-next/README.md`
- Modify: `admin-console-next/README.md`

**Interfaces:**
- Consumes: Tasks 1-4 的文档、schema、后端和管理端骨架。
- Produces: 新系统第一阶段验证证据和未完成边界。

- [ ] 后端执行编译、单元测试、数据库迁移和健康检查。
- [ ] 管理端执行类型检查、构建和 smoke 测试。
- [ ] 验证旧目录、旧数据库、旧 Docker 镜像没有被新工程引用。
- [ ] 记录本地人工验证、未完成业务和下一阶段入口。
- [ ] 完成后再评估是否需要单独授权清理旧系统；本计划不包含删除动作。
