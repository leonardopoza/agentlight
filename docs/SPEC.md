# Scoring specification · spec 2027.1

Status: **frozen for the beta (spec 2027.1)**. Changes are proposed through an RFC: see [docs/rfcs](rfcs/README.md).
Project: **agentlight** (in this document, "the tool").

## 1. What we measure and what we don't

**The question the score answers:** *can a coding agent work well in this repo, without a person explaining and correcting it along the way?*

**We do measure** what the agent uses during a task:
- how it checks its own work,
- whether what we tell it is true,
- how much context we make it load and whether that context is useful,
- whether it can set up the project without human intervention,
- which barriers stop it from doing damage,
- how knowledge is organised in large repos.

**We don't measure** code quality (coverage, complexity, duplication, vulnerabilities): there are already tools for that. Only what affects the agent's work loop counts.

**Nor do we reward** using AI: the percentage of AI commits is informational and never scores.

## 2. Principles

Every check must be justifiable by at least one of these principles:

| # | Principle | Basis |
|---|---|---|
| P1 | **Verifying beats explaining.** Letting the agent check its own work is what helps most. | ETH study, AGENTS.md documentation |
| P2 | **Less is more.** Every line of context costs tokens and attention. Only what is non-obvious and actionable. | ETH study, Claude Code documentation |
| P3 | **Truth matters.** The agent follows the instructions: a false instruction does harm. | ETH study, Claude Code documentation |
| P4 | **Enforcing beats asking.** What is critical goes in permissions and hooks, not in prose. | Claude Code documentation |
| P5 | **Progressive disclosure.** What only applies to one part goes where it is loaded only when needed. | Claude Code and AGENTS.md documentation |
| P6 | **No humans at startup.** The agent cannot log into a dashboard or guess variables. | Practical consensus |
| P7 | **Tool-neutral.** AGENTS.md as the canonical source; no copies that diverge. | AGENTS.md standard (AAIF) |
| P8 | **Deterministic and explainable.** Same repo, same score. Every failure comes with why and how to fix it. | Design |

**An important consequence of P2:** not having an instructions file is **not** penalised in itself. A repo without AGENTS.md but with a good verification loop can score well. A long, generic or false AGENTS.md costs points.

## 3. Evidence levels

Each check declares its level, and its weight reflects it:

- **A · Empirical study.** There is an experiment backing it, on the outcome or on the agent's behaviour (for example, that it follows what it is told).
- **B · Official documentation.** Recommended by the tools (Anthropic, AGENTS.md/AAIF, OpenAI, Cursor, GitHub).
- **C · Practical consensus.** Widespread practice, without a study.

In this version: 24% of the weight is A, 56% B and 20% C (80% A or B). Goal: never less than 70% A or B. The project's own benchmark (section 9) will move checks up in level over time.

## 4. Scoring model

Six pillars, 100 points:

| Pillar | Weight | Question |
|---|---|---|
| **V · Verification** | 30 | Can the agent check that it has not broken anything? |
| **T · Truthfulness** | 20 | Is what we tell it true? |
| **C · Clean context** | 20 | Do we make it load only what is useful? |
| **O · Operable** | 12 | Can it set up and run the project without help? |
| **G · Guardrails** | 12 | Are there limits that enforce themselves? |
| **D · Progressive disclosure** | 6 | Is partial knowledge loaded only when needed? |

**Check statuses:** `pass` (100%), `partial` (the fraction given), `fail` (0), `n/a` (not applicable).

**Calculation:** `n/a` checks drop out of the calculation and their weight is spread proportionally among the ones that apply. Final score = weighted sum, rounded.

**Special rules:**
- Without instruction files, pillar **T** is `n/a` (nothing is false) and the **C** checks about instructions pass (no context is wasted). What it does lose is the documented-commands part of **V4** and **O4**.
- The score is always published with its spec version: `86 · spec 2027.1`. Only scores from the same version are comparable.

**Levels** (the final presentation depends on the name; for example, a traffic light):

