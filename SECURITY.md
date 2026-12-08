# Security

agentlight reads other people's repos on the user's machine, so we take seriously any flaw that allows:

- reading or writing outside the analysed repo (symlinks, paths, huge files),
- running code from the analysed repo,
- making network calls without `publish --confirm`,
- leaking code, paths, file names or secrets in the publish payload or in the wrapped.

## How to report

**Do not open a public issue.** Use [GitHub's private reporting](https://github.com/leonardopoza/agentlight/security/advisories/new).

We answer within 72 hours and keep you updated until there is a fix. If you like, we credit you in the release notes.

## Supported versions

Only the latest published version receives security fixes.
