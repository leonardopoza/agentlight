import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseRunnerCommand } from '../src/engine/checks/helpers.js';
import { check, commit, GOOD_AGENTS_MD, GOOD_REPO, makeRepo, report } from './helpers.js';

describe('parseRunnerCommand', () => {
  it.each([
    ['npm run e2e', { kind: 'script', name: 'e2e' }],
    ['npm test', { kind: 'script', name: 'test' }],
    ['pnpm lint', { kind: 'script', name: 'lint' }],
    ['pnpm --filter api build', { kind: 'script', name: 'build' }],
    ['yarn workspace web dev', { kind: 'script', name: 'dev' }],
    ['bun run typecheck', { kind: 'script', name: 'typecheck' }],
    ['make check', { kind: 'make', name: 'check' }],
    ['CI=1 npm run test -- --watch', { kind: 'script', name: 'test' }],
  ])('%s', (cmd, expected) => {
    expect(parseRunnerCommand(cmd)).toMatchObject(expected);
  });

  it.each(['pnpm install', 'npm install', 'yarn add zod', 'bun index.ts', 'git status', 'npx vitest', 'make -C sub build'])('ignores %s', (cmd) => {
    expect(parseRunnerCommand(cmd)).toBeNull();
  });
});

describe('repo without configuration', () => {
  it('scores low and asks to create the instructions', async () => {
    const r = await report(makeRepo({ 'README.md': '# hello\n', 'index.js': 'console.log(1)\n' }));
    expect(r.score).toBeLessThan(25);
    expect(r.level).toBe('hostile');
    expect(check(r, 'instructions-exist').status).toBe('fail');
    expect(check(r, 'commands-valid').status).toBe('fail');
    expect(r.fixPlan[0]?.checkId).toBe('instructions-exist');
  });
});

describe('well-configured repo', () => {
  it('reaches agentlight', async () => {
    const r = await report(makeRepo(GOOD_REPO));
    const notPassing = r.checks.filter((c) => c.status === 'fail' || c.status === 'partial').map((c) => `${c.id}: ${c.message}`);
    expect(notPassing).toEqual([]);
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.level).toBe('agentlight');
    expect(r.detected.packageManager).toBe('pnpm');
  });

  it('detects that CLAUDE.md reuses AGENTS.md', async () => {
    const r = await report(makeRepo(GOOD_REPO));
    expect(check(r, 'multi-tool-consistency').status).toBe('pass');
  });

  it('also recognises instructions written in Spanish', async () => {
    const es = ['# Acme', '', '## Comandos', '', '`pnpm check`', '', '## Estructura', '', '- `src/orders/`: pedidos.', '', '## Convenciones', '', '- Valida con `zod`.', '', '## Límites', '', '- Nunca toques `prisma/migrations/`.', '', '## Antes de terminar', '', 'Verifica que `pnpm check` pasa. Para lanzar un solo test: `pnpm vitest run src/orders/orders.test.ts`.'].join('\n');
    const r = await report(makeRepo({ ...GOOD_REPO, 'AGENTS.md': es }));
    expect(check(r, 'instructions-sections').status).toBe('pass');
    expect(check(r, 'single-test-documented').status).toBe('pass');
  });
});

describe('outdated instructions', () => {
  const stale = GOOD_AGENTS_MD
    .replace('pnpm test           # all tests (Vitest)', 'npm run e2e\nnpm test           # all tests with Jest')
    .replace('`src/db/`', '`src/legacy/`')
    .replace('`pnpm vitest run src/orders/orders.test.ts`', '`npx jest src/orders/orders.test.ts`');

  it('detects commands, paths and technologies that do not match', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, 'AGENTS.md': stale }));
    const cmds = check(r, 'commands-valid');
    expect(cmds.status).not.toBe('pass');
    expect(cmds.details?.join(' ')).toContain('e2e');

    const paths = check(r, 'paths-valid');
    expect(paths.status).not.toBe('pass');
    expect(paths.details?.join(' ')).toContain('src/legacy/');

    const tech = check(r, 'tech-consistency');
    expect(tech.status).not.toBe('pass');
    expect(tech.details?.join(' ')).toMatch(/Jest/);
  });

  it('flags instructions as stale when a lot of code came after them', async () => {
    const dir = makeRepo(GOOD_REPO);
    for (let i = 0; i < 3; i++) commit(dir, { [`billing/f${i}.ts`]: `export const v${i} = ${i};\n`, [`payments/p${i}.ts`]: 'export {};\n' }, `feat ${i}`);
    const r = await report(dir);
    const c = check(r, 'instructions-staleness');
    expect(c.status).toBe('partial');
    expect(c.details?.join(' ')).toMatch(/billing|payments/);
  });
});

