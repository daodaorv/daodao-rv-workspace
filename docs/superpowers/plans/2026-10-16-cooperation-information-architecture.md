# 合作与服务信息架构调整 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 落实三菜单结构，纠正档案车辆关系、服务定义与履约边界，并验证 PC 实际连接的本地后端。

**Architecture:** 复用现有车辆来源字段、经营分配、询价采购与服务工单，不新增产权方或统一交易表。经营分配进入合作方详情；履约中心复用分离的业务面板；共享目录保留跨业务职责，权限和数据范围不因容器页面归并而扩大。

**Tech Stack:** Vue 3、TypeScript、Element Plus、Fastify、Prisma/PostgreSQL、Vitest、Playwright、Node 开发脚本。

**Spec:** `docs/modules/cooperation/信息架构与履约调整规格.md`，2026.10.16-information-architecture-v1；用户于 2026-10-16 回复“按计划，多 Agent 实施”，计划及执行方式已确认。

## Global Constraints

- 不增加“车辆产权方”。车辆来源继续使用 `Vehicle.sourceType/sourceOwnerId`。
- 平台统一录车，代理商可自供车；来源、经营、分销分别归因。
- 整备固定套餐，不询价；执行人员应付与客户收费分离，不开放任务临时加价。
- 采购、整备与分润不重复计提；既有历史快照、证据、审计不回写、不删除。
- 服务目录是跨业务共享标准，不随合作业务开关整体失效。
- 不新增产品依赖；可见文案中文；保留当前未提交修改，不无差别暂存或整仓格式化。
- 自动写测试只用编排器临时 `daodao_test_run_*`；HTTP 写前核对 `/ready/identity`。不向 `daodao_dev` 播种或自动写测试。
- 重建容器与 `dev:refresh` 均可能自动迁移；运行更新前先检查目标、pending migrations 和备份边界。
- 不发布、推送、付款、修改真实账号权限；不把本地配置开关传播到生产。
- 每批代码修改后刷新代码索引并复核分支及 ready 状态，未完成不得宣称流程完成。

## Review Focus

1. 车辆来源绑定丢失、来源变更或同车双身份：按权威来源展示，双关系保留；任务 1 锁定。
2. 超过一页的车辆/工单及快速切换合作方：完整分页且旧响应不能覆盖新主体；任务 2、3 锁定。
3. 门店只有调度权限：可进入授权工单，不加载平台采购或其他门店数据；任务 3、5 锁定。
4. 目录 `false` 字符串、停用、自定义编码、改编码及并发更新：不误解析、不暗示不可执行项目可派单；任务 4 锁定。
5. Docker 不可用、3001 被禁、3201 指向旧实例、pending migration：明确失败而非假成功，不自动迁移兜底；任务 5、6 锁定。

## 分工与依赖

Codex 主责代码整合和独立验收。产品工作流 Agent James、后端/API Agent Carson 已完成只读专业审查，作为设计输入而非测试证据。

执行时后端专业负责任务 1、4；PC 专业负责任务 2、3；运行专业负责任务 5；测试审查负责任务 6。多 Agent 方式下任务 1 与 4 可并行，任务 2 等任务 1 接口完成，任务 3 可独立推进。导航/路由/共享开关由任务 5 主责，其他任务只输出变更需求，避免多人覆盖。Codex 整合所有共享文件并处理不一致。

## Task 1：车辆来源和经营关系的权威读取

**Files:** 修改 `backend/src/routes/cooperation-management.ts`、`backend/src/routes/vehicle-operating-assignments.ts`、`admin-console/src/api/cooperation.ts`；测试 `backend/tests/cooperation-management.contract.test.ts`、`backend/tests/vehicle-operating-assignments.contract.test.ts`。

**Interfaces:** 档案 `vehicles` 仅表示 `sourceType in ['partner','agency'] && sourceOwnerId === partner.id` 的来源车辆。profile 查询增加 `vehiclesPage`、`vehiclesPageSize`（默认 1、20，最大 100），响应增加 `vehiclesTotal`、`vehiclesPage`、`vehiclesPageSize`。经营与历史继续消费 `listVehicleOperatingAssignments({partnerId,status,page,pageSize})`，不把全部历史塞入 profile。本人车辆保持去重列表，补 `relationTypes: ('source'|'operating')[]`，同步四端消费者，不保留相互冲突的单一关系字段。

