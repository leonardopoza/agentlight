# Scoring specification

Status: **beta (agentlight 0.4)**. This document describes exactly what the engine in `src/engine/` measures. While agentlight is below 1.0, checks and weights may change in a minor version; every change is listed in the [changelog](../CHANGELOG.md). Larger changes go through an [RFC](rfcs/README.md).

## 1. What we measure and what we don't

**The question the score answers:** *can an AI coding agent work well in this repo, without a person explaining and correcting it along the way?*

**We do measure** what an agent uses during a task:
- whether it gets instructions, and whether they are complete, true and concise,
- whether it can check its own work, and how fast,
- whether it has the project's own tools and can set up the project from scratch,
- how much noise it has to wade through,
- which limits stop it from doing damage or leaking secrets.

**We don't measure** code quality (coverage, complexity, duplication, vulnerabilities): there are already tools for that. A check only belongs here if it changes how an agent works in the repo.

**Nor do we reward** using AI: the share of AI commits is informational and never scores.

## 2. Principles

Every check must be justified by at least one of these principles:

| # | Principle | What it means |
|---|---|---|
| P1 | **Verifying beats explaining.** | Letting the agent check its own work helps more than any amount of prose. That is why verification is the heaviest area. |
| P2 | **Truth matters.** | Agents follow the instructions literally: a command or path that does not exist does real harm. |
| P3 | **Less is more.** | Every line of context costs tokens and attention. Concrete and short beats long and generic. |
| P4 | **Enforcing beats asking.** | What is critical goes in permissions, hooks and CI, not only in prose. |
| P5 | **No humans at startup.** | A cloud agent cannot ask for a variable or click through a dashboard: the environment must be defined. |
| P6 | **Tool-neutral.** | AGENTS.md as the canonical source, one source of truth, and support for every major agent. |
| P7 | **Deterministic and explainable.** | Same repo, same score. Every failure says why it matters and how to fix it. |

## 3. Scoring model

**25 checks in 7 areas, 100 points in total:**

| Area | Weight | Question |
|---|:---:|---|
| Instructions: presence and coverage | 15 | Does the agent get instructions, and do they cover what it needs? |
| Up-to-date instructions | 20 | Is what we tell it true? |
| Instruction quality | 10 | Is it concise, concrete and a single source of truth? |
| The agent can check its work | 25 | Can it tell, quickly and on its own, that it has not broken anything? |
| Agent tooling | 10 | Does it have the project's commands, tools and environment? |
| Context and noise | 8 | Do we keep useless files out of its way? |
| Safety and permissions | 12 | Are there limits that enforce themselves, and are secrets out of reach? |

**Check statuses:** `pass` (100% of its weight), `partial` (the fraction given, 0.5 unless stated), `fail` (0) and `n/a` (does not apply).

**Calculation:** `n/a` checks drop out and the weight of the remaining ones is scaled up proportionally, so the total is always out of 100. Final score = weighted sum, rounded.

**Without instructions:** the checks that read the instructions score 0 (not `n/a`), so a repo without them cannot score high. The fix plan then puts "create an AGENTS.md" first.

**Levels:**

| Score | Level | Colour | Meaning |
|:---:|---|---|---|
| 80–100 | agentlight | Lime | Agents can work here on their own. |
| 60–79 | Agent-friendly | Amber | Agents work well most of the time; a few fixes away. |
| 40–59 | Works with help | Orange | Agents need a lot of hand-holding. |
| 0–39 | Hostile to agents | Red | Agents are working blind. |

## 4. Check catalogue

Format: **id · weight** · what it measures · how it decides.

Instruction files recognised: `AGENTS.md`, `CLAUDE.md` (and `.claude/CLAUDE.md`, following `@path` imports), `GEMINI.md`, `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md`, `.cursorrules`, `.cursor/rules/*`, `.windsurfrules`, `.windsurf/rules/*` and `.clinerules`. Detection of their content works in English and Spanish.

### Instructions: presence and coverage (15)

**instructions-exist · 6** · There is an instructions file at the root.
pass with a root file; partial if there are only files in subfolders; fail with none.

