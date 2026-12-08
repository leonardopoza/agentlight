import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalSource } from '../src/engine/source.js';
import { buildPayload, sendPayload } from '../src/publish.js';
import { findRepos, resolveTarget } from '../src/repos.js';
import { computeWrapped, pickArchetype } from '../src/wrapped/stats.js';
import { createWrapped } from '../src/wrapped/index.js';
import { commit, git, GOOD_REPO, makeRepo, report } from './helpers.js';

describe('repos by name', () => {
  it('finds repos and resolves them by name', async () => {
    const parent = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'projects-')));
    const a = makeRepo({ 'a.txt': 'x' });
    const target = path.join(parent, 'argus');
    git(parent, ['clone', '-q', a, target]);
    const repos = await findRepos([parent]);
    expect(repos.map((r) => r.name)).toEqual(['argus']);
    expect(await resolveTarget('argus', [parent])).toBe(target);
    expect(await resolveTarget('ARG', [parent])).toBe(target);
    expect(await resolveTarget(undefined, [parent], '/somewhere')).toBe('/somewhere');
  });

  it('without allowed folders, also looks in the usual code folders under home', async () => {
    const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'home-')));
    const cwd = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'elsewhere-')));
    const target = path.join(home, 'Developer', 'personal', 'argus');
    git(home, ['clone', '-q', makeRepo({ 'a.txt': 'x' }), target]);
    expect(await resolveTarget('argus', [], cwd, home)).toBe(target);
    // With allowed folders set, only those are searched.
    await expect(resolveTarget('argus', [cwd], cwd, home)).rejects.toThrow(/No repo called "argus"/);
  });

  it('explains what to do when no repo has that name', async () => {
    const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'home-')));
    const cwd = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'elsewhere-')));
    await expect(resolveTarget('nope', [], cwd, home)).rejects.toThrow(/full path, or set AGENTLIGHT_ROOTS/);
  });

  it('keeps relative paths that exist', async () => {
    const cwd = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'cwd-')));
    expect(await resolveTarget('../x/y', [], cwd)).toBe(path.resolve(cwd, '../x/y'));
    expect(await resolveTarget('.', [], cwd)).toBe(cwd);
  });
});

describe('wrapped', () => {
  it('computes stats and archetype from the repo', async () => {
    const dir = makeRepo({ ...GOOD_REPO, 'src/big.ts': '// TODO: clean up\n'.repeat(50) });
    commit(dir, { 'src/x.ts': 'export {};\n' }, 'feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>');
    const r = await report(dir);
    const s = await computeWrapped(new LocalSource(dir), r, { before: 40 });
    expect(s.before).toBe(40);
    expect(s.todos).toBeGreaterThanOrEqual(50);
    expect(s.monster?.file).toBe('src/big.ts');
    expect(s.aiPercent).toBe(50);
    expect(s.favoriteHour).not.toBeNull();
    expect(pickArchetype(r).id).toBe('agentlight');
  });

  it('generates a valid PNG', async () => {
    const dir = makeRepo(GOOD_REPO);
    const out = path.join(realpathSync(mkdtempSync(path.join(os.tmpdir(), 'wrapped-'))), 'card.png');
    const { file, png } = await createWrapped(new LocalSource(dir), await report(dir), { out });
    expect(file).toBe(out);
    expect(existsSync(out)).toBe(true);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  }, 30_000);

  it('the lone wolf: repo without instructions', async () => {
    const r = await report(makeRepo({ 'index.js': 'x' }));
    expect(pickArchetype(r).id).toBe('lone-wolf');
  });
});

describe('publish', () => {
  it('does not include code, paths or file names', async () => {
    const dir = makeRepo({ ...GOOD_REPO, 'src/secret-plan.ts': 'export const plan = "x";\n' });
    const r = await report(dir);
    const p = buildPayload(r, 'acme/api', { anonymous: false, wrapped: await computeWrapped(new LocalSource(dir), r) });
    const json = JSON.stringify(p);
    expect(p.repo).toEqual({ host: 'github.com', slug: 'acme/api' });
    expect(json).not.toContain(dir);
    expect(json).not.toContain('secret-plan');
    expect(json).not.toContain('src/');
  });

  it('without a GitHub remote it is published anonymously', async () => {
    const r = await report(makeRepo(GOOD_REPO));
    const p = buildPayload(r, null, { anonymous: false });
    expect(p.anonymous).toBe(true);
    expect(p.repo).toBeNull();
  });

  it('without a ranking server it sends nothing and saves the preview', async () => {
    const r = await report(makeRepo(GOOD_REPO));
    const res = await sendPayload(buildPayload(r, null, { anonymous: true }), {});
    expect(res.status).toBe('not-open');
    if (res.status === 'not-open') expect(JSON.parse(readFileSync(res.savedTo, 'utf8')).schema).toBe('agentlight/publish@1');
  });

  it('sends to the ranking (test server) when confirmed', async () => {
    const port = 18787 + Math.floor(Math.random() * 1000);
    const server = spawn(process.execPath, ['scripts/mock-ranking.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve) => server.stdout!.once('data', () => resolve()));
    try {
      const r = await report(makeRepo(GOOD_REPO));
      const env = { AGENTLIGHT_API: `http://localhost:${port}`, GITHUB_TOKEN: 'test-token' };
      const named = await sendPayload(buildPayload(r, 'acme/api', { anonymous: false }), env);
      expect(named).toMatchObject({ status: 'sent' });
      const anon = await sendPayload(buildPayload(r, null, { anonymous: true }), { AGENTLIGHT_API: env.AGENTLIGHT_API });
      expect(anon).toMatchObject({ status: 'sent' });
    } finally {
      server.kill();
    }
  });
});
