# Contribution ledger

The owner keeps this record and updates it at each sprint close (#44). Every entry comes from Git and GitHub records. Commits are deduplicated by SHA. Historical entries never change.

## Historical era (baseline)

Source: `contribution-baseline.json`, the 25 commits reachable from the five original branches at publication.

| Contributor (Git identity) | Non-merge commits | Merge commits | Period |
| --- | ---: | ---: | --- |
| flienschyF | 23 | 2 | 2026-11-02 to 2026-11-05 |

All 25 commits remain reachable from `main` with their original SHAs, authors and timestamps.

## Collaborative era

### Publication bootstrap (2026-11-05 to 2026-11-06)

| Item | Type | Author | Notes |
| --- | --- | --- | --- |
| `146d3ea`, `b6a3914`, `fd3d2fc` | Commits (C1-C3) | flienschyF | Credential ignores, secret scanner, R2 drafts, collaboration docs. Prepared with AI assistance (Codex, Claude Code) and committed under the owner's identity. |
| PR #1 (`d04d700`) | Merged PR | flienschyF | Brought the integrated history onto `main` |
| `f3688a9` | Commit | flienschyF | API connection hardening port. Trailer: Co-Authored-By Claude. |
| PR #2 (`677fbac`) | Merged PR | flienschyF | Merged the API hardening port |
| Issues #3-#45 | Issues created | flienschyF | Initial backlog. No assignees yet. |

### Sprint template

Copy this block for each sprint.

```
### Sprint <n> (<start> to <end>, UTC)

| Contributor | Commits (new SHAs) | PRs merged | Reviews submitted | Issues closed as assignee |
| --- | ---: | ---: | ---: | ---: |
| <github-login> | | | | |

Notes: links to the merged PRs and closed issues; AI-assisted work disclosed in PRs.
```
