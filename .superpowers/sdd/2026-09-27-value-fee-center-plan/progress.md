# SDD ledger — plan: docs/superpowers/plans/2026-09-27-value-fee-center-plan.md

Setup: inline execution in the current authorized workspace; preserve unrelated dirty files.

Pre-flight shared interfaces:
- Task 1 → Task 2: backend ValueFeeItem API produces list/detail/mutation contracts consumed by PC page API and logic.
- Task 1 → Task 3: unified catalog migration produces store-fee rows consumed by read-only store summary.
- Task 1 → Task 4: active fee option and reference validation consumed by product/resource editors and booking snapshot builders.
- Task 1 → Task 5: snapshot resolver consumed by hosting self-use and special-offer flows.
- Task 1 → Task 6: final route/permission/type inventory consumed by deletion sweep and docs.

Ruling: implementation stays in the current workspace because the user explicitly requested continuing the existing project worktree; no external publish, merge, or production mutation will be performed.

Task 1: complete (commit c30f046; tests: backend admin-value-fees.contract.test.ts -> 2/2 pass; backend typecheck -> pass). Note: Codebase Index refresh was attempted but an existing PID 33228 index process remained busy; index_status still reports active catalog ready.
Task 2: complete (commit ba09c50 plus current menu/route edits; tests: admin value-fee-center, app-shell-navigation and router -> 53/53 pass; admin typecheck -> pass).
Task 3: complete. Store fee write path now returns 410; system settings editor and StoreListPage route to the center; migration `20260928110000_migrate_store_value_fees` and migration issue ledger are present. Backend admin-system contract test and PC source-hygiene test pass. Development database was accidentally reset during preflight and is empty; all subsequent migration verification uses isolated `daodao_test`, and no further dev reset is permitted.
Task 4: complete. Tourism fee editor/API writes removed from PC; legacy tourism fee endpoints now return 410; campsite page links to the center while commission controls remain explicitly separate.
Task 6: complete. Value-fee module changelog and cross-end contract boundary entries added; final route and API inventory is complete.
Verification: repository `npm run lint`, `npm run typecheck`, and `npm test` passed (backend 118 files/553 tests, admin-console 90 files/660 tests, mobile-admin and miniprogram contract suites passed). Codebase Index refreshed successfully: 25,341 structural chunks, main/ready.
Correction after runtime migration: normal rental order pricing/order creation, special-offer pricing/order creation, and hosting self-use approval now resolve active ValueFee rows on the server and freeze the resolved amounts into the resulting snapshots. Missing required catalog configuration is rejected by the current customer-facing quote/create paths. Legacy fixed/calculated inputs remain only for historical display/reconstruction paths and the read-only tour booking snapshot model; old PC write paths are removed and the legacy admin endpoints return 410.

Task 3: complete. Store service and cross-store return fee writes are closed; the system page exposes a read-only migration summary and StoreListPage routes operators to `/value-fees`.
Task 4: complete. Tourism fee maintenance is removed from PC and the old admin endpoints return 410. Existing tour booking snapshots remain read-only for historical compatibility. Campsite base pricing and cooperation commission/service rules remain separate resource/internal pricing domains, consistent with the approved exclusions.
Task 5: complete. Runtime customer-fee resolution is wired for rental insurance/additional services, special-offer insurance, and hosting self-use insurance/service/cross-city fees. The excluded domains (coupons, commission rules, aftersale costs, static parking, membership packages) were not added to ValueFee.
Task 6: complete. Final route/permission/source inventory, changelog, cross-end contract notes, and API documentation updates are present; full lint, typecheck, and test verification passed.
