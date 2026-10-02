# 车辆资源模块版本记录

## V0.63-vehicle-description-contract — 2026-10-02

- **Issue**: #11 统一车辆资源字段契约并修复新增车辆详情富文本缺失
- **后端**：删除 `backend/src/routes/v1/vehicles.ts` 中的 `buildVehicleDetailHtml` 函数及其对 `detailHtml` 的输出；`GET /api/v1/vehicles/:id` 响应只返回 `description`（富文本 HTML），不再返回 `detailHtml`。
- **小程序**：`miniprogram/pages/vehicle/detail.vue` 将 `detailHtml` 消费改为 `description`；`safeDetailHtml` 计算属性更名为 `safeDescriptionHtml`，消费 `vehicle.description`；`<rich-text>` 增加 `v-if` 空态兜底。
- **PC 管理端**：`VehicleCreateDrawer.vue` 新增车辆表单的纯 `textarea` 替换为富文本编辑器（contenteditable + 工具栏），复用 `normalizeRichTextHtml` 归一化和 `createRichImageDrag` 图片拖拽；保存前 `syncDescription()` 同步到 `form.description`。`BrandModelLibraryPage.vue` 品牌库说明字段同步升级为富文本编辑器。
- **Schema**：无变更。`Vehicle.description`（String, non-null）和 `BrandModelProfile.description`（String, default ""）字段已存在。
- **测试**：`backend/tests/vehicles.contract.test.ts` 增加 `description` 断言和 `detailHtml` 缺失断言；seed 数据车辆 description 改为富文本 HTML 格式。
- **验证**：待执行 lint / typecheck / test。
- **兼容边界**：项目未正式运营，无线上 `detailHtml` 消费方；删除 `detailHtml` 不保留兼容层。`description` 直接存储富文本 HTML，小程序通过 `<rich-text>` 渲染。
- **回滚**：回退后端删除和前端消费改动即可恢复 `detailHtml`；不涉及数据库迁移。
