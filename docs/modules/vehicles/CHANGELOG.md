# 车辆资源模块版本记录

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
