import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { simpleGit } from 'simple-git';
import type { Report } from './engine/types.js';
import type { WrappedStats } from './wrapped/stats.js';

const run = promisify(execFile);

/**
 * What a publication sends. On purpose it contains no code, no file names and no paths:
 * only scores, statuses and the repo's public identifier (when not anonymous).
 */
export interface PublishPayload {
  schema: 'agentlight/publish@1';
  tool: { name: 'agentlight'; version: string };
  repo: { host: 'github.com'; slug: string } | null;
  anonymous: boolean;
  score: number;
  level: string;
  categories: Array<{ id: string; score: number; weight: number }>;
  checks: Array<{ id: string; status: string }>;
  stack: { packageManager: string | null; agentTools: string[] };
  wrapped: { archetype: string; aiPercent: number; favoriteHour: number | null; before?: number } | null;
}

export async function detectGithubSlug(root: string): Promise<string | null> {
  try {
    const url = (await simpleGit({ baseDir: root }).remote(['get-url', 'origin'])) ?? '';
    const m = /github\.com[:/]+([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?\s*$/.exec(url.trim());
    return m ? `${m[1]}/${m[2]}` : null;
  } catch {
    return null;
  }
}

export function buildPayload(report: Report, slug: string | null, opts: { anonymous: boolean; wrapped?: WrappedStats }): PublishPayload {
  const anonymous = opts.anonymous || !slug;
  return {
    schema: 'agentlight/publish@1',
    tool: report.tool,
    repo: anonymous ? null : { host: 'github.com', slug: slug! },
    anonymous,
    score: report.score,
    level: report.level,
    categories: report.categories.map((c) => ({ id: c.id, score: c.score, weight: c.weight })),
    checks: report.checks.map((c) => ({ id: c.id, status: c.status })),
    stack: { packageManager: report.detected.packageManager, agentTools: report.detected.agentTools },
    wrapped: opts.wrapped
      ? { archetype: opts.wrapped.archetype.id, aiPercent: opts.wrapped.aiPercent, favoriteHour: opts.wrapped.favoriteHour, before: opts.wrapped.before }
      : null,
  };
}

export function describePayload(p: PublishPayload): string {
  return [
    'This is exactly what would be sent:',
    `  repo:        ${p.repo ? `${p.repo.host}/${p.repo.slug}` : 'anonymous (not shown in the ranking, only counts towards statistics)'}`,
    `  score:       ${p.score} (${p.level})`,
    `  categories:  ${p.categories.map((c) => `${c.id} ${c.score}/${c.weight}`).join(', ')}`,
    `  stack:       ${[p.stack.packageManager, ...p.stack.agentTools].filter(Boolean).join(', ') || '—'}`,
    ...(p.wrapped ? [`  wrapped:     archetype ${p.wrapped.archetype}, ${p.wrapped.aiPercent}% AI commits, favourite hour ${p.wrapped.favoriteHour ?? '—'}`] : []),
    'Code, file names and paths are never sent.',
  ].join('\n');
}

/** A GitHub token lets the ranking verify that you can push to the repo. Taken from GITHUB_TOKEN or the GitHub CLI. */
export async function githubToken(env = process.env): Promise<string | null> {
  if (env['GITHUB_TOKEN']) return env['GITHUB_TOKEN'];
  try {
    const { stdout } = await run('gh', ['auth', 'token'], { timeout: 5000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export type PublishResult =
  | { status: 'not-open'; savedTo: string }
  | { status: 'sent'; url?: string; message?: string }
  | { status: 'error'; message: string };

/**
 * Sends the payload. Only called after an explicit confirmation.
 * While there is no ranking server (AGENTLIGHT_API not set) it saves the payload locally instead.
 */
export async function sendPayload(payload: PublishPayload, env = process.env): Promise<PublishResult> {
  const api = env['AGENTLIGHT_API']?.replace(/\/+$/, '');
  if (!api) {
    const file = path.join(os.tmpdir(), `agentlight-publish-${Date.now()}.json`);
    await fs.writeFile(file, JSON.stringify(payload, null, 2));
    return { status: 'not-open', savedTo: file };
  }
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': `agentlight/${payload.tool.version}` };
  if (!payload.anonymous) {
    const token = await githubToken(env);
    if (!token) return { status: 'error', message: 'To publish under the repo name, GitHub has to verify that the repo is yours. Sign in with `gh auth login` or export GITHUB_TOKEN, or publish anonymously with --anonymous.' };
    headers['authorization'] = `Bearer ${token}`;
  }
  try {
    const res = await fetch(`${api}/v1/publish`, { method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text);
    } catch {
      // Non-JSON answers are shown as plain text below.
    }
    // The answer is data to show, never something to execute.
    if (!res.ok) return { status: 'error', message: `The ranking answered ${res.status}: ${String(body['message'] ?? text).slice(0, 300)}` };
    return { status: 'sent', url: typeof body['url'] === 'string' ? body['url'] : undefined, message: typeof body['message'] === 'string' ? body['message'] : undefined };
  } catch (err) {
    return { status: 'error', message: `Could not reach the ranking: ${(err as Error).message}` };
  }
}
