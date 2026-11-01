---
name: daodaorv-acceptance
description: Run a targeted, evidence-based acceptance check for a daodaorv business flow across the affected API, web client, mini-program contract, and isolated MySQL test data. Use only when the user asks for real acceptance, cross-end verification, or regression evidence; do not use for read-only code inspection or a pure unit-test task.
---

# daodaorv Acceptance

Use this skill for a concrete business flow with a defined expected result.

## Workflow

1. Identify the affected endpoints, clients, contracts, roles, state transitions, and rollback boundary.
2. Inspect only the relevant project documentation and existing test/data orchestration.
3. Use the repository's existing scripts. Prefer `npm run check:reception` for reception-related flows, `npm run verify:acceptance:wechat` for isolated WeChat acceptance, and `npm run check:full` only when the requested scope is repository-wide.
4. For write-capable tests, use a fresh `daodao_test_run_*` database through the repository orchestrator. Never seed, reset, migrate, or write to `daodao_dev`.
5. Before HTTP writes, verify `/ready/identity` points to the intended temporary database. If identity, connectivity, or cleanup cannot be verified, stop and report the failed gate.
6. Verify observable business assertions through the real API, browser, or client entry point. Use read-only database and log checks as evidence, not as a substitute for the business contract.
7. Report commands, exit codes, screenshots or logs where available, database identity, cleanup result, failures, and untested boundaries.

## Scope

Do not expand a single-flow acceptance into unrelated endpoints or all four clients. Add another client only when the requirement or shared contract makes it relevant.
