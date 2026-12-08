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
    const r = await report(makeRepo({ ...GOOD_REPO, '.mcp.json': JSON.stringify({ mcpServers: { github: { env: { GITHUB_TOKEN: 'ghp_' + 'a'.repeat(36) } } } }) }));
    const c = check(r, 'no-secrets-in-agent-config');
    expect(c.status).toBe('fail');
    expect(JSON.stringify(c)).not.toContain('a'.repeat(36));
  });

  it('accepts environment variables in .mcp.json', async () => {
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
