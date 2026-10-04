# SDD ledger — plan: docs/superpowers/plans/2026-10-03-rental-order-inventory-payment-decoupling.md

Pre-flight: Task 1 produces inventory decision, price version, payment reconciliation, and deadline contracts consumed by Tasks 2–8; Task 2 produces cancellation/vehicle-lock behavior consumed by Tasks 3, 5, 7; Task 3 produces payment reconciliation consumed by Task 4; Task 4 produces pricing/settlement API consumed by Tasks 5–6.

Ruling: Implementation remains on the existing isolated `codex/issue-11-vehicle-description` branch — the user requested full delivery and this branch is not main; no push, merge, issue creation, or external publish is performed.

Ruling: The plan's `Spec` is the confirmed user requirements in the conversation plus current repository contracts; no separate spec file exists, so current code and those confirmed rules are authoritative.
