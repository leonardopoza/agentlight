# agentlight

MCP server (TypeScript; runs on Node 20+, developing needs Node 22.12+) that scores from 0 to 100 how well a repository is set up for AI agents. All analysis is local and read-only.

## Commands

```bash
npm install
npm run build        # compiles to dist/
npm test             # compiles and runs all tests (Vitest), including the MCP e2e
npm run typecheck
npm run lint         # Biome (warnings fail too)
npm run check        # typecheck + lint + tests: run it before considering a task done
npm run inspect      # opens the MCP Inspector against the compiled server
```

To run a single test file: `npx vitest run test/engine.test.ts`.
To analyse a repo from the terminal: `node dist/cli.js analyze /path/to/repo`.

## Project structure

- `src/engine/`: the engine. It knows nothing about MCP; it is deterministic and tested without a client.
  - `src/engine/source.ts`: `FileSource`, the only gateway to files and git. `LocalSource` reads the disk and never leaves the repo.
  - `src/engine/context.ts`: `RepoContext`, what the checks know about the repo (instructions, scripts, dependencies...).
  - `src/engine/checks/`: one check per `CheckDefinition` object, grouped by category.
  - `src/engine/index.ts`: categories, weights, scoring and fix plan.
- `src/security.ts`: path validation (absolute, real, inside a git repo and inside the allowed folders).
- `src/repos.ts`: lists repos and resolves a name ("argus") to its path.
- `src/wrapped/`: history stats, archetype and the PNG image (satori + resvg), all local.
- `src/server.ts`: registers MCP tools and prompts. It only translates between MCP and the engine.
- `src/cli.ts`: entry point (`analyze`, `wrapped`, `repos`, `mcp`).
- `site/start.md` and `site/SKILL.md`: instructions so any agent can use agentlight from a single sentence.
- `test/`: tests with temporary repos created by `test/helpers.ts`.
- `.devcontainer/devcontainer.json`: Node 22 environment for cloud agents and Codespaces; it installs and builds on creation.
- `biome.json`: linter configuration (formatting is not enforced).

## Conventions

- Everything is in English: user-facing messages, code, identifiers and docs.
- Detection patterns stay bilingual (English and Spanish) so instructions written in either language are recognised.
- Each check returns `pass`, `partial`, `fail` or `n/a`, and always a concrete `fix` when it does not pass.
- The weights of the checks in a category add up to the category weight (100 in total). If you change one, adjust the others.
- Checks that depend on the instructions return `noInstructions()` (0 points), not `n/a`, when there are no instructions.
- Every new check comes with its test in `test/engine.test.ts`, with one passing case and one failing case.

## Boundaries

- agentlight never uses the network: no telemetry, no uploads, no remote calls. Do not add any.
- Never read files without going through `FileSource`; it is what prevents leaving the repo through symlinks.
- MCP tools are read-only: they do not write to disk. Fixes are applied by the user's agent.
- Never show the value of a detected secret, only where it is.

## Before finishing

Verify that `npm run check` passes and that `node dist/cli.js analyze .` still scores 90 or more on this repo.
