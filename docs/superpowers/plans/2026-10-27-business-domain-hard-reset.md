# 六大业务域一次性清除实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不保留长期兼容层的前提下，一次性删除供应商/合作方、当前通用分润、众筹及跨域门店/车辆依赖，并将 PC 管理端、后端、数据库和四端契约收敛为六个独立业务域与平台中心。

**Architecture:** 平台中心只提供客户、账号权限、支付退款、财务基础流水、合同、媒体和通知等通用能力。房车租赁独占租赁车辆、门店、车库、托管和企业租车；营地、旅行、新车销售、二手车销售、配件各自拥有独立业务对象、订单和配置。旧供应商/众筹/通用分润入口在同一交付批次中删除，不做双写、别名或隐式回退。

**Tech Stack:** Vue 3 + TypeScript + Vite；Node.js + Fastify + Prisma；MySQL；Vitest/Node test；四端共享 API/类型契约。

**Spec:** `docs/superpowers/specs/2026-10-27-business-domain-hard-reset-design.md`

## Global Constraints

- 供应商/合作方体系、当前通用分润体系和众筹业务必须从现行代码、schema、路由、权限、测试、seed 和文档中移除。
- 门店和车库只属于房车租赁；非租赁业务不得保留租赁 `storeId`、车库或租赁车辆外键。
- 新车销售、二手车销售不再引用租赁 `Vehicle`；营地和旅行不共享资源库存或订单。
- 托管、企业租车归入房车租赁；配件建立独立商品、SKU、库存、采购和订单能力。
- 平台中心的客户、支付、退款、合同、媒体、通知和账号权限继续可被六个业务域调用。
- 本批不设计新的分润规则；只删除旧供应商驱动的通用分润实现。
- 按用户确认，不做数据库备份；任何数据库删除前仍必须执行只读引用/行数检查并记录结果。
- 已应用历史 migration 文件不改写；通过新增清理 migration 使最终 schema 删除旧模型和字段。
- 所有用户界面和操作文案保持简体中文。

## Review Focus

- 删除供应商模型后，营地/旅行/服务/销售订单不能再通过旧快照或旧字段访问供应商数据；由 Task 1 的 schema 引用测试覆盖。
- 删除众筹后，托管仍可完成租赁运营流程；由 Task 2 的托管回归测试覆盖。
- 删除租赁门店/车辆跨域引用后，销售、营地、旅行和配件接口不能接收或写入租赁 `storeId`/`vehicleId`；由 Task 3/4/5 的负向契约测试覆盖。
- 旅行产品包含营地描述时不能占用营地库存或改变营地订单；由 Task 4 的产品包快照测试覆盖。
- 清理数据库后，旧权限、旧路由和旧 seed 不能重新生成已删除模型；由 Task 1/6/7 的源码卫生和迁移测试覆盖。

---

### Task 1: 删除供应商、合作方、通用分润和众筹业务链