**instructions-sections · 6** · They cover the five essentials: commands, project map, conventions, what not to touch and how to validate a change.
pass with all five; partial (fraction found) with two or more; fail otherwise.

**monorepo-nested · 3** · In a monorepo, each package has its own instructions or is described in the root file.
pass with half or more covered; partial in proportion; `n/a` if it is not a monorepo.

### Up-to-date instructions (20)

**commands-valid · 8** · The commands mentioned (`npm run x`, `pnpm x`, `make x`, `just x`…) exist as scripts or targets.
pass if all exist; partial if at least half exist, or 0.3 if no command is mentioned; fail otherwise.

**paths-valid · 6** · The paths mentioned exist in the repo.
pass if all exist; partial if 60% or more exist or no path is mentioned; fail otherwise.

**tech-consistency · 3** · The package manager, test runner, linter and ORM mentioned match the real ones (lockfile and dependencies).
pass with no contradictions; partial with one; fail with more.

**instructions-staleness · 3** · The instructions have kept up with the code.
fail with more than 100 code commits and 90 days since the last edit; partial with more than 30 commits and 30 days, or two or more new top-level folders not mentioned; pass otherwise.

### Instruction quality (10)

**instructions-size · 3** · The main file has a reasonable size.
pass from 20 to 400 non-empty lines; partial from 10 to 19 or from 401 to 800; fail below 10 or above 800.

**instructions-specific · 4** · Concrete rules (files, commands, libraries), not filler like "write clean code".
pass with at most one generic phrase and enough concrete references; fail with four or more generic phrases or very few references; partial in between.

**multi-tool-consistency · 3** · When there are instructions for several tools, one is the source and the others import it or are symlinks.
pass if they reuse the main file; partial if they are independent; fail if they contradict each other; `n/a` with a single tool.

### The agent can check its work (25)

**verify-command · 6** · A single command (`check`, `verify`, `ci`…) that runs lint, types and tests, documented in the instructions.
pass if it exists and is documented; partial 0.6 if it exists but is not documented; partial 0.5 if the instructions list the parts separately; fail otherwise.

**single-test-documented · 4** · The instructions explain how to run a single test or file.
pass or fail.

**agent-hooks · 5** · Hooks that run formatting or lint after every agent edit (Claude Code, Cursor).
pass with agent hooks; partial with git hooks only (Husky, lefthook, pre-commit); fail with none.

**ci-verifies · 5** · CI runs the tests or the verification command on every pull request.
pass if it does; partial if CI exists but only runs on push or does not run checks; fail without CI. GitHub Actions, GitLab CI, CircleCI, Azure Pipelines, Bitbucket Pipelines, Jenkins and Buildkite are recognised.

**fast-feedback · 5** · A linter and type checking are configured, so the agent gets errors in seconds.
pass with both; partial with one; fail with neither; `n/a` without source code. Go and Rust count as linted and typed by their toolchain.

### Agent tooling (10)

**custom-commands · 4** · Project-specific commands, skills, subagents or prompts (`.claude/commands|skills|agents`, `.cursor/commands`, `.github/prompts`, `.github/agents`, `.codex/prompts`, `.gemini/commands`).
pass with at least one; fail with none.

