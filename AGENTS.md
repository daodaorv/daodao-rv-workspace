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

Default verification before claiming completion:

```powershell
cd E:\codex-xm\daodaorv
npm run lint
npm run typecheck
npm test
```

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.
