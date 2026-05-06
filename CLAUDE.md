# CLAUDE.md

This workspace is an active four-end implementation repository, not a documentation-only repo.

Before making changes, read:

- `E:\daodaorv\docs\AI协作接手指南-Claude-Code.md`
- `E:\daodaorv\docs\contract-sync.md`
- `E:\daodaorv\跨端共享业务定义.md`
- `E:\daodaorv\miniprogram\docs\小程序端API.md`

Core rule:

- The WeChat mini-program is the business anchor.
- Keep backend, admin-console, mobile-admin, and miniprogram contracts synchronized.
- Every completed node must have real backend integration, relevant frontend integration, automated tests, Docker/local reproducibility where applicable, and documentation updates.

Default verification before claiming completion:

```powershell
cd E:\daodaorv
npm run lint
npm run typecheck
npm test
```

Do not reintroduce the old public `node:24-alpine` Docker default. The backend build uses the local alias configured through `BACKEND_BASE_IMAGE`.
