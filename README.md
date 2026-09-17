# 叨叨房车四端同步仓库

更新日期：2026-07-27

本仓库是 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端同步开发与验证工作区。仓库内只保留当前仍然有效的结果文档；历史过程性 PRD、测试计划、差距盘点和临时协作文档已从仓库移除。

## 当前文档入口

- [项目现状总览](docs/项目现状总览.md)
- [跨端契约现状](docs/contract-sync.md)
- [Codex 项目协作手册](docs/Codex项目协作手册.md)
- [GitNexus 代码图谱使用指南](docs/GitNexus代码图谱使用指南.md)
- [本地环境与验证](docs/development-environment.md)
- [测试数据初始化与验收清单](docs/测试数据初始化与验收清单.md)
- [小程序图片资产清单与提示词](docs/小程序图片资产清单与提示词.md)
- [四端用户培训 FAQ](docs/四端用户培训FAQ.md)
- [统一需求与开发计划（唯一需求入口）](docs/后续开发目标与执行计划.md)
- [四端业务深度审计与优化设计提案（历史参考）](docs/2026-07-13-四端业务深度审计与优化设计提案.md)
- [旧版 PC 管理端全量盘点与四端缺口报告（历史参考）](docs/2026-07-13-旧版PC管理端全量功能盘点与四端缺口报告.html)
- [UI 设计标准](docs/ui-design-standards.md)
- [跨端共享业务定义](跨端共享业务定义.md)
- [小程序端 API 契约](miniprogram/docs/小程序端API.md)

新增需求、方案、开发顺序与验收标准统一维护在上述需求入口；合作车辆、商城及统一验收单见其第9章。当前实现与接口事实仍分别由现状及契约文档维护，历史参考资料不构成另一套当前需求。

## 当前验证基线

```powershell
cd E:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm test
```

截至 2026-07-27，当前 Windows 11 工作副本路径为 `E:\codex-xm\daodaorv`。迁移后的 Git 对象库、Docker Desktop、HBuilderX、微信开发者工具 CLI 和两端 `manifest.json` 已恢复；仓库级 `lint`、`typecheck`、`npm test` 已重新通过。继续开发前仍需复核大量未提交跨端改动的业务范围，并在 HBuilderX 中重新生成两端 `mp-weixin` 产物。
