# 车辆资源模块版本记录

## V0.63-vehicle-description-contract-rework4 — 2026-10-03

- **Issue**: #11 第四轮返工 — dimensions 字段贯通全链路 + 行为测试 + 治理文档拆分
- **问题**: `dimensions` 仅存在于 `BrandModelProfile`，`Vehicle` 表缺失，选择品牌档案时尺寸数据丢失
- **整改**:
  - **Prisma schema**: Vehicle 新增 `dimensions Json? @default("{}")`
  - **数据库迁移**: `20261003090000_add_vehicle_dimensions/migration.sql`
  - **后端 admin-vehicles.ts**: schema 校验（`z.object` dimensions）、create/update 数据构建、`toVehicleListItem` API 响应序列化（同时补齐此前缺失的 `parameters`/`configurations`）、`resolveBrandModel` 调用接入 dimensions
  - **前端类型**: `AdminVehicleRecord`、`UpdateAdminVehicleProfileParams`、`AdminVehicleCreateForm`（required）、`AdminVehicleProfileForm` 均添加 dimensions
  - **前端 API**: `appendOptionalBodyObject(body, 'dimensions', ...)` 接入 create 和 update body
  - **前端 plan builders**: `buildVehicleCreatePlan`、`buildVehicleProfileUpdatePlan` payload 接入
  - **前端 UI**: `VehicleCreateDrawer.vue` 三输入框（车长/车宽/车高 mm）、`AdminVehiclesPage.vue` IntakeProfile/applyIntakeProfile/form init 接入
  - **行为测试**: `includes dimensions in create payload when provided`、`includes dimensions in profile update payload` 两个新测试
  - **既有测试修复**: 3 个后端测试 destructure dimensions from template（Prisma JsonValue → InputJsonValue 类型兼容）
  - **治理文档拆分**: `AGENTS.md`、`docs/Codex-WorkBuddy-GitHub协作协议.md`、`docs/Codex项目协作手册.md`、`docs/modules/system/CHANGELOG.md`、`docs/文档索引.md` 迁移到独立 PR #13
- **验证**: 后端 135 files / 654 tests 全通过；admin-console 96 files / 678 tests 全通过；两端 typecheck 0 errors
- **回滚**: 回退 schema/migration + 全链路代码改动即可

## V0.63-vehicle-description-contract — 2026-10-02

- **Issue**: #11 统一车辆资源字段契约并修复新增车辆详情富文本缺失
- **后端**：删除 `backend/src/routes/v1/vehicles.ts` 中的 `buildVehicleDetailHtml` 函数及其对 `detailHtml` 的输出；`GET /api/v1/vehicles/:id` 响应只返回 `description`（富文本 HTML），不再返回 `detailHtml`。
- **小程序**：`miniprogram/pages/vehicle/detail.vue` 将 `detailHtml` 消费改为 `description`；`safeDetailHtml` 计算属性更名为 `safeDescriptionHtml`，消费 `vehicle.description`；`<rich-text>` 增加 `v-if` 空态兜底；修复空详情时保留旧缓存的问题。
- **PC 管理端（三次返工）**：
  - 提取 `composables/use-rich-text-editor.ts` composable，VehicleCreateDrawer、BrandModelLibraryPage、AdminVehiclesPage 编辑模式三处共用同一套富文本逻辑。
  - composable 内置 session guard：异步上传结果通过 sessionId 校验，关闭/切换草稿时旧上传不再写入新草稿。
  - 并发上传计数器：`uploadCount` 替代布尔 `uploading`，支持多批同时上传，全部完成后才解除保存禁用。
  - VehicleCreateDrawer.vue 和 BrandModelLibraryPage.vue 新增 `parameters` 和 `configurations` 编辑入口。
  - AdminVehiclesPage.vue 编辑模式接入 composable，新增 `parametersText`（JSON）和 `configurationsText` 编辑字段。
  - `buildVehicleCreatePlan` 和 `buildVehicleProfileUpdatePlan` 贯通 `parameters`/`configurations` 到 API payload。
  - 前端 API 层 `createAdminVehicle`/`updateAdminVehicleProfile` 增加 `parameters`/`configurations` body 构建。
