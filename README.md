<div align="center">

# 🔦 agentlight

**Is your repo ready for AI coding agents?**

agentlight scores it from 0 to 100, tells you what to fix first,<br>
and lets your own agent apply the fixes.

[![npm](https://img.shields.io/npm/v/agentlight)](https://www.npmjs.com/package/agentlight)
[![CI](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml/badge.svg)](https://github.com/leonardopoza/agentlight/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-C6F432)](LICENSE)

[Quick start](#-quick-start) · [How it works](#%EF%B8%8F-how-it-works) · [What it checks](#-what-it-checks) · [The wrapped](#-the-wrapped) · [Commands](#%EF%B8%8F-commands) · [MCP server](#-use-it-as-an-mcp-server) · [Privacy](#-privacy-and-safety)

</div>

---

## 🚀 Quick start

### Option 1: ask your agent (recommended)

Open your coding agent (Claude Code, Cursor, Codex, Copilot, Gemini CLI...) **inside the repo you want to check** and paste:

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

## 🤔 Why

Coding agents work as well as the repo lets them. Most repos now have an `AGENTS.md` or a `CLAUDE.md`, but nobody knows whether it actually helps:

| The problem | What happens |
|---|---|
| 🕸️ **Stale instructions** | They mention scripts, paths or tools that no longer exist, and the agent follows them anyway. |
| 💬 **Generic advice** | "Write clean code" or "follow best practices" fills the context and changes nothing. |
| 🧪 **No way to verify** | Without one command that checks everything, the agent can't tell whether it broke something. |
| 🔓 **No guardrails** | Without permissions or hooks, nothing stops it from running a deploy or reading `.env`. |

agentlight checks all of this and turns it into **a score and a prioritised fix plan**.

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
## agentlight · my-app · 67/100 · Agent-friendly

### 1. Summary
| Area                                | Score      |    |
|-------------------------------------|------------|----|
| Instructions: presence and coverage | 18/20      | ⚠️ |
| Up-to-date instructions             | 20/25      | ⚠️ |
| Instruction quality                 | 15/15      | ✅ |
| The agent can check its work        | 0/15       | ❌ |
| Agent tooling                       | 4/10       | ❌ |
| Context and noise                   | 8/8        | ✅ |
| Safety and permissions              | 3/7        | ❌ |
| **Total**                           | **67/100** |    |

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

**21 checks in 7 categories, worth 100 points in total.**

| | Category | Points | What it looks at |
|---|---|:---:|---|
| 📄 | **Instructions: presence and coverage** | 20 | There is an `AGENTS.md`, `CLAUDE.md` or Cursor/Copilot rules file, and it covers commands, a project map, conventions, what not to touch and how to validate a change. Monorepos get per-package instructions. |
| 🔄 | **Up-to-date instructions** | 25 | The commands, paths and technologies mentioned really exist, and the instructions haven't fallen behind the code. |
| ✍️ | **Instruction quality** | 15 | Reasonable size, concrete rather than generic, and one source of truth instead of copies that drift apart. |
| 🧪 | **The agent can check its work** | 15 | One documented command for lint, types and tests; how to run a single test; hooks that validate after every edit. |
| 🧰 | **Agent tooling** | 10 | Project-specific commands or skills, documented MCP servers, and personal settings kept out of the repo. |
| 🧹 | **Context and noise** | 8 | No committed builds or huge files, and data or fixtures excluded from the agent. |
| 🛡️ | **Safety and permissions** | 7 | Agent permissions configured, dangerous scripts flagged, and no secrets in agent configuration. |

### Levels

| Score | Level |
|:---:|---|
| 🟢 **80–100** | **agentlight**: agents can work here on their own |
| 🟡 **60–79** | **Agent-friendly**: a few fixes away |
| 🟠 **40–59** | **Works with help**: agents need a lot of hand-holding |
| 🔴 **0–39** | **Hostile to agents**: start with an `AGENTS.md` |

<details>
<summary><b>Good to know</b></summary>

<br>

- Checks that don't apply to your repo (for example, monorepo checks in a single-package repo) are left out, and the rest keep their relative weight.
- Instructions written in **English or Spanish** are both recognised.
- agentlight also reports the share of commits made with AI, just for information: **using more AI never changes the score**.

</details>

---

## 🎉 The wrapped

A shareable card with your score and some fun stats from your git history: your **archetype**, the share of AI commits, your favourite hour to commit, your biggest file and how many TODOs are left.

```bash
npx -y agentlight wrapped
```

<div align="center">
  <img src="docs/images/wrapped-example.png" alt="agentlight wrapped card for this repo" width="420">
</div>

It's generated locally and saved to your **Downloads** folder, so it never ends up committed by accident. After applying fixes, show off the jump:

```bash
npx -y agentlight wrapped --before 67
```

---

## ⌨️ Commands

Use them with `npx -y agentlight <command>`, or install once with `npm install -g agentlight` and run `agentlight <command>`.

| Command | What it does |
|---|---|
| `agentlight analyze [repo]` | Score, details of every check and the fix plan. |
| `agentlight wrapped [repo]` | Creates your shareable card. |

| Option | What it does |
|---|---|
| `[repo]` | The repo to analyse. By default, the one in the current folder. |
| `--json` | Machine-readable output, for scripts or agents (`analyze`). |
| `--before N` | Your score before the fixes, to show "from N to …" (`wrapped`). |
| `--out file.png` | Where to save the image instead of Downloads (`wrapped`). |

<details>
<summary><b>Finding a repo by name</b></summary>

<br>

`[repo]` can be a path or just a name, like `agentlight analyze my-app`. A name is looked up:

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
| `analyze_repo` | Score, level, per-check details and fix plan. |
| `get_fix_plan` | Fixes sorted by effort and points, with what's needed to apply them. |
| `check_instructions` | Only the instructions: whether they exist, are up to date and are concrete. |
| `explain_check` | What a check measures and why it matters. Without arguments, lists them all. |
| `generate_wrapped` | Creates the wrapped card and returns it as an image. |

The **`audit-ai-setup`** prompt runs the whole flow: analyse, propose the quick fixes one by one with your approval, and show the before and after.

To limit which repos can be analysed, add folders after `mcp`, for example `"args": ["-y", "agentlight", "mcp", "/Users/you/code"]`.

</details>

---

## 🔒 Privacy and safety

| | |
|---|---|
| 🏠 **Local and read-only** | It reads files and the git history. It never runs your code, never writes to your repo and never uses the network. No telemetry. |
| 🚧 **Stays inside the repo** | Only git repos are analysed, symlinks are never followed out of them and files over 1 MB are skipped. Your whole home folder or the disk root are never analysed. |
| ✅ **You approve every change** | agentlight itself changes nothing in your repo. Fixes are applied by your own agent, one by one, after your yes. |
| 🔑 **Secrets stay secret** | If it finds a key in agent configuration, it tells you which file, never its value. |

---

## 🤝 Contributing

agentlight is open source and built in the open. Ideas, bugs and new checks are welcome.

```bash
git clone https://github.com/leonardopoza/agentlight.git
cd agentlight
npm ci
npm run check                 # typecheck + all tests
node dist/cli.js analyze .    # agentlight scores its own repo
```

- 📘 How to set up the project and open a PR: [CONTRIBUTING.md](CONTRIBUTING.md)
- 📐 The principles behind the score: [docs/SPEC.md](docs/SPEC.md). Changes to the score go through an [RFC](docs/rfcs/README.md).
- 🏛️ [Governance](GOVERNANCE.md) · 🔐 [Security](SECURITY.md) · 💛 [Code of conduct](CODE_OF_CONDUCT.md)

---

<div align="center">

Apache-2.0 · See [LICENSE](LICENSE)

</div>