- [ ] 新增失败用例：绑定缺失但来源正确仍显示；来源换绑后旧主体不显示；纯经营车不混入来源；超过 20 台可分页；同车双关系仍可识别；托管账号 ID 不误匹配合作方 ID。
- [ ] 经仓库编排器运行 `npm.cmd --prefix backend test -- cooperation-management.contract.test.ts vehicle-operating-assignments.contract.test.ts`，确认新增断言在当前实现失败且不是环境失败。
- [ ] 修改权威查询及 API 类型；同车双关系按数组组合；通用资源写入口禁止车辆 `operator` 旁路，经营只走 assignment API；保留来源分成条款维护。
- [ ] 同命令复测通过；确认分配/转配/收回不写来源字段，非法身份拒绝，历史订单快照不变。
- [ ] 复核差异与索引，形成仅该任务文件的可审查变更单；不自动提交用户已有修改。

## Task 2：合作方详情内完成车辆经营管理

**Files:** 修改 `admin-console/src/modules/cooperation/CooperationPartnersPage.vue`、`admin-console/src/api/vehicle-operating-assignments.ts`（仅必要类型调整）；新增 `admin-console/src/modules/cooperation/components/PartnerVehiclesPanel.vue`、`admin-console/tests/partner-vehicles-panel.spec.ts`；更新 `admin-console/tests/vehicle-operating-assignments.spec.ts`。

**Interfaces:** `PartnerVehiclesPanel` 输入 `partnerId: string`，调用任务 1 的 profile 分页及现有 assignments API。create/transfer/end 继续使用现有 payload，成功后重新读取当前主体，错误保留表单。合作方详情使用宽工作区及分区页签，车辆源修改只跳车辆库。

- [ ] 写失败测试：来源/经营/历史分区；默认当前合作方；转配明确目标；翻页不截断；合作方快速切换时忽略过期响应；无权限无分配按钮；失败保留原因与输入。
- [ ] 运行 `npm.cmd --prefix admin-console test -- partner-vehicles-panel.spec.ts vehicle-operating-assignments.spec.ts` 确认失败。
- [ ] 从独立经营页提取业务面板并接入档案；来源车辆、经营关系各自分页；基础资料、身份账号、服务能力/产品、账户/收益按规格分区，不重写无关表单。
- [ ] 复跑同命令通过；检查新增、转配、收回后来源未变化；与任务 5 合并后移除无依赖的独立页面及路由引用。
- [ ] 复核局部差异与索引；不提交其他任务共享文件。

## Task 3：服务履约中心承接真实业务

**Files:** 修改 `ServiceCenterPage.vue`、`ServiceInquiriesPage.vue`、`ServiceWorkOrdersPage.vue`（均位于 `admin-console/src/modules/cooperation/`）；新增同目录 `components/ServiceInquiriesPanel.vue`、`components/ProcurementFulfillmentsPanel.vue`、`components/ServiceWorkOrdersPanel.vue`、`admin-console/tests/service-center.runtime.spec.ts`；更新 `admin-console/tests/e2e/cooperation-inquiries.spec.ts`；必要修改 `backend/src/routes/admin-service-work-orders.ts`，对应 `backend/tests/service-work-orders.contract.test.ts`。

**Interfaces:** 履约中心页签值 `orders | inquiries | procurements | work-orders`；`work-orders` 下用服务类型筛选整备/维修等，不复制状态机。各面板复用现有 API，查询仅在可见且有权限时发生；支持页码、状态、门店及关联单号的现有过滤，缺失的必要过滤在对应 API 同步实现。保留服务预约的应收方向与原业务链接。

