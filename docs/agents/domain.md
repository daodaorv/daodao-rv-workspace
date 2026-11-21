# Domain Docs

Engineering skills should consume this repository's domain documentation as follows.

## Before exploring

- Read `GLOSSARY.md` at the repository root when it exists.
- Read `docs/adr/` decisions that touch the area under investigation.
- If these files do not exist, proceed silently. Do not create them upfront.

## Layout

This is a single-context repository. Domain documents belong at:

```text
/
├── GLOSSARY.md
├── docs/adr/
└── src/
```

The `/domain-modeling` skill creates `GLOSSARY.md` and ADRs lazily when terminology or architectural decisions are actually resolved.

## Vocabulary and conflicts

Use glossary terms in issue titles, proposals, hypotheses, and test names. If a required concept is not defined, treat that as a domain-modeling gap rather than inventing a synonym. If new work conflicts with an existing ADR, surface the conflict explicitly instead of silently overriding it.
