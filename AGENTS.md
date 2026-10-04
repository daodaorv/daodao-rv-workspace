# AGENTS.md

This workspace is an active four-end implementation repository, not a documentation-only repo.

Before making changes, read:

- `E:\codex-xm\daodaorv\README.md`
- `E:\codex-xm\daodaorv\docs\文档索引.md`
- `E:\codex-xm\daodaorv\docs\项目现状总览.md`
- `E:\codex-xm\daodaorv\docs\contract-sync.md`
- `E:\codex-xm\daodaorv\docs\Codex项目协作手册.md`
- `E:\codex-xm\daodaorv\跨端共享业务定义.md`
- `E:\codex-xm\daodaorv\miniprogram\docs\小程序端API.md`
- `E:\codex-xm\daodaorv\docs\development-environment.md`

Core rule:

- The WeChat mini-program is the business anchor.
- Keep backend, admin-console, mobile-admin, and miniprogram contracts synchronized.
- Every completed node must have real backend integration, relevant frontend integration, automated tests, Docker/local reproducibility where applicable, and documentation updates.
- Every documentation update must add or update a concrete feature/module-level version record at `docs/modules/<module>/CHANGELOG.md`. One delivery batch may use one entry, but it must name the version, date, changed documents, code/schema/API changes, verification evidence, compatibility boundaries, and rollback notes.
- This repo keeps result docs only; temporary planning notes should be collapsed back into the retained result-doc set before completion.
- Do not overwrite unrelated dirty files. This workspace often contains large in-progress cross-end changes.
- User-facing, operator-facing, and field-worker-facing UI copy must stay in Chinese.

## 未正式运营阶段的直接调整原则

- 当前项目尚未正式投入运营。对尚未形成真实线上数据、外部消费者或正式运营依赖的旧接口、旧路由、旧字段、旧表结构、旧迁移逻辑和旧代码，最新需求确定后应直接删除或改写；不得为了“兼容”继续堆叠补丁、别名、废弃入口、双写、隐式回退或长期保留未使用接口。
- 删除前必须核对四端调用方、共享类型、API 文档、测试、seed/fixture、数据库迁移和权限配置；确认引用已同步移除后，一次性更新代码、数据库 schema/migration、测试和结果文档。数据库修改不得只改 schema 而遗留旧迁移、旧字段或旧数据写入路径。
- 只有在存在真实线上数据、已知外部调用方、第三方回调、不可回滚的正式运营记录，或用户明确要求保留兼容时，才允许增加兼容层；此时必须写明保留原因、截止条件、清理版本和验证边界，不得把临时过渡当成长期契约。
- “兼容历史数据”不等于“保留旧实现”：确需保留的数据应通过一次性迁移或明确的数据转换处理，业务代码和新契约仍以最新需求为准。无法证明存在真实依赖的旧实现按无依赖处理，优先删除而不是继续兜底。
- 本规则不授权发布、删除生产数据或执行不可逆外部操作；涉及真实线上环境时，必须先单独确认数据、回滚和发布边界。

Default verification before claiming completion:

```powershell
cd E:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm test
```

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.

## 项目级开发入口（所有窗口生效）

本项目由 Codex 直接负责需求分析、方案制定、代码修改、测试和本地验收。新需求先核对项目文档、四端契约、代码调用关系、未提交修改和验证方式，再向用户说明范围、排除项和验收标准；用户审核方案后进入开发。推送、合并、生产发布等外部操作仍需用户明确授权。

小程序端和移动管理端的 H5、微信、支付宝产物由 HBuilderX 根据当前源码生成；本地自动刷新范围只包括 PC 管理端、后端和本地数据库。