**Files:**
- Modify: `backend/prisma/schema.prisma`（删除相关 model、enum、关系字段）
- Modify: `backend/src/routes/` 下合作方、供应商结算、佣金和众筹路由注册与实现
- Modify: `backend/src/services/` 下合作方、供应商、佣金和众筹服务
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`
- Modify: `admin-console/src/router/routes.ts`
- Modify: `admin-console/src/api/`、`admin-console/src/modules/cooperation/`、`admin-console/src/modules/crowdfunding/`
- Modify: `backend/tests/`、`admin-console/tests/`、各端 API 导出边界测试
- Test: 新增或改写供应商/众筹源码卫生与负向路由测试

**Interfaces:**
- Consumes: 当前 schema 中 `Cooperation*`、`SupplierSettlement*`、`Commission*`、`Crowdfunding*` 模型及其调用方清单。
- Produces: 供应商、合作方、通用分润、众筹路由和客户端导出均不存在；托管和平台财务基础能力仍可编译。

- [ ] **Step 1: 写删除前失败的源码卫生测试**：断言运行时路由、PC 菜单和客户端导出不应再暴露供应商、合作方、佣金和众筹入口。
- [ ] **Step 2: 运行定向测试确认旧实现暴露失败**：`npm test --prefix backend -- ...` 与 `npm test --prefix admin-console -- ...`。
- [ ] **Step 3: 删除模型、路由、服务、权限、页面、API 封装、seed/fixture 和通知引用**；不得添加兼容别名。
- [ ] **Step 4: 删除营地/旅行/销售/服务对象上的供应商字段和快照类型**。
- [ ] **Step 5: 运行后端 schema/typecheck 与定向测试，确认旧测试改为“不存在/不可调用”并通过**。
- [ ] **Step 6: 检查 `rg` 不再发现运行时代码中的供应商/合作方/众筹/佣金入口，历史文档只保留不可执行的演进记录。

### Task 2: 收敛房车租赁域并保留托管、企业租车

**Files:**
- Modify: `backend/prisma/schema.prisma` 中租赁 `Vehicle`、`Store`、托管和企业租车关系
- Modify: `backend/src/routes/admin-orders.ts`、`backend/src/routes/admin-stores.ts`、托管和企业租车路由
- Modify: `backend/src/services/` 租赁订单、门店、车辆、托管服务
- Modify: `admin-console/src/modules/orders/`、`stores/`、`vehicles/`、`hosting/`、`enterprise/`
- Create/Modify: 租赁车库模型、API 类型和页面
- Test: 租赁车辆/门店/车库/托管/企业租车契约测试

**Interfaces:**
- Produces: `RentalVehicle`（或项目最终采用的等价命名）、租赁门店、租赁车库和租赁订单之间的唯一域内关系；托管和企业租车只引用租赁域对象。

- [ ] **Step 1: 写租赁域边界测试**：非租赁请求携带 `storeId`、车库 ID 或租赁车辆 ID 时返回 400/404；托管和企业租车正常引用租赁对象。
- [ ] **Step 2: 定义租赁车辆、租赁门店、租赁车库字段和关系，删除非租赁引用。
- [ ] **Step 3: 更新租赁订单、托管和企业租车 API/页面，补齐车库配置和租赁费用入口。
- [ ] **Step 4: 运行租赁后端契约、PC 模块测试和 typecheck。

### Task 3: 拆分新车销售与二手车销售

**Files:**
- Modify: `backend/prisma/schema.prisma` 中 `SalesListing`、`SalesTransactionOrder`、预约、线索和交付模型
- Modify: `backend/src/routes/admin-sales*`、销售服务和共享类型
- Modify: `admin-console/src/modules/finance/pages/SalesOrdersPage.vue` 及销售 API/类型
- Create: 新车详情和二手车详情的页面逻辑、类型和 API（沿用项目目录规范）
- Test: 新车/二手车销售独立详情、订单和负向车辆关联测试

**Interfaces:**
- Produces: 新车销售对象与二手车销售对象各自拥有详情、媒体、价格、线索、预约和订单关系，均不含租赁 `vehicleId`/`storeId`。

- [ ] **Step 1: 写新车/二手车负向契约测试**：拒绝租赁车辆外键和租赁门店字段，允许各自详情页创建和编辑。
- [ ] **Step 2: 建立独立销售详情、车况/配置和订单关联模型；迁移旧销售模型中依赖租赁 `Vehicle` 的字段。
- [ ] **Step 3: 更新 PC 新车、二手车页面及媒体上传/展示逻辑。
- [ ] **Step 4: 运行销售 API、PC 页面逻辑和构建测试。

### Task 4: 完全拆开营地预订与旅行

**Files:**
- Modify: `backend/prisma/schema.prisma` 中 `Campsite*`、`Tour*`、费用和订单关系
- Modify: `backend/src/routes/v1/campsites.ts`、`backend/src/routes/v1/tours.ts` 及 admin 路由
- Modify: `admin-console/src/modules/campsite/`、`admin-console/src/modules/tour/`
- Modify: `miniprogram/` 和共享 API 类型中营地/旅行交叉引用
- Test: 营地独立库存、旅行产品包快照和互不占用库存的契约测试

**Interfaces:**
- Produces: `CampsiteBooking` 只操作营地资源；`TourBooking` 只操作旅行团期；旅行产品中的营地内容是不可反向占用营地库存的快照。

- [ ] **Step 1: 写营地/旅行隔离测试**：旅行产品创建/下单不改变营地日历和营地订单，营地预订不创建旅行订单。
- [ ] **Step 2: 删除供应商字段、供应商成本快照和供应商产品关系。
- [ ] **Step 3: 增加旅行产品项快照结构，更新旅行详情和订单快照。
- [ ] **Step 4: 运行营地/旅行后端契约、PC 页面测试和小程序 API 测试。

### Task 5: 建立独立配件库存与采购域

**Files:**
- Create: `backend/prisma` 配件商品、SKU、库存流水、采购和订单模型/迁移
- Create: `backend/src/routes/admin-accessories*`、配件服务和共享类型
- Create: `admin-console/src/modules/accessories/` 页面、API 和类型
- Modify: 平台支付、媒体和订单基础能力的配件适配
- Test: 配件库存并发、采购入库、销售扣减和售后契约测试

**Interfaces:**
- Produces: 配件商品/SKU/库存/采购/销售订单独立闭环，不引用车辆销售或租赁订单。

- [ ] **Step 1: 写库存数量、重复入库、库存不足和订单隔离测试。
- [ ] **Step 2: 实现配件 schema、服务和管理 API。
- [ ] **Step 3: 实现 PC 配件板块和平台支付/媒体接入。
- [ ] **Step 4: 运行配件单元、契约和 PC 构建测试。

### Task 6: 重做 PC 管理端业务域导航和权限

**Files:**
- Modify: `admin-console/src/layouts/app-shell-navigation.ts`
- Modify: `admin-console/src/router/routes.ts`、`admin-console/src/router/permission.ts`
- Modify: `admin-console/src/config/business-features.ts`
- Modify: `admin-console/src/modules/dashboard/` 和六个业务域入口工作台
- Modify: 权限 seed、角色配置和后端 admin action registry
- Test: 授权菜单、未授权路由、跨域数据范围测试

**Interfaces:**
- Produces: 顶层导航为房车租赁、营地预订、旅行、新车销售、二手房车销售、配件和平台中心；旧“供应商、合作方、众筹、通用费用、房车商城”入口不再出现。

- [ ] **Step 1: 写菜单和权限负向测试。
- [ ] **Step 2: 按业务域重组导航、路由 meta、权限 action 和数据范围。
- [ ] **Step 3: 将托管/企业租车挂入租赁，将营地/旅行拆成独立入口，将销售和配件拆成独立入口。
- [ ] **Step 4: 运行 PC 全量 typecheck、定向页面测试和构建。

### Task 7: 执行一次性数据库清理迁移

**Files:**
- Create: `backend/prisma/migrations/<timestamp>_business_domain_hard_reset/migration.sql`
- Modify: `backend/prisma/schema.prisma`
- Modify: `backend/prisma/seed.ts`、测试 seed/fixture 和数据库验证脚本
- Test: migration apply/rollback boundary and schema hygiene checks

**Interfaces:**
- Produces: 当前开发数据库最终不再存在供应商/合作方、通用分润、众筹表和非租赁门店/车辆外键；新六域表结构可迁移并可启动。

- [ ] **Step 1: 只读输出待删除表、字段、外键和行数，确认目标是 `daodao_dev`，不创建备份。
- [ ] **Step 2: 编写清理 migration，先删除旧引用，再删除旧模型/字段，再创建新域表和索引。
- [ ] **Step 3: 更新 Prisma client、seed 和数据库身份检查。
- [ ] **Step 4: 执行 `npm run dev:refresh`，核对迁移记录、表清单和关键索引。
- [ ] **Step 5: 运行 schema 测试和后端启动探活；任何迁移失败必须停止，不得切换到其他数据库。

### Task 8: 四端契约、文档和最终验证

**Files:**
- Modify: `跨端共享业务定义.md`
- Modify: `docs/contract-sync.md`、`docs/项目现状总览.md`、`docs/文档索引.md`
- Modify: `miniprogram/docs/小程序端API.md`、模块 CHANGELOG
- Modify: 四端 API 类型、测试和构建脚本
- Test: 根级 lint/typecheck/test/build and H5 smoke

- [ ] **Step 1: 删除四端供应商/众筹/旧分润 API 和文档契约。
- [ ] **Step 2: 同步六域对象、权限、订单和平台中心契约。
- [ ] **Step 3: 运行 `npm run lint`、`npm run typecheck`、`npm test`、`npm run build --prefix admin-console`。
- [ ] **Step 4: 运行后端 ready、PC 5183、移动 H5 5173、小程序 H5 5174 探活。
- [ ] **Step 5: 执行 `git diff --check`、源码卫生检索和最终数据库表/外键检查。
- [ ] **Step 6: 在对应模块 CHANGELOG 记录删除范围、迁移结果、验证证据、兼容边界和回滚限制。

## Execution Order

Task 1 → Task 2/3/4/5（可在文件边界明确后并行）→ Task 6 → Task 7 → Task 8。数据库清理迁移必须在所有新代码和契约通过定向测试后执行；迁移执行后不得恢复旧路由或旧模型。

## Rollback Boundary

用户已明确“不需要备份”。因此本批不承诺开发数据库数据回滚；代码回滚只能回到迁移执行前的 Git 提交，无法恢复已删除的数据库行。迁移失败时只允许修复 migration 或停止任务，不得用旧供应商/众筹实现兜底。