**mcp-documented · 3** · Shared MCP servers (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`) are explained in the instructions.
pass if all are mentioned; partial if some are; fail if none are; `n/a` without shared MCP configuration.

**cloud-agent-env · 3** · Cloud agents can set up the project from scratch: a devcontainer, `copilot-setup-steps.yml`, `.cursor/environment.json` or a setup script, plus an env template (`.env.example`) when the project uses env vars.
pass with both; partial with only one of them; fail with neither.

### Context and noise (8)

**generated-files · 5** · No builds, minified bundles, source maps or text files over 500 KB committed.
pass with none; fail with more than 20 generated or 10 heavy files; partial otherwise.

**agent-ignore · 3** · When there are 20 or more data or fixture files, they are excluded from the agent (`permissions.deny` `Read(...)`, `.cursorignore`, `.geminiignore`, `.aiexclude`, `.codeiumignore`).
pass if excluded; partial below 200 files; fail from 200; `n/a` below 20.

### Safety and permissions (12)

**permissions-configured · 3** · Shared permissions for each agent the repo uses: Claude Code (`.claude/settings.json`), Cursor (`.cursor/cli.json`), Gemini CLI (`.gemini/settings.json`) and Codex (`.codex/config.toml`).
Each tool scores 1 with allow and deny lists (for Codex, an approval policy and a sandbox other than full access), 0.5 with only one side and 0 with none; the check takes the average. `n/a` if none of these agents is used.

**dangerous-scripts-flagged · 2** · Scripts that look dangerous (deploy, release, publish, reset, drop…) are forbidden in the instructions or in `permissions.deny`.
pass if all are flagged; partial if some are; fail if none are; `n/a` without dangerous scripts.

**no-secrets-in-agent-config · 2** · No keys or tokens in the instructions, MCP configuration or agent settings.
pass or fail. Only the file and the kind of secret are reported, never the value.

**local-settings-ignored · 2** · Personal settings (`CLAUDE.local.md`, `.claude/settings.local.json`) are not committed.
pass or fail; `n/a` if the repo does not use Claude Code settings.

**secrets-protected · 3** · Env files are out of git and out of the agent's reach.
fail if an env file (other than a template) is committed or `.env` is not in `.gitignore`; partial if it is ignored by git but the agent can read it; pass if it is also blocked for the agent (`Read(...)` in `permissions.deny` or an agent ignore file); `n/a` if the repo does not use env files.

## 5. Report

`agentlight analyze --json` returns:

```json
{
  "tool": { "name": "agentlight", "version": "0.4.0" },
  "repo": { "root": "/path/to/my-app", "name": "my-app" },
  "generatedAt": "2026-12-09T10:00:00.000Z",
  "score": 72,
  "level": "agent-friendly",
  "levelLabel": "Agent-friendly",
  "categories": [{ "id": "verification", "name": "The agent can check its work", "weight": 25, "maxPoints": 25, "points": 15, "score": 15 }],
  "checks": [{
    "id": "ci-verifies", "category": "verification", "title": "CI verifies every pull request",
    "status": "partial", "score": 0.5, "maxPoints": 5, "points": 2.5,
    "message": "…", "details": ["…"], "fix": { "description": "…", "effort": "quick" }
  }],
  "fixPlan": [{ "checkId": "ci-verifies", "title": "…", "gain": 3, "effort": "quick", "description": "…" }],
  "aiUsage": { "commitsAnalyzed": 120, "aiCommits": 34, "percent": 28, "tools": ["Claude"] },
  "detected": { "instructionFiles": ["AGENTS.md"], "agentTools": ["Claude Code"], "packageManager": "pnpm" }
}
```

In `checks`, `score` is the fraction obtained (0 to 1) and `points` its weight after scaling. In `categories`, `score` is the area's result out of its `weight`. The fix plan lists quick fixes first, then by points gained.

## 6. Privacy and security

- 100% local and read-only. It reads files and the git history; it never runs the repo's code and never writes to the repo.
- It never uses the network: no telemetry and no uploads.
- Paths are validated: only git repos, real paths, no escaping through symlinks, files over 1 MB skipped, and optional allowed folders.
- Secrets are never shown, only the file where they are.

## 7. Validation (planned)

So that the score is not just an opinion, the plan for 1.0 is an open benchmark:
1. A set of 20–30 varied public repos, with 5–10 real tasks each (resolved issues with tests that verify them).
2. Each repo in two configurations: as is, and after applying the fixes agentlight proposes.
3. At least two agents (for example, Claude Code and Codex in non-interactive mode).
4. Metrics: tasks solved, token cost and steps.
5. Data, code and results published, and weights adjusted with them.

Goal: show that applying the fixes does not make success worse and reduces cost, and in the medium term that the score correlates with success. Beta feedback in [Discussions](https://github.com/leonardopoza/agentlight/discussions/categories/beta-feedback) feeds the first adjustments.

## 8. Governance of the criteria

- Changes to weights or checks are listed in the changelog and change the minor version (before 1.0) or the major version (from 1.0).
- Larger changes are proposed through an RFC (`docs/rfcs/`): problem, evidence, detection, false positives and impact on the score.
- From 1.0, every new check first enters as informational (no points) for one version, to measure false positives with real data.