| Score | Level | Meaning |
|---|---|---|
| 80–100 | Green | The agent works reliably on its own |
| 50–79 | Amber | It works, but needs supervision |
| 0–49 | Red | The agent is flying blind |

## 5. Check catalogue

Format of each one: **id · weight · evidence** · what it measures · how it is detected · thresholds · fix.

### V · Verification (30)

**V1 · Single verification command · 8 · B**
- *Measures:* there is a single non-interactive command that runs lint, types and tests.
- *Detects:* scripts or targets named `check`, `verify`, `validate`, `ci`, `preflight`, or a script that chains at least two of lint/typecheck/test.
- *Thresholds:* pass if it exists and chains two or more; partial 0.5 if there are only separate commands; fail if there is nothing.
- *Fix:* create `check` chaining the existing scripts.

**V2 · Runnable tests · 6 · B**
- *Measures:* there are tests and they run with a standard command.
- *Detects:* a `test` script (or the ecosystem equivalent: `pytest`, `go test`, `cargo test`, `mvn test`, `gradle test`) and test files present.
- *Thresholds:* pass if both; partial 0.5 if there are tests without a standard command or a command without tests; fail if neither.
- *Fix:* add the `test` script; if there are no tests, start with the most frequently changed module.

**V3 · Fast signals · 5 · B**
- *Measures:* linter and type checking configured, so the agent gets errors in seconds.
- *Detects:* eslint/biome/ruff/golangci/clippy configuration and tsc/mypy/pyright (or a language with compile-time types).
- *Thresholds:* pass both (or whichever applies to the language); partial 0.5 one; fail neither.

**V4 · Verification documented for the agent · 4 · A**
- *Measures:* the agent knows what to run to check its work.
- *Detects:* the V1/V2 commands appear in the instructions file. Without instructions: partial if the scripts use standard names (`test`, `lint`), which agents try by default.
- *Thresholds:* pass documented; partial 0.5 discoverable by standard name; fail neither.

**V5 · Single test · 3 · C**
- *Measures:* the agent can run a single test or file without running the whole suite.
- *Detects:* documented in the instructions, or a runner that supports it by path (vitest, jest, pytest, go test, cargo test).
- *Thresholds:* pass documented; partial 0.5 possible but not documented; fail neither.

**V6 · CI that verifies · 4 · C**
- *Measures:* the same verification runs on every PR, so whatever the agent breaks does not reach main.
- *Detects:* a CI workflow with a PR trigger that runs test or check.
- *Thresholds:* pass; partial 0.5 if there is CI without a PR trigger or without tests; fail without CI.

### T · Truthfulness (20) · `n/a` without instruction files

**T1 · Commands mentioned exist · 7 · A**
- *Detects:* every command from the known runners (npm/pnpm/yarn/bun, make, just, uv, poetry, cargo, go) in code blocks and inline code, checked against scripts, targets and dependency binaries.
- *Thresholds:* pass all; proportional partial if fewer than half fail; fail otherwise.

**T2 · Paths mentioned exist · 5 · A**
- *Detects:* paths in inline code and relative links; only those with a known extension or whose first folder exists are judged; suffix examples (`.test.ts`) and bare names that are not known configuration files are ignored.
- *Thresholds:* as T1.

**T3 · Technology mentioned matches · 4 · A**
- *Detects:* package manager (lockfile, `packageManager`), test runner, linter/formatter, ORM and runtime version mentioned versus the real ones.
- *Thresholds:* pass without contradictions; partial 0.5 with one; fail with two or more.

**T4 · No contradictions between files · 4 · B**
- *Detects:* between AGENTS.md, CLAUDE.md, GEMINI.md, Cursor/Copilot rules and nested AGENTS.md files: a different package manager, a different test command, paths in one that do not exist in another.
- *Thresholds:* pass; partial 0.5 if there are independent files with no contradiction detected; fail with a contradiction.

