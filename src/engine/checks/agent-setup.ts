import type { CheckDefinition } from '../types.js';
import type { RepoContext } from '../context.js';
import { extractCommandCandidates } from '../context.js';
import { fail, na, noInstructions, parseRunnerCommand, partial, pass, plural } from './helpers.js';

const VERIFY_NAMES = ['check', 'verify', 'validate', 'ci', 'quality', 'preflight', 'precommit', 'pre-commit', 'test:all', 'check:all', 'lint:all'];
// Detection stays bilingual (English and Spanish) so instructions written in either language are recognised.
const SINGLE_TEST_PATTERNS: RegExp[] = [
  /\bsingle test\b/i, /\bone test\b/i, /\bspecific test\b/i, /\bindividual test\b/i, /\ba single file\b/i,
  /\bun solo test\b/i, /\bun test concreto\b/i, /\bun [uú]nico test\b/i, /\bun solo archivo\b/i,
  /--testNamePattern|\s-t\s+["'<]/, /\bpytest\s+\S+::/, /\bpytest\s+-k\b/, /\bgo test\s+(-run|\.\/\S+)/, /\bcargo test\s+\S+/,
  /\b(vitest|jest)(\s+run)?\s+[\w./<>-]+\.(test|spec)\./, /\b(npm|pnpm|yarn|bun)( run)? test\s+(--\s+)?[\w./<>-]+/,
];
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\bsk-(ant-|proj-)?[A-Za-z0-9_-]{20,}/, 'API key (sk-…)'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}/, 'GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS key'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/["']?(api[_-]?key|token|secret|password|passwd|auth)["']?\s*[:=]\s*["'](?!\$\{)(?!<)[^"'\s]{16,}["']/i, 'hard-coded credential'],
];
const DANGEROUS_SCRIPT = /(deploy|release|publish|prod|production|reset|drop|destroy|nuke|purge|wipe|truncate|rollback)/i;
const HARMLESS_SCRIPT = /^(pre|post)|prepare|build|test|lint|check|preview|dry|local|dev|start|serve|watch|notes|changelog/i;

const CI_FILES = /^(\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml|azure-pipelines\.yml|bitbucket-pipelines\.yml|Jenkinsfile|\.buildkite\/pipeline\.ya?ml)$/;
const CI_RUNS_CHECKS = /\b(npm|pnpm|yarn|bun)( run)? (test|check|verify|validate|ci|lint|typecheck)\b|\b(npx )?(vitest|jest|mocha|playwright test|pytest|tox|nox|go test|go vet|cargo test|cargo clippy|mvn (-\S+ )*(test|verify)|gradlew? (test|check|build)|dotnet test|rspec|phpunit|make (test|check|ci|verify)|just (test|check|ci))\b/i;
const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|rb|php|cs|swift|dart|vue|svelte|scala|ex|exs|c|cc|cpp|h|hpp)$/i;
const TYPED_PROJECT_FILES = ['go.mod', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Package.swift', 'pubspec.yaml'];
const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/;
const ENV_TEMPLATE = /(^|\/)\.env\.(example|sample|template|dist|defaults)$/;
const ENV_LIBS = ['dotenv', 'python-dotenv', '@t3-oss/env-nextjs', '@t3-oss/env-core', 'envalid', 'pydantic-settings', 'django-environ'];
const AGENT_IGNORE_FILES = ['.cursorignore', '.geminiignore', '.aiexclude', '.codeiumignore', '.aiderignore'];

/** Whether the repo relies on environment variables: a template, a dotenv-style library or `.env` in .gitignore. */
async function usesEnvFiles(ctx: RepoContext): Promise<boolean> {
  if (ctx.files.some((f) => ENV_TEMPLATE.test(f) || ENV_FILE.test(f))) return true;
  if (ENV_LIBS.some((d) => ctx.deps.has(d))) return true;
  return /^\s*\/?\.env\b/m.test((await ctx.read('.gitignore')) ?? '');
}

function hasHooks(settings: Record<string, unknown> | null): boolean {
  const hooks = settings?.hooks;
  return !!hooks && typeof hooks === 'object' && Object.keys(hooks as object).length > 0;
}

function permissionLists(settings: Record<string, unknown> | null): { allow: string[]; deny: string[]; ask: string[] } {
  const p = (settings?.permissions ?? {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return { allow: arr(p.allow), deny: arr(p.deny), ask: arr(p.ask) };
}

interface PermissionStatus { tool: string; score: number; note: string; fix: string }

/** Shared permission settings for each agent the repo uses. Each scores 1 (allow + deny), 0.5 (only one side) or 0. */
async function permissionStatus(ctx: RepoContext): Promise<PermissionStatus[]> {
  const out: PermissionStatus[] = [];
  const lists = (allow: number, deny: number, tool: string, fix: string): PermissionStatus => ({
    tool,
    score: allow && deny ? 1 : allow || deny ? 0.5 : 0,
    note: allow || deny ? `${allow} allowed, ${deny} denied` : 'no permissions',
    fix,
  });

  if (ctx.dirSet.has('.claude') || ctx.instructions.some((i) => i.tool === 'Claude Code')) {
    const { allow, deny, ask } = permissionLists(ctx.claudeSettings);
    out.push(lists(allow.length + ask.length, deny.length, 'Claude Code', 'in .claude/settings.json, "allow" for tests and lint and "deny" for deploys, deletions and reading .env.'));
  }
  if (ctx.dirSet.has('.cursor') || ctx.fileSet.has('.cursorrules')) {
    const cli = await ctx.json<{ permissions?: { allow?: unknown[]; deny?: unknown[] } }>('.cursor/cli.json');
    out.push(lists(cli?.permissions?.allow?.length ?? 0, cli?.permissions?.deny?.length ?? 0, 'Cursor', 'in .cursor/cli.json, "permissions.allow" and "permissions.deny".'));
  }
  if (ctx.dirSet.has('.gemini') || ctx.instructions.some((i) => i.tool === 'Gemini')) {
    const g = await ctx.json<{ tools?: { allowed?: unknown[]; core?: unknown[]; exclude?: unknown[] }; coreTools?: unknown[]; excludeTools?: unknown[] }>('.gemini/settings.json');
    const allow = (g?.tools?.allowed?.length ?? 0) + (g?.tools?.core?.length ?? 0) + (g?.coreTools?.length ?? 0);
    const deny = (g?.tools?.exclude?.length ?? 0) + (g?.excludeTools?.length ?? 0);
    out.push(lists(allow, deny, 'Gemini CLI', 'in .gemini/settings.json, "tools.allowed" and "tools.exclude".'));
  }
  if (ctx.dirSet.has('.codex')) {
    const toml = (await ctx.read('.codex/config.toml')) ?? '';
    const approval = /^\s*approval_policy\s*=/m.test(toml);
    const sandbox = /^\s*sandbox_mode\s*=\s*["'](?!danger-full-access)/m.test(toml);
    out.push({
      tool: 'Codex',
      score: approval && sandbox ? 1 : approval || sandbox ? 0.5 : 0,
      note: approval || sandbox ? `${approval ? 'approval policy' : 'no approval policy'}, ${sandbox ? 'sandboxed' : 'no sandbox'}` : 'no permissions',
      fix: 'in .codex/config.toml, an "approval_policy" and a "sandbox_mode" other than danger-full-access.',
    });
  }
  return out;
}

export const agentSetupChecks: CheckDefinition[] = [
  // ───────────── 4. Verification loop ─────────────
  {
    id: 'verify-command',
    category: 'verification',
    title: 'One command to verify everything',
    weight: 6,
    why: 'The agent needs a quick way to know whether it broke something. A single command (lint + types + tests) documented in the instructions is the difference between an agent that corrects itself and one that hands you broken code.',
    run(ctx) {
      const scriptHit = ctx.scripts.find((s) => VERIFY_NAMES.includes(s.name));
      const makeHit = VERIFY_NAMES.find((n) => ctx.makeTargets.has(n) || ctx.justRecipes.has(n));
      const name = scriptHit?.name ?? makeHit;
      const documented = name ? new RegExp(`\\b${name.replace(/[:.]/g, '\\$&')}\\b`).test(ctx.instructionsText) : false;
      if (name && documented) return pass(`"${name}" exists and is documented in the instructions.`);
      const cmds = ctx.instructions.flatMap((i) => extractCommandCandidates(i.content)).map((c) => parseRunnerCommand(c)?.name ?? '');
      const parts = ['lint', 'test', 'typecheck', 'type-check', 'tsc', 'types'].filter((p) => cmds.some((c) => c.includes(p)));
      if (name) return partial(`"${name}" exists but the instructions do not mention it.`, { description: `Add to the instructions: "Before considering a task done, run \`${scriptHit ? `${ctx.packageManager ?? 'npm'} run ${name}` : `make ${name}`}\` and fix whatever fails".`, effort: 'quick' }, undefined, 0.6);
      const fixDesc = ctx.scripts.length || ctx.rootScripts.size
        ? `Create a "check" script that chains lint, typecheck and tests (for example "check": "${ctx.packageManager ?? 'npm'} run lint && ${ctx.packageManager ?? 'npm'} run typecheck && ${ctx.packageManager ?? 'npm'} test") and document it in the instructions.`
        : 'Create a "check" target in the Makefile (or your stack\'s equivalent) that runs lint, types and tests, and document it in the instructions.';
      if (parts.length >= 2) return partial(`There is no single command, although the instructions mention ${parts.join(', ')} separately.`, { description: fixDesc, effort: 'quick' }, undefined, 0.5);
      return fail('There is no command to verify changes.', { description: fixDesc, effort: 'quick' });
    },
  },
  {
    id: 'single-test-documented',
    category: 'verification',
    title: 'How to run a single test',
    weight: 4,
    why: 'Running the whole suite after every change is slow and expensive in tokens. If the agent knows how to run just the test it cares about, it iterates faster and with less noise.',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      if (SINGLE_TEST_PATTERNS.some((re) => re.test(ctx.instructionsText))) return pass('The instructions explain how to run a specific test or file.');
      const example = ctx.deps.has('vitest') ? 'npx vitest run path/to/file.test.ts' : ctx.deps.has('jest') ? 'npx jest path/to/file.test.ts' : ctx.deps.has('pytest') ? 'pytest path/test_x.py::test_name' : 'your test runner command with the file path';
      return fail('The instructions do not explain how to run a single test.', { description: `Add to the instructions how to run a specific test, for example: \`${example}\`.`, effort: 'quick' });
    },
  },
  {
    id: 'agent-hooks',
    category: 'verification',
    title: 'Hooks that validate automatically',
    weight: 5,
    why: 'With hooks, formatting or lint run on their own after every agent edit, without depending on the agent remembering. It is the cheapest safety net.',
    run(ctx) {
      if (hasHooks(ctx.claudeSettings)) return pass('There are hooks configured in .claude/settings.json.');
      const cursorHooks = ctx.fileSet.has('.cursor/hooks.json');
      if (cursorHooks) return pass('There are hooks configured for Cursor.');
      const gitHooks = ['.husky/pre-commit', 'lefthook.yml', '.lefthook.yml', '.pre-commit-config.yaml'].filter((f) => ctx.fileSet.has(f));
      const fix = { description: 'Add a PostToolUse hook for Edit/Write in .claude/settings.json that runs the formatter or the linter on the modified file (or the equivalent in your tool).', effort: 'quick' as const };
      if (gitHooks.length) return partial(`There are no agent hooks, but there are git hooks (${gitHooks.join(', ')}), which at least run on commit.`, fix, undefined, 0.5);
      return fail('There are no agent hooks or git hooks.', fix);
    },
  },

  {
    id: 'ci-verifies',
    category: 'verification',
    title: 'CI verifies every pull request',
    weight: 5,
    why: 'Agents open pull requests, often several at once. A CI that runs the tests on every PR is the safety net that stops what an agent breaks from reaching the main branch, even when nobody runs the checks by hand.',
    async run(ctx) {
      const configs = ctx.files.filter((f) => CI_FILES.test(f));
      if (!configs.length) {
        return fail('There is no CI configuration.', { description: 'Add a CI workflow (for example .github/workflows/ci.yml) that runs on pull_request and executes your verification command (lint, types and tests).', effort: 'medium' });
      }
      let prAndChecks = false;
      let checksOnly = false;
      for (const f of configs) {
        const raw = (await ctx.read(f)) ?? '';
        const runs = CI_RUNS_CHECKS.test(raw) || VERIFY_NAMES.some((n) => new RegExp(`\\b(run|make|just) ${n.replace(/[:.]/g, '\\$&')}\\b`).test(raw));
        // Only GitHub Actions declare their triggers in the file; the other CI systems run on merge requests by default.
        const onPr = !f.startsWith('.github/workflows/') || /\bpull_request(_target)?\b/.test(raw);
        if (runs && onPr) prAndChecks = true;
        else if (runs) checksOnly = true;
      }
      if (prAndChecks) return pass('CI runs the checks on every pull request.', configs);
      const fix = { description: 'Make the CI run on pull_request and execute the tests or the verification command, not only on pushes to the main branch.', effort: 'quick' as const };
      return partial(checksOnly ? 'There is CI that runs checks, but not on pull requests.' : 'There is CI, but it does not seem to run the tests or lint.', fix, configs);
    },
  },
  {
    id: 'fast-feedback',
    category: 'verification',
    title: 'Linter and type checking configured',
    weight: 5,
    why: 'A linter and a type checker tell the agent in seconds that something is wrong, long before the tests do. They are the fastest feedback loop an agent can get, and they catch most of the silly mistakes.',
    async run(ctx) {
      if (!ctx.files.some((f) => CODE_FILE.test(f))) return na('There is no source code to lint or type-check.');
      const pyproject = (await ctx.read('pyproject.toml')) ?? '';
      const goOrRust = ctx.fileSet.has('go.mod') || ctx.fileSet.has('Cargo.toml');
      const linter =
        ['eslint', '@biomejs/biome', 'oxlint', 'ruff', 'flake8', 'pylint', 'rubocop', 'standard', 'xo'].some((d) => ctx.deps.has(d)) ||
        ctx.files.some((f) => /(^|\/)(\.golangci\.ya?ml|\.rubocop\.yml|\.swiftlint\.yml|detekt\.yml|\.oxlintrc\.json|clippy\.toml)$/.test(f)) ||
        /\[tool\.(ruff|pylint|flake8)\]/.test(pyproject) ||
        goOrRust; // go vet and cargo clippy ship with the toolchain.
      const types =
        ctx.files.some((f) => /(^|\/)tsconfig(\.[\w-]+)?\.json$/.test(f) || /(^|\/)(mypy\.ini|\.mypy\.ini|pyrightconfig\.json)$/.test(f)) ||
        ctx.deps.has('typescript') || ctx.deps.has('mypy') || ctx.deps.has('pyright') ||
        /\[tool\.(mypy|pyright)\]/.test(pyproject) ||
        TYPED_PROJECT_FILES.some((f) => ctx.fileSet.has(f)) ||
        ctx.files.some((f) => /\.(csproj|fsproj)$/.test(f));
      if (linter && types) return pass('There is a linter and type checking.');
      const missing = [!linter && 'a linter (ESLint, Biome, Ruff…)', !types && 'type checking (TypeScript, mypy, pyright…)'].filter(Boolean).join(' and ');
      const fix = { description: `Configure ${missing}, add it to the verification command and mention it in the instructions.`, effort: 'medium' as const };
      return linter || types ? partial(`Missing ${missing}.`, fix) : fail(`There is no linter and no type checking.`, fix);
    },
  },

  // ───────────── 5. Agent tooling ─────────────
  {
    id: 'custom-commands',
    category: 'agent-tooling',
    title: 'Project-specific commands or skills',
    weight: 4,
    why: 'Repetitive tasks (creating an endpoint, preparing a release, reviewing a PR) go better with a command or skill that captures how they are done in this specific repo.',
    run(ctx) {
      const hits = ctx.files.filter((f) => /^\.claude\/(commands|skills|agents)\/.+\.md$/.test(f) || /^\.cursor\/commands\/.+\.md$/.test(f) || /^\.github\/prompts\/.+\.prompt\.md$/.test(f) || /^\.(agents?|claude)\/skills(\/|$)/.test(f) || /^\.codex\/prompts\/.+\.md$/.test(f) || /^\.github\/(agents\/.+\.agent|chatmodes\/.+\.chatmode)\.md$/.test(f) || /^\.gemini\/commands\/.+\.toml$/.test(f));
      if (hits.length) return pass(`${plural(hits.length, 'command, skill or subagent defined', 'commands, skills or subagents defined')}.`, hits.slice(0, 10));
      return fail('There are no project-specific commands, skills or subagents.', { description: 'Turn the task you repeat most into a command (for example .claude/commands/new-endpoint.md) with the steps and files to touch in this repo.', effort: 'medium' });
    },
  },
  {
    id: 'mcp-documented',
    category: 'agent-tooling',
    title: 'MCP servers configured and documented',
    weight: 3,
    why: 'If the repo shares MCP servers, the agent (and your team) should know what each one is for. Otherwise you end up with tools nobody uses or that get misused.',
    async run(ctx) {
      const configs = ['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json'].filter((f) => ctx.fileSet.has(f));
      if (!configs.length) return na('The repo does not share any MCP configuration.');
      const names = new Set<string>();
      for (const f of configs) {
        const json = await ctx.json<Record<string, Record<string, unknown>>>(f);
        for (const key of Object.keys(json?.mcpServers ?? json?.servers ?? {})) names.add(key);
      }
      if (!names.size) return pass(`MCP configuration present (${configs.join(', ')}).`);
      const undocumented = [...names].filter((n) => !ctx.instructionsLower.includes(n.toLowerCase()));
      if (!undocumented.length) return pass(`All ${names.size} MCP servers are mentioned in the instructions.`);
      const fix = { description: `Explain in the instructions what each MCP server is for: ${undocumented.join(', ')}.`, effort: 'quick' as const };
      return undocumented.length === names.size
        ? fail('No MCP server is documented in the instructions.', fix, undocumented)
        : partial(`${plural(undocumented.length, 'undocumented MCP server', 'undocumented MCP servers')}.`, fix, undocumented);
    },
  },
  {
    id: 'cloud-agent-env',
    category: 'agent-tooling',
    title: 'Reproducible environment for cloud agents',
    weight: 3,
    why: 'Cloud agents (Codex, the Copilot coding agent, Cursor background agents, Claude Code on the web) start from a clean machine. Without a defined environment and a list of the variables it needs, they waste the session installing things or cannot run the tests at all.',
    async run(ctx) {
      const envConfigs = ctx.files.filter((f) => /^(\.devcontainer\/(.+\/)?devcontainer\.json|\.devcontainer\.json|\.github\/workflows\/copilot-setup-steps\.ya?ml|\.cursor\/environment\.json|\.codex\/setup\.sh|\.claude\/setup\.sh)$/.test(f));
      const template = ctx.files.find((f) => ENV_TEMPLATE.test(f));
      const needsEnv = await usesEnvFiles(ctx);
      const details = [...envConfigs, ...(template ? [template] : [])];
      if (envConfigs.length && (!needsEnv || template)) return pass('There is a defined environment for agents that start from scratch.', details);
      if (envConfigs.length) {
        return partial('There is an environment for agents, but no template for the environment variables.', { description: 'Add a .env.example with every variable the project needs (names and dummy values, never real ones).', effort: 'quick' }, details);
      }
      const fix = { description: `Define the environment for cloud agents: a .devcontainer/devcontainer.json, or .github/workflows/copilot-setup-steps.yml for the Copilot coding agent${needsEnv && !template ? ', plus a .env.example with the variables the project needs' : ''}.`, effort: 'medium' as const };
      return template ? partial('The environment variables are documented, but there is no environment definition for cloud agents.', fix, details) : fail('There is nothing that lets an agent set up the project from scratch.', fix);
    },
  },
  {
    id: 'local-settings-ignored',
    category: 'safety',
    title: 'Personal settings kept out of the repo',
    weight: 2,
    why: 'Shared settings (permissions, hooks) belong in the repo; personal ones (CLAUDE.local.md, settings.local.json) do not. Mixing them imposes your preferences on the whole team or leaks local paths and data.',
    run(ctx) {
      const leaked = ctx.tracked.filter((f) => /(^|\/)CLAUDE\.local\.md$/.test(f) || f === '.claude/settings.local.json');
      if (leaked.length) return fail(`Personal settings are committed: ${leaked.join(', ')}.`, { description: `Remove ${leaked.join(', ')} from the repo (git rm --cached) and add them to .gitignore.`, effort: 'quick' });
      const usesClaude = ctx.dirSet.has('.claude') || ctx.instructions.some((i) => i.tool === 'Claude Code');
      if (!usesClaude) return na('The repo does not use Claude Code settings.');
      return pass('Personal settings are not in the repo.');
    },
  },

  // ───────────── 6. Context & noise ─────────────
  {
    id: 'generated-files',
    category: 'context-noise',
    title: 'No generated or heavy files in the repo',
    weight: 5,
    why: 'Builds, minified bundles and giant JSON files take up context and confuse the agent: it reads them, searches them and sometimes even edits them instead of the source code.',
    async run(ctx) {
      const generated = ctx.tracked.filter((f) => /(^|\/)(dist|build|out|\.next|\.nuxt|coverage|node_modules|__pycache__|\.turbo|target)\//.test(f) || /\.min\.(js|css)$/.test(f) || /\.(js|css)\.map$/.test(f) || /(^|\/)\.DS_Store$/.test(f));
      const heavy: string[] = [];
      for (const f of ctx.tracked) {
        if (/\.(lock|lockb)$|-lock\.(json|yaml)$|\.(png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|eot|mp[34]|wav|ogg|webm|mov|pdf|zip|gz|tgz|wasm|bin)$/i.test(f)) continue;
        const size = await ctx.source.size(f);
        if (size && size > 500_000) heavy.push(`${f} (${Math.round(size / 1024)} KB)`);
      }
      if (!generated.length && !heavy.length) return pass('No builds or huge text files are committed.');
      const details = [...generated.slice(0, 10).map((g) => `Generated: ${g}`), ...heavy.slice(0, 10).map((h) => `Heavy: ${h}`)];
      const dirs = [...new Set(generated.map((g) => g.split('/').slice(0, g.split('/').findIndex((p) => /^(dist|build|out|\.next|\.nuxt|coverage|node_modules|__pycache__|\.turbo|target)$/.test(p)) + 1).join('/')).filter(Boolean))];
      const fix = { description: `${generated.length ? `Remove the generated files from the repo (${dirs.slice(0, 4).join(', ') || generated.slice(0, 3).join(', ')}) with git rm -r --cached and add them to .gitignore. ` : ''}${heavy.length ? 'Move the huge text files out of the repo or exclude them from the agent (permissions.deny "Read(...)" in Claude Code, .cursorignore in Cursor).' : ''}`.trim(), effort: 'quick' as const };
      const msg = `${plural(generated.length, 'generated file', 'generated files')} and ${plural(heavy.length, 'heavy file', 'heavy files')} in the repo.`;
      if (generated.length > 20 || heavy.length > 10) return fail(msg, fix, details);
      return partial(msg, fix, details);
    },
  },
  {
    id: 'agent-ignore',
    category: 'context-noise',
    title: 'Data and fixtures excluded from the agent',
    weight: 3,
    why: 'Fixtures, datasets and snapshots are needed for the tests, but the agent should not read them to understand the code. Excluding them saves context and keeps it from getting lost.',
    run(ctx) {
      const noisy = ctx.tracked.filter((f) => /(^|\/)(fixtures?|__snapshots__|snapshots|testdata|data|datasets?|seeds?)\//.test(f) && /\.(json|csv|tsv|xml|sql|snap|txt|html)$/.test(f));
      if (noisy.length < 20) return na('There is no significant volume of data or fixtures.');
      const deny = permissionLists(ctx.claudeSettings).deny.filter((d) => d.startsWith('Read('));
      const ignoreFiles = ['.cursorignore', '.geminiignore', '.aiexclude', '.codeiumignore'].filter((f) => ctx.fileSet.has(f));
      if (deny.length || ignoreFiles.length) return pass(`There are exclusions for agents (${[...ignoreFiles, ...(deny.length ? ['Claude Code permissions.deny'] : [])].join(', ')}).`);
      const dirs = [...new Set(noisy.map((f) => f.split('/').slice(0, -1).join('/')))].slice(0, 5);
      const fix = { description: `Exclude ${dirs.join(', ')} with permissions.deny ("Read(./${dirs[0]}/**)") in .claude/settings.json and/or a .cursorignore.`, effort: 'quick' as const };
      const msg = `${noisy.length} data or fixture files not excluded from the agent.`;
      if (noisy.length < 200) return partial(msg, fix, dirs);
      return fail(msg, fix, dirs);
    },
  },

  // ───────────── 7. Safety ─────────────
  {
    id: 'permissions-configured',
    category: 'safety',
    title: 'Agent permissions configured',
    weight: 3,
    why: 'The allow and deny lists decide what the agent can do without asking. Without them, the agent either asks permission for everything or has free rein over what it should not touch.',
    async run(ctx) {
      const results = await permissionStatus(ctx);
      if (!results.length) return na('The repo does not use an agent with shared permissions (Claude Code, Codex, Cursor or Gemini CLI).');
      const score = results.reduce((n, r) => n + r.score, 0) / results.length;
      const details = results.map((r) => `${r.tool}: ${r.note}`);
      if (score === 1) return pass(`Permissions defined for ${results.map((r) => r.tool).join(', ')}.`, details);
      const missing = results.filter((r) => r.score < 1);
      const fix = { description: `Define what the agent may do without asking and what it must never do: ${missing.map((r) => r.fix).join(' ')}`, effort: 'quick' as const };
      if (score === 0) return fail('There are no shared permissions for the agent.', fix, details);
      return partial(`Permissions are incomplete for ${missing.map((r) => r.tool).join(', ')}.`, fix, details, score);
    },
  },
  {
    id: 'dangerous-scripts-flagged',
    category: 'safety',
    title: 'Dangerous scripts flagged',
    weight: 2,
    why: 'An agent in a hurry may run "deploy:prod" or "db:reset" if it sees them in package.json. Marking them as forbidden in the instructions or the permissions avoids nasty surprises.',
    run(ctx) {
      const risky = [...new Set([...ctx.scripts.map((s) => s.name), ...ctx.makeTargets, ...ctx.justRecipes].filter((n) => DANGEROUS_SCRIPT.test(n) && !HARMLESS_SCRIPT.test(n)))];
      if (!risky.length) return na('There are no scripts that look dangerous.');
      const deny = permissionLists(ctx.claudeSettings).deny.join(' ');
      const flagged = risky.filter((n) => deny.includes(n) || new RegExp(`(never|do not|don't|nunca|no (ejecutes|lances|uses)|prohibid)[^\\n]{0,80}${n.replace(/[:.]/g, '\\$&')}|${n.replace(/[:.]/g, '\\$&')}[^\\n]{0,80}(never|do not|nunca|prohibid|forbidden|only humans|solo humanos)`, 'i').test(ctx.instructionsText));
      const missing = risky.filter((n) => !flagged.includes(n));
      if (!missing.length) return pass(`All ${risky.length} dangerous scripts are flagged.`);
      const fix = { description: `State in the instructions that the agent must never run ${missing.map((m) => `"${m}"`).join(', ')}, and add them to permissions.deny (for example "Bash(npm run ${missing[0]}:*)").`, effort: 'quick' as const };
      return flagged.length ? partial(`${plural(missing.length, 'dangerous script not flagged', 'dangerous scripts not flagged')}.`, fix, missing) : fail(`There ${missing.length === 1 ? 'is' : 'are'} ${plural(missing.length, 'dangerous script', 'dangerous scripts')} not flagged.`, fix, missing);
    },
  },
  {
    id: 'no-secrets-in-agent-config',
    category: 'safety',
    title: 'No secrets in agent configuration',
    weight: 2,
    why: 'Instructions and MCP configuration are shared with the team and sent to the model in every session. A key written there is exposed twice.',
    async run(ctx) {
      const targets = [...ctx.instructions.map((i) => i.path), ...['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json', '.claude/settings.json'].filter((f) => ctx.fileSet.has(f))];
      if (!targets.length) return na('There is no agent configuration to review.');
      const findings: string[] = [];
      for (const f of targets) {
        const content = (await ctx.read(f)) ?? '';
        for (const [re, label] of SECRET_PATTERNS) if (re.test(content)) findings.push(`${f}: possible ${label}`);
      }
      if (!findings.length) return pass('No secrets found in the instructions or the MCP configuration.');
      // biome-ignore lint/suspicious/noTemplateCurlyInString: "${GITHUB_TOKEN}" is the literal syntax the user should write in .mcp.json.
      return fail(`Possible secrets in ${plural(new Set(findings.map((x) => x.split(':')[0])).size, 'agent configuration file', 'agent configuration files')}.`, { description: 'Replace the values with environment variables (for example "${GITHUB_TOKEN}" in .mcp.json), rotate the exposed keys and review the git history.', effort: 'quick' }, findings);
    },
  },
  {
    id: 'secrets-protected',
    category: 'safety',
    title: 'Environment files kept away from git and the agent',
    weight: 3,
    why: 'An agent that reads .env sends those keys to the model, and one that commits it publishes them. The values belong out of git and out of the agent\'s reach; it only needs the variable names.',
    async run(ctx) {
      if (!(await usesEnvFiles(ctx))) return na('The repo does not use .env files.');
      const committed = ctx.tracked.filter((f) => ENV_FILE.test(f) && !ENV_TEMPLATE.test(f));
      if (committed.length) {
        return fail(`Environment files are committed: ${committed.join(', ')}.`, { description: `Remove ${committed.join(', ')} from the repo (git rm --cached), add .env* to .gitignore, rotate the keys they contained and review the git history.`, effort: 'quick' }, committed);
      }
      const gitignored = /^\s*\/?\.env\b/m.test((await ctx.read('.gitignore')) ?? '');
      const denyRead = permissionLists(ctx.claudeSettings).deny.some((d) => /^Read\([^)]*\.env/.test(d));
      const ignoreFiles: string[] = [];
      for (const f of AGENT_IGNORE_FILES) if (/^\s*\/?\.env\b/m.test((await ctx.read(f)) ?? '')) ignoreFiles.push(f);
      const agentBlocked = denyRead || ignoreFiles.length > 0;
      const fix = { description: 'Keep .env out of the agent\'s reach: add "Read(./.env*)" to permissions.deny in .claude/settings.json and/or .env to .cursorignore.', effort: 'quick' as const };
      if (gitignored && agentBlocked) return pass(`.env is ignored by git and blocked for the agent (${[...(denyRead ? ['Claude Code permissions.deny'] : []), ...ignoreFiles].join(', ')}).`);
      if (gitignored) return partial('.env is ignored by git, but nothing stops the agent from reading it.', fix);
      return fail('.env is not in .gitignore.', { description: 'Add .env* (except .env.example) to .gitignore and block reading it for the agent with permissions.deny "Read(./.env*)".', effort: 'quick' });
    },
  },
];