- **Schema**：无变更。`Vehicle.description`（String, non-null）和 `BrandModelProfile.description`（String, default ""）字段已存在。
- **测试**：
  - `vehicles.contract.test.ts`：恢复 `code`/`message`/`images` 断言，增加 `description` 断言和 `detailHtml` 缺失断言。
  - `admin-vehicle-intake.contract.test.ts` +3：description 持久化与回显、空描述不缓存、品牌修改隔离（PATCH 断言品牌确实被改写）。
  - `admin-vehicles-page-flow.spec.ts` +4：description payload、normalizeRichTextHtml、parameters/configurations payload、默认值。
  - seed 数据车辆 description 改为富文本 HTML 格式。
- **文档**：`docs/contract-sync.md`、`docs/项目现状总览.md`、`miniprogram/docs/小程序端API.md`（标注 description 为 rich-text HTML）。
- **验证**：三端 typecheck ✅；后端 11/11 测试通过（vehicles 3, admin-vehicles 4, intake 4）；admin-console 18/18 测试通过（page-flow 11, api 7）。共 29/29。
- **兼容边界**：项目未正式运营，无线上 `detailHtml` 消费方；删除 `detailHtml` 不保留兼容层。`description` 直接存储富文本 HTML，小程序通过 `<rich-text>` 渲染。
- **回滚**：回退后端删除和前端消费改动即可恢复 `detailHtml`；不涉及数据库迁移。

## V0.63-vehicle-description-contract-rework3 — 2026-10-02

- **Issue**: #11 第三轮返工 — 参数类型保留、清空修复、上传会话隔离补强、字段边界文档
- **变更文件**：
  - `admin-console/src/modules/vehicles/admin-vehicles-page-logic.ts`：`parseParametersText` 改为判别联合返回 `{ ok: true; value } | { ok: false; error }`；`AdminVehicleCreateForm.parameters` 替换为 `parametersText: string`；两个 plan builder 增加解析失败阻断。
  - `admin-console/src/api/vehicles.ts`：`appendOptionalBodyObject` 修改为始终写入有效对象（含 `{}`），区分"清空参数"与"不修改参数"。
  - `admin-console/src/modules/vehicles/composables/use-rich-text-editor.ts`：`startSession` 增加 `uploadCount` 清零（draftKey 变更时旧上传计数不再残留）；`finally` 块增加 `currentSession === sessionId` 守卫（旧会话 finally 不抹掉新会话计数）；新增 `draftKey` 选项和 `onScopeDispose` 清理。
  - `admin-console/src/modules/vehicles/components/VehicleCreateDrawer.vue`：键值参数编辑器替换为 JSON 文本域；composable 接入 `draftKey`。
  - `admin-console/src/modules/vehicles/pages/BrandModelLibraryPage.vue`：键值编辑器替换为 JSON 文本域 + 解析错误展示；composable 接入 `draftKey`。
  - `admin-console/src/modules/vehicles/pages/AdminVehiclesPage.vue`：创建表单初始化补齐 `parametersText`/`configurations`；profile 应用设置 `parametersText`；编辑模式 composable 接入 `draftKey`。
- **字段边界**：`dimensions` 为品牌级字段（BrandModelProfile），Vehicle 表无 `dimensions` 列；`resolveBrandModel` 首次创建时拷贝品牌字段到车辆，后续品牌修改不覆盖已有车辆字段。
- **测试**：
  - `admin-vehicles-page-flow.spec.ts` +4：参数复杂类型 JSON 往返保留（嵌套对象/数组/布尔/字符串数字"001"）；非法 JSON 阻断返回中文错误；数组参数阻断返回中文错误；空对象 `{}` 不被清除（区分清空与省略）。现有测试全部迁移到 `parametersText`。
  - `use-rich-text-editor.spec.ts` +3（新文件）：A/B 上传跨会话隔离（旧会话 finally 不影响新会话 uploadCount）；同会话并发上传计数正确递减；关闭抽屉重置计数并使挂起上传失效。
- **验证**：admin-console typecheck ✅；96 文件 676 测试全通过；后端 vehicles.contract.test.ts 3/3 通过。lint 0 error。
- **兼容边界**：参数编辑从键值对（String/Number 强转）改为 JSON 文本域，所有类型原样保留；空对象 `{}` 现在会发送到后端（可清空参数字段），旧行为是省略不发。
- **回滚**：回退上述文件改动即可；不涉及数据库迁移或后端改动。