*Informational (does not score):* the age of the instructions relative to the code (commits and new folders since the last edit). It is a useful signal but without evidence of impact.

### C · Clean context (20)

**C1 · Context budget · 5 · B**
- *Measures:* what the agent loads in **every** session: root file, `@` imports and rules without `paths`.
- *Thresholds:* pass ≤ 200 lines (~2,500 tokens); partial 0.5 up to 400; fail above that. Without instructions: pass.
- *Fix:* move partial knowledge to path-scoped rules or skills; remove what is not actionable.

**C2 · No summaries or README duplicates · 4 · A**
- *Detects:* summary or overview sections longer than N lines and high sentence overlap with the README.
- *Thresholds:* pass with no long summary and no overlap; partial 0.5 one of the two; fail both.

**C3 · Concreteness · 5 · B**
- *Measures:* verifiable instructions (commands, paths, specific libraries) versus generic phrases ("write clean code", "follow best practices", "you are an expert").
- *Detects:* density of concrete references per line and a list of generic patterns in English and Spanish.
- *Thresholds:* pass high density and ≤ 1 generic phrase; fail ≥ 4 generic phrases or very low density; partial otherwise.

**C4 · A single source of truth · 3 · B**
- *Measures:* if there are several tools, one canonical source (AGENTS.md) and the rest as a symlink or minimal import. Claude Code already reads AGENTS.md directly.
- *Thresholds:* pass; partial 0.5 independent copies without contradiction; fail if they contradict each other (in addition to T4).

**C5 · No rules the tools already enforce · 1 · C**
- *Detects:* style rules in prose already covered by configuration (indentation, quotes or semicolons with Prettier/Biome/EditorConfig present).
- *Thresholds:* pass; fail if there are duplicates (with the concrete list).

**C6 · Noise-free repo · 2 · C**
- *Detects:* committed builds (`dist/`, `.next/`, minified files, sourcemaps), text files larger than 500 KB and massive fixtures not excluded from the agent.
- *Thresholds:* pass; partial 0.5 little noise; fail a lot of noise.

### O · Operable (12)

**O1 · Reproducible environment · 4 · C**
- *Detects:* committed lockfile and pinned runtime version (`.nvmrc`, `.python-version`, `.tool-versions`, `engines`, `rust-toolchain`, `go.mod`).
- *Thresholds:* pass both; partial 0.5 one; fail neither.

**O2 · Startup without manual steps · 3 · C**
- *Detects:* a setup command (`setup`/`bootstrap`, Makefile, devcontainer or docker-compose if there are services) and the absence of human steps in the README/instructions ("log into the dashboard", "ask for access to").
- *Thresholds:* pass; partial 0.5 setup possible but with manual steps; fail with no way to start.

**O3 · Environment variables documented · 3 · C**
- *Detects:* variables the code reads (`process.env.X`, `os.environ`, `os.Getenv`, `env::var`) versus `.env.example` or documentation.
- *Thresholds:* pass all documented; proportional partial; fail none; `n/a` if the code reads no variables.

**O4 · Essential commands discoverable · 2 · B**
- *Measures:* install, run, test and lint, discoverable by standard name or documented.
- *Thresholds:* pass all four; proportional partial.

### G · Guardrails (12)

**G1 · Agent permissions defined · 4 · B**
- *Detects:* allow/deny lists in `.claude/settings.json`; approval or sandbox policies in `.codex/config.toml`; equivalents from other tools as they appear.
- *Thresholds:* pass allow + deny; partial 0.5 only one; fail neither. `n/a` if the repo has no shared configuration for any tool that supports permissions.

**G2 · Dangerous actions blocked · 3 · B**
- *Detects:* scripts that look dangerous (deploy, publish, release, reset, drop, prod...) and whether they are in deny rules or `PreToolUse` hooks. Only mentioning them in prose counts as partial (P4).
- *Thresholds:* pass all blocked; partial 0.5 flagged in prose; fail not flagged; `n/a` if there are none.

