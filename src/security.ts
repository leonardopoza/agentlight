import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { isInside } from './engine/source.js';

export class AccessError extends Error {}

/**
 * Folders the server may analyse. Empty means "any git repository on this machine".
 * Set them as CLI arguments (`agentlight mcp ~/code ~/work`) or with AGENTLIGHT_ROOTS
 * (separated by the OS path delimiter).
 */
export async function loadAllowedRoots(args: string[], env = process.env): Promise<string[]> {
  const raw = [...args, ...(env['AGENTLIGHT_ROOTS'] ?? '').split(path.delimiter)].map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const r of raw) {
    const expanded = r.startsWith('~') ? path.join(os.homedir(), r.slice(1)) : r;
    try {
      out.push(await fs.realpath(path.resolve(expanded)));
    } catch {
      // A root that does not exist simply grants nothing.
    }
  }
  return [...new Set(out)];
}

/**
 * Turns whatever path the agent sends into a safe repo root:
 * absolute, real (symlinks resolved), a directory inside a git work tree,
 * never the filesystem root or the home folder itself, and inside the allowed roots if any.
 */
export async function resolveRepoRoot(input: string, allowedRoots: string[]): Promise<string> {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) throw new AccessError('Empty or invalid path.');
  const expanded = input.startsWith('~') ? path.join(os.homedir(), input.slice(1)) : input;
  if (!path.isAbsolute(expanded)) throw new AccessError('Use an absolute path to the repository.');

  let real: string;
  try {
    real = await fs.realpath(expanded);
  } catch {
    throw new AccessError(`The path does not exist: ${input}`);
  }
  if (!(await fs.stat(real)).isDirectory()) throw new AccessError('The path must be a folder.');

  let top: string;
  try {
    top = (await simpleGit({ baseDir: real }).revparse(['--show-toplevel'])).trim();
    top = await fs.realpath(top);
  } catch {
    throw new AccessError('The folder is not inside a git repository.');
  }

  if (top === path.parse(top).root || top === (await safeRealpath(os.homedir()))) {
    throw new AccessError('For safety, the filesystem root and the whole home folder are never analysed.');
  }
  if (allowedRoots.length && !allowedRoots.some((root) => isInside(root, top))) {
    throw new AccessError('This repository is outside the folders allowed for agentlight.');
  }
  return top;
}

async function safeRealpath(p: string): Promise<string> {
  try {
    return await fs.realpath(p);
  } catch {
    return p;
  }
}