describe('instruction quality', () => {
  it('penalises generic instructions', async () => {
    const generic = ['# Rules', '', 'You are an expert developer.', 'Write clean code.', 'Follow best practices.', 'Be careful with changes.', 'Keep the code simple.', ...Array(20).fill('Make it nice.')].join('\n');
    const r = await report(makeRepo({ 'AGENTS.md': generic, 'package.json': '{"scripts":{"test":"node --test"}}' }));
    expect(check(r, 'instructions-specific').status).toBe('fail');
  });

  it('warns about independent instructions per tool', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, 'CLAUDE.md': '# Own rules\n\nUse `npm run test`.\n' }));
    expect(check(r, 'multi-tool-consistency').status).toBe('fail');
  });
});

describe('safety', () => {
  it('detects secrets in the MCP configuration without showing them', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, '.mcp.json': JSON.stringify({ mcpServers: { github: { env: { GITHUB_TOKEN: `ghp_${'a'.repeat(36)}` } } } }) }));
    const c = check(r, 'no-secrets-in-agent-config');
    expect(c.status).toBe('fail');
    expect(JSON.stringify(c)).not.toContain('a'.repeat(36));
  });

  it('accepts environment variables in .mcp.json', async () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: an environment variable reference, as written in .mcp.json.
    const r = await report(makeRepo({ ...GOOD_REPO, '.mcp.json': JSON.stringify({ mcpServers: { github: { env: { GITHUB_TOKEN: '${GITHUB_TOKEN}' } } } }) }));
    expect(check(r, 'no-secrets-in-agent-config').status).toBe('pass');
  });

  it('asks to flag dangerous scripts', async () => {
    const md = GOOD_AGENTS_MD.replace('- Never run `pnpm deploy:prod`: deployments are done only by humans.\n', '');
    const settings = JSON.stringify({ permissions: { allow: ['Bash(pnpm test)'], deny: ['Read(./.env)'] } });
    const r = await report(makeRepo({ ...GOOD_REPO, 'AGENTS.md': md, '.claude/settings.json': settings }));
    expect(check(r, 'dangerous-scripts-flagged').status).toBe('fail');
  });

  it('detects committed personal settings', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, '.gitignore': 'node_modules\n', '.claude/settings.local.json': '{}' }));
    expect(check(r, 'local-settings-ignored').status).toBe('fail');
  });
});

describe('verification loop', () => {
  const without = (...keys: string[]) => Object.fromEntries(Object.entries(GOOD_REPO).filter(([k]) => !keys.includes(k)));

  it('CI: passes when it runs the checks on pull requests', async () => {
    expect(check(await report(makeRepo(GOOD_REPO)), 'ci-verifies').status).toBe('pass');
  });

  it('CI: fails without CI and is partial when it only runs on push', async () => {
    expect(check(await report(makeRepo(without('.github/workflows/ci.yml'))), 'ci-verifies').status).toBe('fail');
    const pushOnly = 'on:\n  push:\n    branches: [main]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pnpm test\n';
    expect(check(await report(makeRepo({ ...GOOD_REPO, '.github/workflows/ci.yml': pushOnly })), 'ci-verifies').status).toBe('partial');
  });

  it('fast feedback: passes with a linter and types, partial with only one', async () => {
    expect(check(await report(makeRepo(GOOD_REPO)), 'fast-feedback').status).toBe('pass');
    const pkg = JSON.parse(GOOD_REPO['package.json']!);
    delete pkg.devDependencies.typescript;
    const r = await report(makeRepo({ ...GOOD_REPO, 'package.json': JSON.stringify(pkg) }));
    expect(check(r, 'fast-feedback').status).toBe('partial');
    expect(check(r, 'fast-feedback').message).toContain('type checking');
  });

  it('fast feedback: fails with neither, and is n/a without code', async () => {
    expect(check(await report(makeRepo({ 'AGENTS.md': GOOD_AGENTS_MD, 'app.js': 'x' })), 'fast-feedback').status).toBe('fail');
    expect(check(await report(makeRepo({ 'README.md': '# Docs' })), 'fast-feedback').status).toBe('n/a');
  });
});

