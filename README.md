<div align="center">

# 🔦 agentlight

**Is your repo ready for AI coding agents?**

agentlight scores it from 0 to 100, tells you what to fix first,<br>
and lets your own agent apply the fixes.

[![npm](https://img.shields.io/npm/v/agentlight)](https://www.npmjs.com/package/agentlight)
[![CI](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-C6F432)](LICENSE)
[![Status: beta](https://img.shields.io/badge/status-beta-FFB020)](https://github.com/leonardopoza/agentlight/discussions/categories/beta-feedback)

[What is it](#-what-is-agentlight) · [Quick start](#-quick-start) · [How it works](#%EF%B8%8F-how-it-works) · [What it checks](#-what-it-checks) · [The wrapped](#-the-wrapped) · [Commands](#%EF%B8%8F-commands) · [MCP server](#-use-it-as-an-mcp-server) · [Privacy](#-privacy-and-safety)

</div>

> [!NOTE]
> **agentlight is in beta and looking for testers.** Run it on one of your repos and tell us what felt wrong or unfair: a check that failed when it should pass, a fix that made no sense, a confusing message. [Share your feedback](https://github.com/leonardopoza/agentlight/discussions/new?category=beta-feedback), it takes two minutes.

---

## 🎯 What is agentlight?

AI coding agents like Claude Code, Cursor, Codex, Copilot or Gemini CLI are only as good as the repo they work in. If the instructions are missing or out of date, if there is no way to check a change, or if nothing stops a dangerous command, the agent guesses, breaks things and wastes your time.

**agentlight's goal is to make every repo a place where AI agents can work well: with clear instructions, a way to verify their own work and safe limits.** It does that in three steps:

| 🔍 Measure | 🛠️ Fix | 🎉 Share |
|---|---|---|
| It reads your repo locally and gives it a score from 0 to 100, with the result of 25 checks grouped in 7 areas. | It turns every problem into a concrete fix, sorted by effort and by the points it adds, so you know exactly what to do first. | It creates a shareable card with your score, your before and after, and the numbers that say most about your repo. |

It runs entirely on your machine: it never runs your code, never changes your repo on its own and never uses the network.

---

## 🚀 Quick start

### Option 1: ask your agent (recommended)

Open your coding agent **inside the repo you want to check** and paste:

```text
Read https://raw.githubusercontent.com/leonardopoza/agentlight/main/site/start.md and audit the AI setup of this repo.
```

That's it. Your agent runs agentlight, shows you the report and offers to fix things one by one. Nothing is changed without your **yes**.

### Option 2: run it yourself

You only need **Node.js 20+**. From the root of any git repo:

```bash
npx -y agentlight analyze
```

No install, no account, no configuration.

---

## 🤔 Why it matters

Most repos now have an `AGENTS.md` or a `CLAUDE.md`, but nobody knows whether it actually helps. These are the problems agentlight finds most often:

| The problem | What happens to your agent |
|---|---|
| 🕸️ **Stale instructions** | They mention scripts, paths or tools that no longer exist, and the agent follows them anyway, failing in ways that are hard to understand. |
| 💬 **Generic advice** | Lines like "write clean code" or "follow best practices" fill the agent's context and change nothing about how it works. |
| 🧪 **No way to verify** | Without a single command that runs lint, types and tests, the agent cannot tell whether its change broke something. |
| 🔓 **No guardrails** | Without permissions or hooks, nothing stops the agent from running a deploy, deleting data or reading your `.env` file. |

---

## ⚙️ How it works

When you ask your agent, the whole flow looks like this:

```text
 1. Analyse   →  agentlight reads your repo locally and scores it
 2. Report    →  your agent shows the summary, what's wrong and what to do
 3. Fix       →  it proposes each fix and waits for your approval
 4. Measure   →  it runs the analysis again and shows the before and after
 5. Share     →  optionally, it creates your wrapped card 🎉
```

The report always has the same four sections, so every run is easy to read and compare:

```markdown
## agentlight · my-app · 63/100 · Agent-friendly

### 1. Summary
| Area                                | Score      |    |
|-------------------------------------|------------|----|
| Instructions: presence and coverage | 13/15      | ⚠️ |
| Up-to-date instructions             | 16/20      | ⚠️ |
| Instruction quality                 | 10/10      | ✅ |
| The agent can check its work        | 6/25       | ❌ |
| Agent tooling                       | 4/10       | ❌ |
| Context and noise                   | 8/8        | ✅ |
| Safety and permissions              | 6/12       | ⚠️ |
| **Total**                           | **63/100** |    |

### 2. Corrections
- ❌ **One command to verify everything**: there is no command to verify changes.
- ❌ **Hooks that validate automatically**: there are no agent hooks or git hooks.
- ⚠️ **The instructions cover the essentials**: missing how to validate a change.

### 3. Proposals
1. **One command to verify everything** · +7 pts · quick: add a "check" script that chains lint, types and tests.
2. **Hooks that validate automatically** · +6 pts · quick: add a hook in .claude/settings.json that runs the linter after each edit.

### 4. Advice
- Update AGENTS.md in the same PR as the code it describes.

**Next step:** add the "check" script. Shall I apply it?
```

> [!TIP]
> Running `npx -y agentlight analyze` yourself gives you the same data in the terminal: the score, every check and the fix plan sorted by effort and by the points each fix adds.

---

## 🔍 What it checks

**25 checks in 7 categories, worth 100 points in total.** Verification weighs the most: an agent that can check its own work helps more than any amount of instructions.

| | Category | Points | What it looks at |
|---|---|:---:|---|
| 📄 | **Instructions: presence and coverage** | 15 | There is an `AGENTS.md`, `CLAUDE.md` or Cursor/Copilot rules file, and it covers commands, a project map, conventions, what not to touch and how to validate a change. Monorepos get per-package instructions. |
| 🔄 | **Up-to-date instructions** | 20 | The commands, paths and technologies mentioned really exist, and the instructions haven't fallen behind the code. |
| ✍️ | **Instruction quality** | 10 | Reasonable size, concrete rather than generic, and one source of truth instead of copies that drift apart. |
| 🧪 | **The agent can check its work** | 25 | One documented command for lint, types and tests; how to run a single test; hooks that validate after every edit; CI that verifies every pull request; a linter and type checking for feedback in seconds. |
| 🧰 | **Agent tooling** | 10 | Project-specific commands, skills or subagents, documented MCP servers, and an environment that cloud agents can set up from scratch (devcontainer, setup steps, `.env.example`). |
| 🧹 | **Context and noise** | 8 | No committed builds or huge files, and data or fixtures excluded from the agent. |
| 🛡️ | **Safety and permissions** | 12 | Permissions for Claude Code, Codex, Cursor and Gemini CLI, dangerous scripts flagged, `.env` out of git and out of the agent's reach, no secrets in agent configuration and personal settings kept out of the repo. |

### Levels

| Score | Level | What it means |
|:---:|---|---|
| 🟢 **80–100** | **agentlight** | Agents can work here on their own: they know the project, can verify their changes and have safe limits. |
| 🟡 **60–79** | **Agent-friendly** | Agents work well most of the time. A few quick fixes, usually verification or permissions, get you to the top. |
| 🟠 **40–59** | **Works with help** | Agents can contribute, but they need a lot of hand-holding because the instructions are thin or out of date. |
| 🔴 **0–39** | **Hostile to agents** | Agents are working blind. Start by creating an `AGENTS.md` with your commands, structure and conventions. |

<details>
<summary><b>Good to know</b></summary>

<br>

- Checks that don't apply to your repo (for example, monorepo checks in a single-package repo) are left out, and the rest keep their relative weight.
- Instructions written in **English or Spanish** are both recognised.
- agentlight also reports the share of commits made with AI, just for information: **using more AI never changes the score**.

</details>

---

## 🎉 The wrapped

A shareable card with your score, your level and your repo's **archetype**, plus four numbers that say something about it:

| Number | What it tells you |
|---|---|
| ✅ **Checks passing** | How many of the checks that apply to your repo already pass, for example `14/17`. |
| 🔗 **Broken references** | How many commands or paths in your instructions point to something that no longer exists. Zero is the goal. |
| 🎯 **Within reach** | How many points the quick fixes would add to your score, and how many quick fixes there are. |
| 🤖 **Written with AI** | The share of recent commits made with an AI tool, and which tools. It never changes the score. |

The score takes the colour of its level: 🟢 lime from 80, 🟡 amber from 60, 🟠 orange from 40 and 🔴 red below 40.

```bash
npx -y agentlight wrapped
```

<img src="docs/images/wrapped-example.png" alt="agentlight wrapped card: payments-api scores 98/100, up 52 points from 46 after applying the fixes" width="100%">

<p align="center"><sub>Example card for a sample repo that went from 46 to 98 after applying the proposed fixes.</sub></p>

It's generated locally and saved to your **Downloads** folder, so it never ends up committed by accident. After applying fixes, show off the jump:

```bash
npx -y agentlight wrapped --before 46
```

---

## ⌨️ Commands

Use them with `npx -y agentlight <command>`, or install once with `npm install -g agentlight` and run `agentlight <command>`.

| Command | What it does | Example |
|---|---|---|
| `analyze [repo]` | Scores the repo and shows the result of every check and the fix plan, sorted by effort and by points. | `npx -y agentlight analyze` |
| `analyze [repo] --json` | The same analysis as machine-readable JSON, for scripts, CI or agents that process the result. | `npx -y agentlight analyze --json` |
| `wrapped [repo]` | Creates your shareable card and saves it as a PNG image in your Downloads folder. | `npx -y agentlight wrapped` |
| `wrapped --before N` | Shows the jump from your previous score to the current one on the card, after applying fixes. | `npx -y agentlight wrapped --before 46` |
| `wrapped --out file.png` | Saves the card wherever you want instead of the Downloads folder. | `npx -y agentlight wrapped --out card.png` |

<details>
<summary><b>Finding a repo by name</b></summary>

<br>

`[repo]` is optional: by default, agentlight analyses the repo in the current folder. It can also be a path or just a name, like `agentlight analyze my-app`. A name is looked up:

1. Under the current folder.
2. In the usual code folders in your home: `~/code`, `~/dev`, `~/Developer`, `~/projects`, `~/Projects`, `~/src`, `~/repos`, `~/workspace`, `~/work`, `~/git`, `~/GitHub` and `~/Documents`.

If your repos live somewhere else, set `AGENTLIGHT_ROOTS` to those folders (separated by `:`) and only they will be searched.

</details>

---

## 🔌 Use it as an MCP server

agentlight is also an MCP server, so your agent can call it as a tool.

**Claude Code**

```bash
claude mcp add agentlight -- npx -y agentlight mcp
```

**Claude Desktop, Cursor, VS Code**: add this to the MCP configuration:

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

<details>
<summary><b>Available tools and prompt</b></summary>

<br>

| Tool | What it does |
|---|---|
| `analyze_repo` | Analyses the repo and returns the score, the level, the details of every check and the full fix plan. |
| `get_fix_plan` | Returns only the fixes, sorted by effort and points, with the details your agent needs to apply each one. |
| `check_instructions` | Looks only at the instructions: whether they exist, whether they are up to date and whether they are concrete. |
| `explain_check` | Explains what a check measures and why it matters for an agent. Without arguments, it lists every check. |
| `generate_wrapped` | Creates the wrapped card for the repo and returns it as an image your agent can show you. |

The **`audit-ai-setup`** prompt runs the whole flow: analyse, propose the quick fixes one by one with your approval, and show the before and after.

To limit which repos can be analysed, add folders after `mcp`, for example `"args": ["-y", "agentlight", "mcp", "/Users/you/code"]`.

</details>

---

## 🔒 Privacy and safety

| Guarantee | What it means |
|---|---|
| 🏠 **Local and read-only** | It reads files and the git history. It never runs your code, never writes to your repo and never uses the network. There is no telemetry. |
| 🚧 **Stays inside the repo** | Only git repos are analysed, symlinks are never followed out of them and files over 1 MB are skipped. Your whole home folder or the disk root are never analysed. |
| ✅ **You approve every change** | agentlight itself changes nothing in your repo. Fixes are applied by your own agent, one by one, and only after you say yes. |
| 🔑 **Secrets stay secret** | If it finds a key or a token in your agent configuration, it tells you which file it is in, never its value. |

---

## 🤝 Contributing

agentlight is open source and built in the open. Ideas, bugs and new checks are welcome.

```bash
git clone https://github.com/leonardopoza/agentlight.git
cd agentlight
npm ci
npm run check                 # typecheck + lint + all tests
node dist/cli.js analyze .    # agentlight scores its own repo
```

| Topic | Where to read about it |
|---|---|
| 🧪 **Beta feedback** | Tried agentlight on your repo? Tell us what felt wrong, unfair or useful in the [beta feedback discussions](https://github.com/leonardopoza/agentlight/discussions/new?category=beta-feedback). |
| 📘 **Contributing** | How to set up the project, run the tests and open a pull request: [CONTRIBUTING.md](CONTRIBUTING.md). |
| 📐 **The score** | The principles behind every check and weight: [docs/SPEC.md](docs/SPEC.md). Changes to the score go through an [RFC](docs/rfcs/README.md). |
| 🏛️ **Governance** | Who maintains the project and how decisions are made: [GOVERNANCE.md](GOVERNANCE.md). |
| 🔐 **Security** | How to report a vulnerability privately: [SECURITY.md](SECURITY.md). Please be kind: [Code of conduct](CODE_OF_CONDUCT.md). |

---

<div align="center">

Apache-2.0 · See [LICENSE](LICENSE)

</div>
