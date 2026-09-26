# 营地旅游模块变更记录

## V2026.09.26

- 日期：2026-09-26
- 变更文档：`docs/superpowers/specs/2026-09-26-tour-cooperation-settlement-design.md`、`docs/superpowers/plans/2026-09-26-tour-cooperation-settlement-plan.md`
- 代码/数据库/API：新增合作方供应产品、旅游产品供应明细、旅游产品创建接口和 PC 旅游产品新增入口；保留旧单值供应字段和旧目录兼容。
- 验证：后端和 PC typecheck、lint、全量 `npm test`、旅游/合作方契约测试、PC 旅游 API/页面测试通过；新增供应目录快照接入后旅游契约测试再次通过。
- 兼容边界：旧 `SupplierCostRule` 优先于新目录，历史线路结算不变；本批未迁移或删除 `GuideDirectory`/`RouteDirectory`，保险/附加服务仍沿用现有费用目录与排除规则，OSS 媒体中心和结算中心重构仍需后续批次。
- 回滚：回滚 `20260926100000_tour_supplier_catalog` 及相关 API/UI 提交；回滚前需确认测试库和部署环境未产生新供应关系数据。
