# AGENTS.md

本工作区是 `miniprogram`、`backend`、`admin-console`、`mobile-admin` 四端同步开发仓库。

所有 AI 编码工具接手前先读：

- `E:\daodaorv\docs\AI协作接手指南-Claude-Code.md`
- `E:\daodaorv\CLAUDE.md`
- `E:\daodaorv\docs\contract-sync.md`
- `E:\daodaorv\跨端共享业务定义.md`
- `E:\daodaorv\miniprogram\docs\小程序端API.md`

核心执行纪律：

- 小程序端是当前真实业务锚点，字段、状态、接口契约优先对齐小程序现状。
- 不要长期停留在 mock、页面壳或占位接口；节点完成必须有真实 backend 接口、相关前端接入、自动化测试、Docker/本地可复现能力和文档同步。
- 每个新节点先在 `.omx\plans` 写入 `prd-*.md` 与 `test-spec-*.md`，再按红灯、实现、绿灯、真实 smoke、`docs\contract-sync.md` 同步推进。
- 默认验证闸门是根目录 `npm run lint`、`npm run typecheck`、`npm test`；小改动至少跑 targeted test 与所属端测试。
- 不要把 backend Docker 默认 base image 改回公共 `node:24-alpine`；当前默认应通过 `BACKEND_BASE_IMAGE=daodao-backend-base:24-alpine` 使用本地 alias。

如果本文件与 `docs\AI协作接手指南-Claude-Code.md` 信息不一致，以接手指南和最新 `docs\contract-sync.md` 为准，并同步修正文档。
