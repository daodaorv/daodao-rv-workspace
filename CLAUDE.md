# CLAUDE.md

This workspace is an active four-end implementation repository, not a documentation-only repo.

Before making changes, read these paths relative to the current repository root (`git rev-parse --show-toplevel`):

- `README.md`
- `docs/文档索引.md`
- `docs/项目现状总览.md`
- `docs/contract-sync.md`
- `docs/Codex项目协作手册.md`
- `跨端共享业务定义.md`
- `miniprogram/docs/小程序端API.md`
- `docs/development-environment.md`

Core rule:

- The WeChat mini-program is the business anchor.
- Keep backend, admin-console, mobile-admin, and miniprogram contracts synchronized.
- Every completed node must have real backend integration, relevant frontend integration, automated tests, Docker/local reproducibility where applicable, and documentation updates.
- This repo keeps result docs only; temporary planning notes should be collapsed back into the retained result-doc set before completion.
- Do not overwrite unrelated dirty files. This workspace often contains large in-progress cross-end changes.
- User-facing, operator-facing, and field-worker-facing UI copy must stay in Chinese.

Default verification before claiming completion:

```powershell
Set-Location -LiteralPath (git rev-parse --show-toplevel)
npm run lint
npm run typecheck
```

`npm test` is the full verification gate. Before running it, confirm `TEST_DATABASE_URL` and the HTTP test backend both target the same isolated `*_test` database; never run write-capable contract tests against the development backend. If isolation is unavailable, report the unrun gate.

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Use `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. See `docs/agents/domain.md`.
