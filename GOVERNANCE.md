# Governance

## Roles

- **Lead maintainer:** Leonardo Poza. Has the final say and publishes releases.
- **Maintainers:** can review and merge PRs. Anyone who has made several quality contributions and wants the role is invited.
- **Contributors:** anyone who opens issues or PRs or takes part in RFCs.

## How decisions are made

- **Code changes** (fixes, ecosystems, informational checks): a PR reviewed by a maintainer with green CI is enough.
- **Score changes** (weights, scoring checks, traffic-light levels): an RFC in `docs/rfcs/`, at least 14 days of comments and a maintainer's approval. They create a new version of the spec.
- We look for consensus. If there is none, the lead maintainer decides and explains why in the RFC.

## Non-negotiable principles

- The analysis is local, read-only and offline.
- No telemetry.
- The score does not reward using AI, only what helps the agent work well.
