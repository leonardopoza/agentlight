# agentlight

[![npm](https://img.shields.io/npm/v/agentlight)](https://www.npmjs.com/package/agentlight) [![CI](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-C6F432)](LICENSE) [![spec 2027.1](https://img.shields.io/badge/spec-2027.1-C6F432)](docs/SPEC.md)

**Is your repo well set up for AI coding agents?** agentlight scores it from 0 to 100 and tells you what to fix first.

The easiest way to use it is to paste this sentence into your agent (Claude Code, Cursor, Codex, Copilot, Gemini CLI...):

> Read https://raw.githubusercontent.com/leonardopoza/agentlight/main/site/start.md and audit the AI setup of this repo.

The agent analyses the repo, proposes the fixes one by one, measures again and, if you want, creates your wrapped to share.

> **No telemetry.** Everything is analysed on your machine: it reads files and the git history, runs no code and uses no network. The only thing that leaves is `publish --confirm`, and only if you ask for it.

## What it measures

| Category | Weight | Examples |
|---|---|---|
| Instructions: presence and coverage | 20 | There is an AGENTS.md/CLAUDE.md; it covers commands, map, conventions, boundaries and validation |
| Up-to-date instructions | 25 | The commands, paths and technologies mentioned really exist; they have not gone stale |
| Instruction quality | 15 | Reasonable size; concrete, not generic; a single source of truth across tools |
| The agent can check its work | 15 | A single verification command; how to run a single test; hooks |
| Agent tooling | 10 | Project-specific commands or skills; documented MCP; personal settings kept out of the repo |
| Context and noise | 8 | No committed builds or huge files; fixtures excluded |
| Safety and permissions | 7 | Agent permissions; dangerous scripts flagged; no secrets in the configuration |

It also reports (without scoring it) the percentage of commits made with AI.

**Levels:** 0–39 Hostile to agents · 40–59 Works with help · 60–79 Agent-friendly · 80–100 agentlight.

## Commands

Run any command with `npx -y agentlight <command>` (Node.js 20 or later), or install it once with `npm install -g agentlight`.

Without `[repo]` the repo in the current folder is used. You can also pass a path or just the repo name, like `argus`: it is looked up under the current folder and then in the usual code folders in your home (`~/code`, `~/dev`, `~/Developer`, `~/projects`, `~/Projects`, `~/src`, `~/repos`, `~/workspace`, `~/work`, `~/git`, `~/GitHub`, `~/Documents`). If your repos live somewhere else, set `AGENTLIGHT_ROOTS` to those folders (separated by `:`) and only they will be searched.

```bash
agentlight analyze [repo] [--json]                    # score, details and fix plan
agentlight wrapped [repo] [--before N] [--out f.png]  # shareable card (saved to Downloads)
agentlight publish [repo] [--anonymous]               # preview of what would be published
agentlight publish [repo] --confirm                   # sends it to the ranking
agentlight repos [folders...]                         # lists the git repos in those folders
agentlight mcp [allowed folders...]                   # MCP server
```

## Try it locally

You need Node.js 20 or later.

```bash
npm install
npm run build
npm test        # 55 tests, including a real e2e of the MCP server
npm link        # makes the agentlight command available in your terminal
```

### With the sentence (how people will use it)

Until `start.md` is published at a URL, point to your local copy. Open your agent inside a repo and ask:

> Read /path/to/agentlight/site/start.md and audit the AI setup of this repo.

### Test publishing with a fake ranking

```bash
node scripts/mock-ranking.mjs                                   # terminal 1: http://localhost:8787
AGENTLIGHT_API=http://localhost:8787 agentlight publish --confirm   # terminal 2, inside a repo
```

Publishing under the repo name needs a GitHub token (`gh auth login` or `GITHUB_TOKEN`); with `--anonymous` it does not. Without `AGENTLIGHT_API`, `--confirm` sends nothing and saves what would have been sent to a file.

### As an MCP server

With the MCP Inspector:

```bash
npm run inspect
```

With Claude Code:

```bash
claude mcp add agentlight -- agentlight mcp ~/code
```

The last argument (`~/code`) is optional: if you set it, only repos inside that folder can be analysed. With Claude Desktop, Cursor or VS Code, add this to their MCP server configuration:

```json
{
  "mcpServers": {
    "agentlight": {
      "command": "/full/path/to/node",
      "args": ["/absolute/path/to/agentlight/dist/cli.js", "mcp", "/Users/your-user/code"]
    }
  }
}
```

## MCP tools

| Tool | What it does |
|---|---|
| `analyze_repo` | Score, level, per-check details and fix plan (`format: "json"` for data) |
| `get_fix_plan` | Fixes prioritised by effort and points, with the details needed to apply them |
| `check_instructions` | Only the instructions: whether they exist, are up to date and are concrete |
| `explain_check` | What a check measures and why it matters (without arguments, lists them all) |
| `list_repos` | Available repos in the allowed folders, to ask for them by name |
| `generate_wrapped` | Creates the card locally and returns it as an image |
| `publish_score` | Preview of the publication; only sends with `confirm: true` after an explicit yes |

Prompt: `audit-ai-setup` analyses, proposes the quick fixes one by one with your approval and shows the before and after.

## Security

- Only git repos are analysed, with absolute paths resolved to their real path.
- The filesystem root and the whole home folder are never analysed.
- If you start the server with allowed folders (`agentlight mcp ~/code`) or with `AGENTLIGHT_ROOTS`, any repo outside them is rejected.
- Files are always read through `LocalSource`, which does not follow symlinks out of the repo and does not read files larger than 1 MB.
- Detected secrets are reported by file; their value is never shown.

## Next steps

- Real ranking server (verifying with GitHub that the repo is yours).
- Serve `start.md` and `SKILL.md` from agentlight.dev.
- GitHub Action that warns about outdated instructions on every PR.

## Contributing

agentlight is open source and built in the open.

- What it measures and why: [docs/SPEC.md](docs/SPEC.md) (spec 2027.1).
- How to propose changes to the score: [docs/rfcs](docs/rfcs/README.md).
- How to set up the project and open a PR: [CONTRIBUTING.md](CONTRIBUTING.md).
- Who decides and how: [GOVERNANCE.md](GOVERNANCE.md) · Security: [SECURITY.md](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