describe('cloud agents', () => {
  it('passes with a devcontainer and an env template', async () => {
    expect(check(await report(makeRepo(GOOD_REPO)), 'cloud-agent-env').status).toBe('pass');
  });

  it('is partial without the env template and fails with nothing', async () => {
    const noTemplate = Object.fromEntries(Object.entries(GOOD_REPO).filter(([k]) => k !== '.env.example'));
    expect(check(await report(makeRepo(noTemplate)), 'cloud-agent-env').status).toBe('partial');
    const nothing = Object.fromEntries(Object.entries(noTemplate).filter(([k]) => k !== '.devcontainer/devcontainer.json'));
    expect(check(await report(makeRepo(nothing)), 'cloud-agent-env').status).toBe('fail');
  });

  it('accepts the Copilot coding agent setup steps', async () => {
    const files = Object.fromEntries(Object.entries(GOOD_REPO).filter(([k]) => k !== '.devcontainer/devcontainer.json'));
    const r = await report(makeRepo({ ...files, '.github/workflows/copilot-setup-steps.yml': 'jobs:\n  copilot-setup-steps:\n    steps:\n      - run: pnpm install\n' }));
    expect(check(r, 'cloud-agent-env').status).toBe('pass');
  });
});

describe('secrets', () => {
  it('passes when .env is ignored by git and blocked for the agent', async () => {
    expect(check(await report(makeRepo(GOOD_REPO)), 'secrets-protected').status).toBe('pass');
  });

  it('is partial when the agent can still read .env', async () => {
    const settings = JSON.parse(GOOD_REPO['.claude/settings.json']!);
    settings.permissions.deny = ['Bash(pnpm deploy:prod:*)'];
    const r = await report(makeRepo({ ...GOOD_REPO, '.claude/settings.json': JSON.stringify(settings) }));
    expect(check(r, 'secrets-protected').status).toBe('partial');
  });

  it('fails when an env file is committed, without showing its content', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, '.env.production': 'API_KEY=super-secret-value-123\n' }));
    const c = check(r, 'secrets-protected');
    expect(c.status).toBe('fail');
    expect(JSON.stringify(c)).toContain('.env.production');
    expect(JSON.stringify(c)).not.toContain('super-secret-value-123');
  });

  it('is n/a when the repo does not use env files', async () => {
    expect(check(await report(makeRepo({ 'AGENTS.md': GOOD_AGENTS_MD, 'index.js': 'x' })), 'secrets-protected').status).toBe('n/a');
  });
});

describe('permissions for other agents', () => {
  it('understands Codex: sandbox and approval policy pass, full access does not', async () => {
    const base = { 'AGENTS.md': GOOD_AGENTS_MD, 'index.js': 'x' };
    const ok = await report(makeRepo({ ...base, '.codex/config.toml': 'approval_policy = "on-request"\nsandbox_mode = "workspace-write"\n' }));
    expect(check(ok, 'permissions-configured').status).toBe('pass');
    const open = await report(makeRepo({ ...base, '.codex/config.toml': 'approval_policy = "never"\nsandbox_mode = "danger-full-access"\n' }));
    expect(check(open, 'permissions-configured').status).toBe('partial');
  });

  it('understands Cursor: fails without permissions in .cursor/cli.json', async () => {
    const base = { 'AGENTS.md': GOOD_AGENTS_MD, '.cursor/rules/main.mdc': 'Use pnpm.\n' };
    expect(check(await report(makeRepo(base)), 'permissions-configured').status).toBe('fail');
    const r = await report(makeRepo({ ...base, '.cursor/cli.json': JSON.stringify({ permissions: { allow: ['Shell(pnpm test)'], deny: ['Read(.env*)'] } }) }));
    expect(check(r, 'permissions-configured').status).toBe('pass');
  });

  it('recognises Copilot custom agents as project-specific tooling', async () => {
    const r = await report(makeRepo({ 'AGENTS.md': GOOD_AGENTS_MD, '.github/agents/reviewer.agent.md': 'Review PRs.\n' }));
    expect(check(r, 'custom-commands').status).toBe('pass');
  });
});

describe('noise', () => {
  it('detects committed builds', async () => {
    const r = await report(makeRepo({ ...GOOD_REPO, 'dist/index.js': 'x', 'dist/index.js.map': 'x' }));
    expect(check(r, 'generated-files').status).toBe('partial');
  });
});

describe('AI usage (informational)', () => {
  it('counts AI co-authored commits without affecting the score', async () => {
    const dir = makeRepo(GOOD_REPO);
    const before = (await report(dir)).score;
    commit(dir, { 'src/x.ts': 'export {};\n' }, 'feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>');
    const r = await report(dir);
    expect(r.aiUsage.aiCommits).toBe(1);
    expect(r.aiUsage.tools).toContain('Claude');
    expect(r.score).toBe(before);
  });
});

describe('version', () => {
  it('matches package.json', async () => {
    const { VERSION } = await import('../src/engine/index.js');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });
});
