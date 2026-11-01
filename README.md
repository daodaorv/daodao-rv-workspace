# 叨叨房车四端同步仓库

更新日期：2026-11-01

当前本地开发使用 Windows MySQL 8.4 + Node.js 后端，PC 管理端使用 `5183`，本地后端监听 `39217`，MySQL 监听 `13307`。运行 `npm.cmd run dev:status` 检查环境，使用 `npm.cmd run dev:all` 启动；日常开发及隔离测试不再依赖 Docker。迁移、数据恢复点和验证入口见[本地环境与验证](docs/development-environment.md)。原 PostgreSQL Compose 文件仅保留作历史恢复/部署参考，不能直接启动当前 MySQL 后端。

本仓库是 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端同步开发与验证工作区。当前事实以源码、运行结果和下方结果文档为准；仍保留的历史计划、规格与验收记录用于追溯，不作为现行接口事实源。

2026-11-01 按用户选择退役独立 Next 重建体系，删除 `backend-next`、`admin-console-next` 及小程序专属适配与配置，继续维护现有四端。历史证据见[Next 退役留档](docs/modules/platform-next/CHANGELOG.md)，本批不删除数据库。2026-10-27 六域调整仍在实施，旧合作方、供应商、通用分润与众筹的入口、调用、模型和数据库尚未同步清除。当前复核结果及清理候选见[治理结果](docs/项目治理基线与清理计划.md)。

## 当前文档入口

- [项目现状总览](docs/项目现状总览.md)
- [项目文档索引](docs/文档索引.md)
- [当前治理结果与历史证据](docs/项目治理基线与清理计划.md)
- [跨端契约现状](docs/contract-sync.md)
- [Codex 项目协作手册](docs/Codex项目协作手册.md)
- [GitNexus 代码图谱使用指南](docs/GitNexus代码图谱使用指南.md)
- [本地环境与验证](docs/development-environment.md)
- [GitHub 自动发布与宝塔部署](docs/github-actions-baota-deployment.md)
- H5 站点：`ydadmin.daodaorv.com`（移动管理端）、`h5.daodaorv.com`（用户端）
- [测试数据初始化与验收清单](docs/测试数据初始化与验收清单.md)
- [小程序图片资产清单与提示词](docs/小程序图片资产清单与提示词.md)
- [四端用户培训 FAQ](docs/四端用户培训FAQ.md)
- [统一需求与开发计划（唯一需求入口）](docs/后续开发目标与执行计划.md)
- [UI 设计标准](docs/ui-design-standards.md)
- [跨端共享业务定义](跨端共享业务定义.md)
- [小程序端 API 契约](miniprogram/docs/小程序端API.md)

新增需求、方案、开发顺序与验收标准统一维护在上述需求入口；合作车辆、商城及统一验收单见其第9章。当前实现与接口事实仍分别由现状及契约文档维护。

## 当前验证基线

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
npm run build --prefix admin-console
```

`daodao_dev` 是唯一长期保留的项目开发库，供日常开发和受控人工验收使用；纯单元测试、静态和只读检查不需要另建库。写入型自动测试由仓库编排器每次创建并回收 `daodao_test_run_*` 临时库，不得迁移、播种或改写 `daodao_dev`；HTTP 写入前须核对测试后端数据库身份。连接不明或身份不符时停止测试，不切换到开发库兜底。具体入口和异常恢复见[本地环境与验证](docs/development-environment.md)。HBuilderX、微信开发者工具、真机和生产第三方验收需独立记录。

支付接口与能力边界见[跨端契约现状](docs/contract-sync.md#正式小程序支付接入2026-09-17)；商户配置、Docker 复现和真实渠道验收见[正式支付准备清单](docs/小程序正式支付准备清单.md)。代码对接不等于真实商户联调完成。
