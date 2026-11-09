# Issue tracker: GitHub

Issues and specs for this repo live as GitHub Issues in `daodaorv/daodao-rv-workspace`. Use the `gh` CLI for issue operations.

## Conventions

- Create an issue with `gh issue create --title "..." --body "..."`.
- Read an issue with `gh issue view <number> --json number,title,body,labels,comments`.
- List issues with `gh issue list --state open` and apply appropriate label/state filters.
- Apply or remove labels with `gh issue edit <number> --add-label "..."` or `--remove-label "..."`.
- Comment with `gh issue comment <number> --body "..."`.
- Close only after recording the resolution with a comment.

## Pull requests as a triage surface

PRs are not a request surface for triage. Use GitHub Issues for requests and specifications.

## Skill mapping

When a skill says to publish to the issue tracker, create a GitHub issue in this repository. When it says to fetch a ticket, read the corresponding GitHub issue.
