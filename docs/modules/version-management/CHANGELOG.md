## 2026-11-29 · v2026.11.29-w0-quality-gates

- 更新发布流程验证步骤及 `docs/development-environment.md`。验证使用独立的 MySQL 服务和临时测试库。仍依赖 PostgreSQL 备份的远程发布流程会在 SSH 前拦截 MySQL 制品。
- 工作流 YAML 可解析并核对步骤顺序。发布恢复测试 4 项和微信 Nginx 路由测试 1 项通过。生产工作流执行及数据库切换需单独验证。本批业务 API 与数据库结构沿用原版。
- 回滚至基线工作流可撤销本次验证调整，恢复旧工作流对 PostgreSQL 的依赖。

# 版本管理变更记录

## V1.0.0（2026-10-03）

- 版本：统一产品版本 `1.0.0`，用户界面显示 `1.0`。
- 文档：新增统一版本管理记录。
- 代码：新增仓库根目录 `VERSION`；PC 管理端、移动管理端、小程序同步版本展示；三端包配置统一为 `1.0.0`。
- 发布：保留各站点 `version.txt` 的 Git SHA 校验，并额外输出 `product-version.txt` 与 PC `release-info.json`。
- 验证：待本次代码变更完成后执行根级 lint、typecheck、test 与构建检查。
- 兼容边界：不改变既有 Git SHA 发布校验；版本升级需先修改 `VERSION`，再同步三端包配置与展示常量。
- 回滚：恢复 `VERSION`、三端版本配置及本记录到上一提交即可。