- [ ] 写失败测试：有调度权限无采购权限只请求工单；切页签只加载对应数据；超过一页可查询；接口失败保留上下文并可重试；验收详情能授权查看真实证据，不只显示数量。
- [ ] 运行 `npm.cmd --prefix admin-console test -- service-center.runtime.spec.ts cooperation-inquiries.api.spec.ts` 确认失败。
- [ ] 提取并接入面板，统一标题为服务履约中心；工单人工创建命名为人工补录任务并要求原因和关联；不复制供应商付款或结算 UI。
- [ ] 增补后端回归：无套餐整备拒绝；执行价由套餐冻结；附加金额不能改变应付；同门店合格人员并发只接一人；补证/整改不重复应付；整备 API 仍拒绝询价。仅实现未满足的约束，不放宽现有断言。
- [ ] 运行 `npm.cmd --prefix backend test -- service-work-orders.contract.test.ts cooperation-service-inquiries.contract.test.ts` 与上述 PC 专项，记录隔离库身份及清理结果。
- [ ] 清除已无调用的独立询价页面壳；维修采购以采购验收作为供应商应付触发，不通过关联工单再计一次；超出本批的状态机新增需求先说明差异，不隐式扩展。

## Task 4：服务目录标准与可执行能力一致

**Files:** 修改 `backend/src/routes/admin-service-catalog.ts`、`backend/src/services/service-catalog.ts`、`admin-console/src/api/service-catalog.ts`、`admin-console/src/modules/cooperation/ServiceCatalogPage.vue`；新增 `backend/tests/admin-service-catalog.contract.test.ts`、`admin-console/tests/service-catalog-page.spec.ts`；回归 `backend/tests/service-catalog.test.ts`。

**Interfaces:** GET `customerVisible` 只接受明确的 `true/false`（及服务端注入的布尔值），非法值 400。标准编码创建后不可修改；有效内容变更递增 `version`，同一请求只增一次。列表响应增加只读 `supportedFlows: ('appointment'|'inquiry'|'work_order'|'fixed_package')[]`，由真实服务端支持和产品类型决定，不可由客户端写入，不新增 schema 字段。自定义未接入执行的目录项返回空数组，UI 明示“仅标准定义，未接入执行”。

- [ ] 写失败测试：字符串 false 实际筛选 false；非法值拒绝；修改编码冲突；版本递增；停用项不可创建新单；不支持的编码不进入发布/询价候选；已有业务不被改价。
- [ ] 运行 `npm.cmd --prefix backend test -- admin-service-catalog.contract.test.ts service-catalog.test.ts` 及 `npm.cmd --prefix admin-console test -- service-catalog-page.spec.ts` 确认失败。
- [ ] 实现明确布尔解析、稳定编码、版本递增及执行能力只读映射；业务快照复用现有模型，不创建第二套目录。营地/旅游采购继续以供应产品为标的，不强行转为服务工单编码。
- [ ] 目录显示执行要求与支持流程；将 `customerVisible` 在合作预约上下文准确标注为“允许合作方向平台预约此服务”，追踪跨端消费，不改变其对其他业务的真实授权语义。
- [ ] 专项复测通过，确认目录作为共享标准不被合作开关关闭；若业务单缺少必要快照字段，提交明确 schema 差异后再做迁移，不能默默写新表。

## Task 5：三入口、权限与本地运行一致性

**Files:** 修改 `admin-console/src/layouts/app-shell-navigation.ts`、`AppShell.vue`、`admin-console/src/router/routes.ts`；新增 `admin-console/src/config/business-features.ts`、`admin-console/tests/cooperation-features.spec.ts`；同步合作域页面判定与 `admin-console/.env.example`（保留用户原改动）；修改 `scripts/start-dev-all.mjs`、`scripts/dev-status.mjs`，新增 `scripts/tests/dev-runtime-config.test.mjs`。

**Interfaces:** 导出 `cooperationManagementEnabled: boolean`，严格 `=== 'true'`，默认关闭。合作档案及采购业务依该开关，目录和有独立履约权限的工单保持共享业务可达。中心容器按可达子业务授予入口，不按采购权限统一放行。运行脚本读取配置中的实际宿主端口，容器内部仍 3001；启动器默认不迁移，发现待迁移则停止并输出明确中文处理提示，迁移继续走经过审查的显式命令。

