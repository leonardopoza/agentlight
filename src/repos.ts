import { type Dirent, existsSync, promises as fs, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AccessError } from './security.js';

export interface RepoEntry {
  name: string;
  path: string;
}

const SKIP_DIRS = new Set(['node_modules', 'vendor', 'Library', 'Applications', 'dist', 'build', 'target', '.Trash', 'Pictures', 'Music', 'Movies']);

/** Finds git repositories under the given folders (a repo is not searched inside). */
export async function findRepos(roots: string[], maxDepth = 4, limit = 500): Promise<RepoEntry[]> {
  const found: RepoEntry[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (found.length >= limit) return;
    let entries: Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.name === '.git')) {
      found.push({ name: path.basename(dir), path: dir });
      return;
    }
    if (depth >= maxDepth) return;
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      await walk(path.join(dir, e.name), depth + 1);
    }
  };
  for (const root of roots) await walk(root, 0);
  const unique = new Map(found.map((r) => [r.path, r]));
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Usual places for code under the home folder, searched when no allowed folders are set. */
const CODE_FOLDERS = ['code', 'Code', 'dev', 'Developer', 'projects', 'Projects', 'src', 'repos', 'workspace', 'work', 'git', 'GitHub', 'Documents'];

/** Where to look for repos by name when no allowed folders are set: the current folder, then the usual code folders. */
export function defaultSearchRoots(cwd = process.cwd(), home = os.homedir()): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  // Compare by inode: on case-insensitive filesystems (macOS) ~/projects and ~/Projects are the same folder.
  for (const dir of [cwd, ...CODE_FOLDERS.map((d) => path.join(home, d))]) {
    let id: string;
    try {
      const st = statSync(dir);
      if (!st.isDirectory()) continue;
      id = `${st.dev}:${st.ino}`;
    } catch {
      continue;
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(dir);
    }
  }
  return out;
}

function pick(repos: RepoEntry[], wanted: string): RepoEntry[] {
  const exact = repos.filter((r) => r.name.toLowerCase() === wanted);
  return exact.length ? exact : repos.filter((r) => r.name.toLowerCase().includes(wanted));
}

/**
 * Turns what the user said into a path:
 * nothing → current folder; absolute or ~ path → itself; a relative path that exists → itself;
 * a bare name ("argus") → the repo with that name inside the allowed folders or, if none are set,
 * under the current folder and then the usual code folders (~/code, ~/Projects, ~/Documents...).
 */
export async function resolveTarget(input: string | undefined, allowedRoots: string[], cwd = process.cwd(), home = os.homedir()): Promise<string> {
  const value = input?.trim();
  if (!value || value === '.') return cwd;
  if (path.isAbsolute(value)) return value;
  if (value.startsWith('~')) return path.join(home, value.slice(1));
  // A relative path from the current folder ("../web", "packages/api") is still valid.
  const relative = path.resolve(cwd, value);
  if (value.includes('/') || value.includes(path.sep) || existsSync(relative)) return relative;

  const wanted = value.toLowerCase();
  const searchOrder = allowedRoots.length ? [allowedRoots] : [[cwd], defaultSearchRoots(cwd, home)];
  for (const roots of searchOrder) {
    const matches = pick(await findRepos(roots), wanted);
    if (matches.length === 1) return matches[0]!.path;
    if (matches.length > 1) {
      throw new AccessError(`Several repos match "${value}": ${matches.slice(0, 8).map((m) => m.path).join(', ')}. Give the full path.`);
    }
  }
  const searched = searchOrder[searchOrder.length - 1]!;
  throw new AccessError(
    `No repo called "${value}" was found in ${searched.join(', ')}. Give the full path${allowedRoots.length ? '' : ', or set AGENTLIGHT_ROOTS to the folders where your repos live'}.`,
  );
}
