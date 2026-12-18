# 众筹模块变更记录

## 2026-12-18 · v2026.12.18-crowdfunding-drift

- 本次更新 `docs/modules/crowdfunding/CHANGELOG.md`。保留下方六表删除迁移，移除 MySQL 漂移门禁对六表和出站外键的临时豁免。回归测试覆盖单独删表、单独删外键和两者同时出现的差异。四端入口、API 与 Prisma 模型不变。
- MySQL 8.4 隔离库从零部署 87 条迁移，二次部署台账不变，`node scripts/verify-w0-migrations.mjs` 通过。另一隔离库从主线 86 条迁移升级，仅减少下列六表，其余 217 张表的 `SHOW CREATE TABLE` 结果逐一相同。两个库均已确认清理。
- 本次未连接开发库或生产库。删表会丢失表内数据，持久库执行前须另行授权并备份。已执行时须从对应备份恢复结构和数据并核对迁移台账，回退代码无法恢复数据。

## 2026-12-15 · v2026.12.15-crowdfunding-table-retirement

- 数据库迁移 `20261215220000_drop_retired_crowdfunding_tables` 按依赖顺序删除 `CrowdfundingIncomeWithdrawal`、`CrowdfundingIncomeRecord`、`CrowdfundingShareListing`、`CrowdfundingSubscription`、`CrowdfundingProject`、`CrowdfundingModel`。`DROP TABLE IF EXISTS` 允许目标表已缺失。历史 MySQL 基线及回退 SQL 保留原文。
- PC 实库 smoke 脚本移除已下线众筹接口的创建、审核、断言及清理逻辑。现行接口行为继续由小程序众筹入口 404 契约回归覆盖。本次结果记录位于 `docs/modules/crowdfunding/CHANGELOG.md`。
- `npm run lint`、`npm run typecheck`、`npm run build --prefix admin-console`、`npm test` 和 PC smoke 门禁测试均通过。隔离 MySQL 临时库执行全部 86 条迁移，复跑本迁移 SQL 成功，临时库已清理。迁移前后只减少六张目标表，其他表的 MySQL 原生结构导出 SHA-256 一致。
- `daodao_dev` 写入前确认六表均为零行、13 条相关外键均由目标表持有，且唯一待执行迁移为本条。备份六表结构后执行迁移，完整表清单从 223 张变为 217 张，其余 217 张表的结构导出 SHA-256 一致。既有的范围外 Prisma 差异继续留待独立处理。
- 回滚须先审查迁移台账，再使用本机忽略目录 `backend/storage/db-backups` 中 `daodao_dev-crowdfunding-schema-before-20261215-221005.sql` 恢复空表及原外键，并通过后续受控迁移同步台账。执行边界为本机开发库与隔离测试库。