- [ ] 写失败测试：开关 undefined/false/true 三态一致；合作关闭仍可访问授权共享目录/工单；仅三个菜单；无依赖旧路由不存在；门店无法借容器访问平台采购。
- [ ] 写脚本失败测试：端口 3201；后端启动失败不报成功；Docker 不可用明确退出；检测到 pending migration 不自动 deploy；测试使用替身进程，不连接开发库。
- [ ] 运行 `npm.cmd --prefix admin-console test -- cooperation-features.spec.ts router.spec.ts`、`node --test scripts/tests/dev-runtime-config.test.mjs` 确认失败。
- [ ] 统一开关、路由和页面标题；精确检索四端代码、测试、权限与文档中的旧 URL，更新后移除无真实依赖入口，不增加默认兼容跳转；接入任务 2、3 的内部入口。
- [ ] 调整启动器与状态检查；不修改生产 Compose 安全默认值，不改支付开关；本地 .env 仅添加必要非敏感配置，不覆盖现有值。
- [ ] 同命令复测通过，并核对现有 `/api` 基址拼接与用户已改动的 `http.ts` 不冲突。

## Task 6：运行验收、交叉审查与结果回填

**Files:** 更新 `admin-console/tests/e2e/vehicle-operating-assignments.spec.ts`、`admin-console/tests/e2e/cooperation-inquiries.spec.ts`，必要更新 `scripts/run-isolated-http-tests.mjs` 的指定场景；更新 `docs/contract-sync.md`、`docs/项目现状总览.md`、`docs/后续开发目标与执行计划.md`、`docs/modules/cooperation/CHANGELOG.md`、`跨端共享业务定义.md` 及受影响端 API 文档。

**Interfaces:** 自动验收只连接编排器本次后端；记录 `daodao_test_run_*` 身份与精确回收结果。开发实例只用于经受控更新后的只读页面检查及用户人工验收，不用自动造单。

- [ ] 运行根 `npm.cmd run lint`、`npm.cmd run typecheck`、PC 专项及 `npm.cmd --prefix admin-console run build`，分别记录退出码与失败项，不以专项通过冒充全仓通过。
- [ ] 通过 `npm.cmd run test:isolated-http` 验证真实登录后的档案分配、询价报价采购、整备接单证据验收、四角色隔离及重复应付防护；检查实际截图及网络错误，确认未调用真实付款/推送。
- [ ] 只读核对 Docker 引擎、实际镜像/端口/挂载卷、目标库与 pending migrations。无待迁移且更新不改数据库时才更新本地实例；若存在待迁移或不可回滚风险，列出影响和备份后单独确认，不启动会自动迁移的旧入口。
- [ ] 实测 PC 5175 与实际后端 3201 的连接；区分网络断开、401/403、关闭域 503、路由级 404 和资源级 404。无运行条件则记录未验收，不能宣称修复运行故障。
- [ ] 新鲜审查 Agent 检查最终差异，重点看权限、双关系、重复应付、目录映射和迁移边界；Codex 核对采纳或不采纳依据并复测受影响项。
- [ ] 更新结果文档与模块版本、证据路径、回滚边界；本计划执行清单最终折叠回统一需求入口，不保留两套状态台账。真机、真实 OSS、通知送达、生产迁移、真实付款单列未验收。
- [ ] 调用 `index_codebase` 后再 `index_status`，确认 `codex/合作商相关` 索引 ready；核对最终 git diff，列明本批与用户原改动的边界，交付本地可访问链接。

## 计划自审与执行方式

已逐项覆盖规格中的三入口、车辆关系、目录、采购、整备、预约保留、权限、运行开关、四端回归与文档边界。Carson 补充的共享目录、布尔解析和容器启动迁移风险分别落实于任务 4、5、6。404 根因保持待实测，不写死旧镜像结论。

已选择多 Agent 分任务实施并逐任务独立审查，工作区沿用当前合作分支。实现、修复、验证的实时恢复记录位于本计划的独立 SDD 工作区；交付后以统一需求入口与模块 CHANGELOG 中的结果为准。
