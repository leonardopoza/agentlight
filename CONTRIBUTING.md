# Contributing

Thanks for lending a hand. Issues and PRs are welcome in English or Spanish.

## Ways to help

- **Try the beta** and tell us which score feels unfair: *Unfair score / false positive* template.
- **Report bugs**: *Bug* template.
- **Propose checks**: *Check proposal* template. If it changes weights or the score, it goes through an [RFC](docs/rfcs/README.md).
- **Code**: issues labelled `good first issue` are a good place to start (for example, support for a new ecosystem).

## Setting up the project

You need git and Node.js 22.12 or later to develop (the test runner needs it). agentlight itself runs on Node.js 20 or later, and CI checks both.

```bash
git clone https://github.com/leonardopoza/agentlight.git
cd agentlight
npm ci
npm run check        # typecheck + lint + tests; must pass before you open the PR
node dist/cli.js analyze .
```

`AGENTS.md` explains the code structure; if you work with an agent, it will read it.

## Project rules

- **Read-only and offline.** The analysis does not run the repo's code, does not read outside it and does not use the network, with no exceptions.
- **One check = one PR** with three tests: passes, fails and not applicable.
- **The score is versioned with the package.** Changing weights or checks creates a new minor version (before 1.0) and is listed in the [changelog](CHANGELOG.md); larger changes go through an RFC.
- **From 1.0, new checks start as informational** (they do not score) until they are validated against real repos.

## Workflow

1. Open an issue or comment on an existing one before a large change.
2. Fork, create a branch and open the PR against `main`.
3. CI must be green. A maintainer reviews and merges.

By contributing you agree that your contribution is published under the [Apache-2.0](LICENSE) license and that you follow the [code of conduct](CODE_OF_CONDUCT.md).