**G3 · Quality hooks · 2 · B**
- *Detects:* agent hooks that format or lint after editing; git hooks (husky, lefthook, pre-commit) count as partial.

**G4 · No secrets or personal settings · 3 · B**
- *Detects:* secret patterns in instruction files, `.mcp.json` and agent settings; committed personal settings (`CLAUDE.local.md`, `settings.local.json`). The value of the secret is never shown.
- *Thresholds:* pass; fail on any finding.

### D · Progressive disclosure (6)

**D1 · Monorepos: per-package context · 3 · B**
- *Detects:* workspace packages (declared in `workspaces`, `pnpm-workspace.yaml`, `go.work`, Cargo's `[workspace]`) with their own AGENTS.md or path-scoped rules.
- *Thresholds:* pass ≥ 50% covered; proportional partial; `n/a` if it is not a monorepo.

**D2 · Procedures outside the root file · 3 · B**
- *Detects:* long step lists (more than 8) in the root file, which should be a skill or a command; and whether there are skills/commands for repeated tasks.
- *Thresholds:* pass with no long procedures in the root; partial 0.5 with one; fail with several. `n/a` without instructions.

## 6. Ecosystems supported in v1

JavaScript/TypeScript (npm, pnpm, yarn, bun), Python (uv, poetry, pip), Go, Rust. Java/Kotlin and others in later versions. A check that cannot evaluate an ecosystem returns `n/a`, never a failure.

## 7. Report

JSON output with a published schema (`report.schema.json`):

```json
{
  "spec": "2027.1",
  "tool": { "name": "…", "version": "1.0.0" },
  "score": 72,
  "level": "amber",
  "pillars": [{ "id": "V", "score": 24, "weight": 30 }],
  "checks": [{
    "id": "T1", "pillar": "T", "status": "partial", "points": 4.2, "maxPoints": 7,
    "evidence": "A", "message": "…", "details": ["…"],
    "fix": { "description": "…", "effort": "quick" }
  }],
  "fixPlan": [{ "checkId": "T1", "gain": 3, "effort": "quick", "description": "…" }],
  "info": { "aiCommitsPercent": 38, "instructionsAgeDays": 120 }
}
```

Messages in English; other languages can be added later through a translation catalogue (not text in the code). Detection of instruction content works in English and Spanish from v1.

## 8. Privacy and security

- 100% local, read-only analysis. It does not run the repo's code (except a future `--run` mode, optional and sandboxed).
- Each analysis saves a summary in `.agentlight/last.json` inside the repo (score, pillars, context lines, false instructions and time), to compute the before and after for the wrapped. It is local, added to `.gitignore` and never sent.
- The network is only used by `publish --confirm`. The payload contains no code, paths or file names; a test guarantees it.
- Validated paths: git repo, real path, no escaping through symlinks, optional allowed folders.
- Ranking: publishing under the repo name requires proving write access to the repo through GitHub; the server recomputes the score.

## 9. Validation (open benchmark)

So that the score is not just an opinion:
1. A set of 20–30 varied public repos, with 5–10 real tasks each (resolved issues with tests that verify them). It can start from the ETH study's open benchmark.
2. Each repo in two configurations: as is, and after applying the fixes the tool proposes.
3. Agents: at least two (for example, Claude Code and Codex in non-interactive mode).
4. Metrics: tasks solved, token cost and steps.
5. Data, code and results are published. The weights of the next spec version are adjusted with them, and checks that show impact move up to evidence A.

Goal for v1: show at least that **applying the fixes does not make** success worse and reduces cost. Medium-term goal: that the score correlates with success.

## 10. Governance of the criteria

- The specification is versioned by date (`2027.1`, `2027.2`...). Changing weights or checks creates a new version.
- Changes are proposed through an RFC (`docs/rfcs/`): problem, evidence, detection, false positives, impact on the score.
- Every new check first enters as **informational** (no points) for one version, to measure false positives with real data.
- The ranking is recomputed when the version changes and always shows the version used.
