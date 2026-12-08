import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FileSource } from '../engine/source.js';
import type { Report } from '../engine/types.js';
import { renderWrappedPng } from './render.js';
import { computeWrapped, type WrappedStats } from './stats.js';

export type { WrappedStats } from './stats.js';

/** Default: ~/Downloads (easy to find and never inside the repo, so it cannot be committed by accident). */
export function defaultWrappedPath(repoName: string): string {
  const downloads = path.join(os.homedir(), 'Downloads');
  const dir = existsSync(downloads) ? downloads : os.tmpdir();
  const safe = repoName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60) || 'repo';
  return path.join(dir, `agentlight-wrapped-${safe}.png`);
}

export async function createWrapped(source: FileSource, report: Report, opts: { before?: number; out?: string } = {}): Promise<{ stats: WrappedStats; png: Buffer; file: string }> {
  const stats = await computeWrapped(source, report, { before: opts.before });
  const png = await renderWrappedPng(stats);
  const file = path.resolve(opts.out ?? defaultWrappedPath(report.repo.name));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, png);
  return { stats, png, file };
}
