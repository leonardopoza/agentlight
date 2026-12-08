# Changelog

All notable changes to agentlight are listed here. The project follows [semantic versioning](https://semver.org/); while it is below 1.0, a minor version may change the score or the output.

## 0.4.0 · 2026-12-09

This version changes the score of most repos: verification and safety weigh more, and instructions alone weigh less.

### Scoring

- New weights. The agent can check its work: 15 → **25**. Safety and permissions: 7 → **12**. Instructions: presence and coverage 20 → 15, up-to-date 25 → 20 and quality 15 → 10. Agent tooling (10) and context and noise (8) stay the same.
- Four new checks, for 25 in total:
  - **CI verifies every pull request** (`ci-verifies`): CI runs the tests or the verification command on every PR.
  - **Linter and type checking configured** (`fast-feedback`): feedback for the agent in seconds.
  - **Reproducible environment for cloud agents** (`cloud-agent-env`): a devcontainer, Copilot setup steps or similar, plus an `.env.example`.
  - **Environment files kept away from git and the agent** (`secrets-protected`): `.env` in `.gitignore` and blocked for the agent.
- Permissions now cover Codex (`.codex/config.toml`), Cursor (`.cursor/cli.json`) and Gemini CLI (`.gemini/settings.json`), not only Claude Code.
- Project-specific tooling also recognises Copilot custom agents (`.github/agents/`) and Gemini CLI commands (`.gemini/commands/`).
- "Personal settings kept out of the repo" moves from agent tooling to safety.

### Docs

- `docs/SPEC.md` is rewritten to describe exactly what the engine measures: 7 areas, 25 checks, their thresholds and the report format.
- The README and the agent instructions reflect the new checks.

### Development

- Developing agentlight needs Node.js 22.12 or later (Vitest 5). agentlight itself still runs on Node.js 20, and CI checks it.
- agentlight now lints itself with Biome (`npm run lint`, part of `npm run check`) and ships a devcontainer and an `.env.example`, so it passes its own new checks.

## 0.3.1 · 2026-12-08

### Removed

- The `publish` command, the `publish_score` MCP tool and the test ranking server. There is no public ranking, so agents no longer offer to publish the score.
- agentlight now never uses the network, with no exceptions: everything stays on your machine.

## 0.3.0 · 2026-12-08

### Wrapped

- New card design: a traffic light with the repo's level lit, a big score in the colour of its level and a "+N from M" pill when `--before` is given.
- Four numbers that say something about the repo replace the old stats (favourite hour, biggest file, TODOs): **checks passing**, **broken references** in the instructions, **points within reach** with the quick fixes, and the share of commits **written with AI**.
- One colour per level: lime from 80, amber from 60, orange from 40 and red below 40.
- The footer suggests the next fix to apply.
- Faster: the card is built from the analysis alone, without reading the git history or the files again.

### Agent instructions

- `start.md` and `SKILL.md` define a fixed report format, so every run shows the same four sections: summary, corrections, proposals and advice.

### Docs

- The README was rewritten: what agentlight is for, a quick start, how it works, what it checks, the wrapped, commands and the MCP server.

### Fixes and maintenance

- `dist/cli.js` stays executable after a clean build.
- Dependencies updated: Vitest 5, Vite 8 and `@types/node` 26, plus newer GitHub Actions.

## 0.2.0 · 2026-12-08

First public release: `analyze`, `wrapped` and the MCP server, with 21 checks in 7 categories.
