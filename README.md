# agentlight

[![npm](https://img.shields.io/npm/v/agentlight)](https://www.npmjs.com/package/agentlight) [![CI](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-C6F432)](LICENSE)

**Is your repo well set up for AI coding agents?** agentlight scores it from 0 to 100, tells you exactly what to fix first, and lets your own agent apply the fixes.

It runs entirely on your machine: it reads files and the git history, never runs your code and never uses the network.

## Why

Coding agents (Claude Code, Cursor, Codex, Copilot, Gemini CLI...) work as well as the repo lets them. Most repos now have an `AGENTS.md` or a `CLAUDE.md`, but nobody knows whether it helps:

- Instructions go stale: they mention scripts, paths or tools that no longer exist, and the agent follows them anyway.
- Generic advice ("write clean code", "follow best practices") takes up context and changes nothing.
- Without a single command to verify its work, the agent cannot tell whether it broke something.
- Without permissions or hooks, nothing stops it from running a deploy or reading `.env`.

agentlight checks all of this and turns it into a score and a prioritised fix plan.

## Quick start

### Ask your agent

Paste this into your coding agent, from inside the repo you want to check:

> Read https://raw.githubusercontent.com/leonardopoza/agentlight/main/site/start.md and audit the AI setup of this repo.

The agent runs agentlight, summarises the score and the main problems, proposes each fix and waits for your approval before editing anything, measures again to show the before and after and, if you want, creates your wrapped card.

### Or run it yourself

You need Node.js 20 or later. From the root of any git repo:

```bash
npx -y agentlight analyze
```

## What you get

A score, a level, the result of every check and a fix plan sorted by effort and by the points each fix adds. For example:

```
# agentlight: 67/100 · Agent-friendly

## By category
- Instructions: presence and coverage: 18/20
- Up-to-date instructions: 20/25
- Instruction quality: 15/15
- The agent can check its work: 0/15
- Agent tooling: 4/10
- Context and noise: 8/8
- Safety and permissions: 3/7

## Fix plan (from 67 to 100 if you apply everything)

### Quick (under 15 minutes)
1. +7 · `verify-command` Create a "check" script that chains lint, typecheck and tests and document it in the instructions.
2. +6 · `agent-hooks` Add a PostToolUse hook for Edit/Write in .claude/settings.json that runs the formatter or the linter on the modified file.
3. +5 · `single-test-documented` Add to the instructions how to run a specific test.
...
```

Every check explains why it matters for an agent and, when it does not pass, gives a concrete fix that names the commands, paths or files involved.

## What it checks

21 checks in seven categories, worth 100 points in total:

| Category | Points | What it looks at |
|---|---|---|
| Instructions: presence and coverage | 20 | There is an `AGENTS.md`, `CLAUDE.md` or Cursor/Copilot rules file, and it covers commands, a project map, conventions, what not to touch and how to validate a change. Monorepos get per-package instructions. |
| Up-to-date instructions | 25 | The commands, paths and technologies the instructions mention really exist in the repo, and the instructions have not fallen behind the code. |
| Instruction quality | 15 | Reasonable size, concrete rather than generic, and one source of truth shared by every tool instead of copies that diverge. |
| The agent can check its work | 15 | A single command that runs lint, types and tests, documented; how to run a single test; hooks that validate after every edit. |
| Agent tooling | 10 | Project-specific commands or skills, documented MCP servers, and personal settings kept out of the repo. |
| Context and noise | 8 | No committed builds or huge files, and data or fixtures excluded from the agent. |
| Safety and permissions | 7 | Agent permissions configured, dangerous scripts (deploys, resets) flagged, and no secrets in agent configuration. |

Checks that do not apply to a repo (for example, monorepo checks in a single-package repo) are left out, and the rest keep their relative weight. Instructions written in English or Spanish are both recognised.

**Levels:** 0–39 Hostile to agents · 40–59 Works with help · 60–79 Agent-friendly · 80–100 agentlight.

agentlight also reports the share of commits made with AI, for information only: using more AI never changes the score.

## The wrapped

A shareable card with your score and a few stats from your git history: your archetype, the share of AI commits, your favourite hour to commit, your biggest file and how many TODOs are left.

```bash
npx -y agentlight wrapped
```

![agentlight wrapped card for this repo](docs/images/wrapped-example.png)

It is generated locally and saved to your Downloads folder, so it can never end up committed by accident. After applying fixes, pass your previous score to show the jump:

```bash
npx -y agentlight wrapped --before 67
```

## Commands

Run them with `npx -y agentlight <command>`, or install the CLI once with `npm install -g agentlight` and use `agentlight <command>`.

```bash
agentlight analyze [repo] [--json]                    # score, details and fix plan
agentlight wrapped [repo] [--before N] [--out f.png]  # shareable card
```

| Option | What it does |
|---|---|
| `[repo]` | The repo to analyse. By default, the one in the current folder. |
| `--json` | Machine-readable output, for scripts or agents. |
| `--before N` | In `wrapped`: the score before your fixes, to show "from N to …". |
| `--out f.png` | In `wrapped`: where to save the image instead of Downloads. |

`[repo]` can be a path or just the repo's name, like `my-app`. A name is looked up under the current folder and then in the usual code folders in your home (`~/code`, `~/dev`, `~/Developer`, `~/projects`, `~/Projects`, `~/src`, `~/repos`, `~/workspace`, `~/work`, `~/git`, `~/GitHub`, `~/Documents`). If your repos live somewhere else, set `AGENTLIGHT_ROOTS` to those folders (separated by `:`) and only they will be searched.

## Use it as an MCP server

agentlight is also an MCP server, so agents can call it as a tool. With Claude Code:

```bash
claude mcp add agentlight -- npx -y agentlight mcp
```

With Claude Desktop, Cursor or VS Code, add it to their MCP configuration:

```json
{
  "mcpServers": {
    "agentlight": {
      "command": "npx",
      "args": ["-y", "agentlight", "mcp"]
    }
  }
}
```

To restrict which repos can be analysed, add folders after `mcp` (for example `"args": ["-y", "agentlight", "mcp", "/Users/you/code"]`).

| Tool | What it does |
|---|---|
| `analyze_repo` | Score, level, per-check details and fix plan. |
| `get_fix_plan` | Fixes sorted by effort and points, with the details needed to apply them. |
| `check_instructions` | Only the instructions: whether they exist, are up to date and are concrete. |
| `explain_check` | What a check measures and why it matters. Without arguments, lists them all. |
| `generate_wrapped` | Creates the wrapped card and returns it as an image. |

The `audit-ai-setup` prompt runs the whole flow: analyse, propose the quick fixes one by one with your approval, and show the before and after. The analysis tools are read-only: fixes are always applied by your own agent, after you approve them.

## Privacy and safety

- **Local and read-only.** It reads files and the git history. It never runs the repo's code, never writes to it and never uses the network. There is no telemetry.
- **Stays inside the repo.** Only git repositories are analysed, paths are resolved to their real location, symlinks are never followed out of the repo and files over 1 MB are skipped. The filesystem root and the whole home folder are never analysed.
- **Optional allow-list.** With `AGENTLIGHT_ROOTS` or folders passed to `agentlight mcp`, any repo outside them is rejected.
- **Secrets are never shown.** If it finds a key in agent configuration, it says which file it is in, never its value.

## Contributing

agentlight is open source and built in the open.

```bash
git clone https://github.com/leonardopoza/agentlight.git
cd agentlight
npm ci
npm run check                 # typecheck + all tests
node dist/cli.js analyze .    # agentlight scores its own repo
```

- How to set up the project and open a PR: [CONTRIBUTING.md](CONTRIBUTING.md).
- The principles behind the score: [docs/SPEC.md](docs/SPEC.md). Changes to the score go through an [RFC](docs/rfcs/README.md).
- Who decides and how: [GOVERNANCE.md](GOVERNANCE.md) · Security: [SECURITY.md](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
