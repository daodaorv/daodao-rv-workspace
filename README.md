# 叨叨房车四端同步仓库

更新日期：2026-05-22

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
- [后续开发目标与执行计划](docs/后续开发目标与执行计划.md)
- [跨端共享业务定义](跨端共享业务定义.md)
- [小程序端 API 契约](miniprogram/docs/小程序端API.md)

## 当前验证基线

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
```

截至 2026-05-17，上述闸门已通过，当前没有新的跨端阻断性问题暴露在仓库基线中。
