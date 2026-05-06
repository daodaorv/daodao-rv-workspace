# Local Development Environment

See [local-dev.md](/E:/daodaorv/docs/local-dev.md) for the current executable workflow.

## Current workspace shape

- `backend`: runnable Fastify + Prisma service with Docker-backed PostgreSQL
- `miniprogram`: runnable uni-app mini-program project with real API contract/smoke coverage
- `admin-console`: runnable Vue 3 + Vite management console
- `mobile-admin`: runnable uni-app mobile admin project

Root remains a coordination workspace rather than a single git monorepo root.

## Verified entry points

- `npm run doctor`
- `npm run test:contract`
- `npm run test:smoke`
- `npm test`

## Notes

- `docker compose ps` may warn inside restricted execution contexts even when Docker works in the interactive shell.
- Device-level validation still depends on HBuilderX and WeChat DevTools.
