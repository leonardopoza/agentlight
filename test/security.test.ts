import { mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalSource } from '../src/engine/source.js';
import { AccessError, loadAllowedRoots, resolveRepoRoot } from '../src/security.js';
import { makeRepo } from './helpers.js';

describe('resolveRepoRoot', () => {
  it('returns the repo root even when a subfolder is passed', async () => {
    const dir = makeRepo({ 'src/a.ts': 'x' });
    expect(await resolveRepoRoot(path.join(dir, 'src'), [])).toBe(dir);
  });

  it('rechaza rutas relativas', async () => {
    await expect(resolveRepoRoot('src', [])).rejects.toBeInstanceOf(AccessError);
  });

  it('rejects folders that are not git repos', async () => {
    const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'no-git-')));
    await expect(resolveRepoRoot(dir, [])).rejects.toThrow(/git/);
  });

  it('rejects repos outside the allowed folders', async () => {
    const allowed = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'allowed-')));
    const repo = makeRepo({ 'a.txt': 'x' });
    await expect(resolveRepoRoot(repo, [allowed])).rejects.toThrow(/outside the folders allowed/);
  });

  it('accepts repos inside the allowed folders', async () => {
    const repo = makeRepo({ 'a.txt': 'x' });
    const roots = await loadAllowedRoots([path.dirname(repo)], {});
    expect(await resolveRepoRoot(repo, roots)).toBe(repo);
  });
});

describe('LocalSource', () => {
  it('does not read files outside the repo through symlinks', async () => {
    const outside = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'outside-')));
    writeFileSync(path.join(outside, 'secret.txt'), 'TOP SECRET');
    const repo = makeRepo({ 'a.txt': 'x' });
    symlinkSync(path.join(outside, 'secret.txt'), path.join(repo, 'link.txt'));
    const src = new LocalSource(repo);
    expect(await src.readFile('link.txt')).toBeNull();
    expect(await src.readFile('../' + path.basename(outside) + '/secret.txt')).toBeNull();
    expect(await src.readFile(path.join(outside, 'secret.txt'))).toBeNull();
    expect(await src.readFile('a.txt')).toBe('x');
  });
});
