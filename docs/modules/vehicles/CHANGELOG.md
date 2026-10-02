# 车辆资源模块版本记录

## V0.63-vehicle-description-contract — 2026-10-02

- **Issue**: #11 统一车辆资源字段契约并修复新增车辆详情富文本缺失
- **后端**：删除 `backend/src/routes/v1/vehicles.ts` 中的 `buildVehicleDetailHtml` 函数及其对 `detailHtml` 的输出；`GET /api/v1/vehicles/:id` 响应只返回 `description`（富文本 HTML），不再返回 `detailHtml`。
- **小程序**：`miniprogram/pages/vehicle/detail.vue` 将 `detailHtml` 消费改为 `description`；`safeDetailHtml` 计算属性更名为 `safeDescriptionHtml`，消费 `vehicle.description`；`<rich-text>` 增加 `v-if` 空态兜底；修复空详情时保留旧缓存的问题（`trimString(payload.description) || vehicle.value.description` 改为直接赋值 `trimString(payload.description)`）。
- **PC 管理端**：`VehicleCreateDrawer.vue` 新增车辆表单的纯 `textarea` 替换为富文本编辑器（contenteditable + 工具栏），复用 `normalizeRichTextHtml` 归一化和 `createRichImageDrag` 图片拖拽；保存前 `syncField()` 同步到 `form.description`；上传中禁止保存（`editorUploading` 守卫）。`BrandModelLibraryPage.vue` 品牌库说明字段同步升级为富文本编辑器。提取 `composables/use-rich-text-editor.ts` 消除两组件间的富文本逻辑重复。
- **Schema**：无变更。`Vehicle.description`（String, non-null）和 `BrandModelProfile.description`（String, default ""）字段已存在。
- **测试**：`vehicles.contract.test.ts` 增加 `description` 断言和 `detailHtml` 缺失断言；seed 数据车辆 description 改为富文本 HTML 格式。`admin-vehicle-intake.contract.test.ts` 新增 3 项行为测试：description 持久化与回显、空描述不缓存、品牌修改不影响车辆 description 隔离。`admin-vehicles-page-flow.spec.ts` 新增 description payload 和 `normalizeRichTextHtml` 测试。
- **文档**：`docs/contract-sync.md`、`docs/项目现状总览.md`、`miniprogram/docs/小程序端API.md`（标注 description 为 rich-text HTML）。
- **验证**：backend typecheck ✅、admin-console typecheck ✅、eslint 0 errors ✅；后端 11/11 测试通过（vehicles 3, admin-vehicles 4, intake 4）、admin-console 16/16 测试通过（page-flow 9, api 7）。共 27/27。
- **兼容边界**：项目未正式运营，无线上 `detailHtml` 消费方；删除 `detailHtml` 不保留兼容层。`description` 直接存储富文本 HTML，小程序通过 `<rich-text>` 渲染。
- **回滚**：回退后端删除和前端消费改动即可恢复 `detailHtml`；不涉及数据库迁移。
