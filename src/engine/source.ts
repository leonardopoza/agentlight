import { promises as fs } from 'node:fs';
import path from 'node:path';
import { simpleGit, type SimpleGit } from 'simple-git';

export interface GitCommit {
  hash: string;
  date: Date;
  /** Author date as written by git, with the author's own UTC offset (for "favourite hour" style stats). */
  iso: string;
  message: string;
  authorName: string;
  files: string[];
}

/**
 * Everything the engine is allowed to know about a repository.
 * The local implementation reads the disk; a future server-side one can read the GitHub API,
 * so the same checks run in both places.
 */
export interface FileSource {
  readonly root: string;
  readonly name: string;
  /** Repo-relative paths with forward slashes: tracked files plus untracked files that are not ignored. */
  listFiles(): Promise<string[]>;
  /** Tracked files only (what is committed). */
  listTrackedFiles(): Promise<string[]>;
  /** Returns null when the file is missing, too large or escapes the repo. */
  readFile(rel: string): Promise<string | null>;
  size(rel: string): Promise<number | null>;
  isSymlink(rel: string): Promise<boolean>;
  /** Most recent commits first. */
  gitLog(limit: number): Promise<GitCommit[]>;
}

export const MAX_READ_BYTES = 1_000_000;

export class LocalSource implements FileSource {
  readonly root: string;
  readonly name: string;
  private git: SimpleGit;
  private filesCache?: string[];
  private trackedCache?: string[];
  private logCache = new Map<number, GitCommit[]>();

  /** `root` must already be a validated, real (symlink-resolved) git top-level path. */
  constructor(root: string) {
    this.root = root;
    this.name = path.basename(root);
    this.git = simpleGit({ baseDir: root, maxConcurrentProcesses: 2 });
  }

  async listFiles(): Promise<string[]> {
    if (!this.filesCache) {
      const out = await this.git.raw(['ls-files', '-co', '--exclude-standard', '-z']);
      this.filesCache = [...new Set(out.split('\0').filter(Boolean))].sort();
    }
    return this.filesCache;
  }

  async listTrackedFiles(): Promise<string[]> {
    if (!this.trackedCache) {
      const out = await this.git.raw(['ls-files', '-z']);
      this.trackedCache = out.split('\0').filter(Boolean).sort();
    }
    return this.trackedCache;
  }

  /** Resolves a repo-relative path and refuses anything that ends up outside the repo. */
  private async safeResolve(rel: string): Promise<string | null> {
    if (path.isAbsolute(rel) || rel.includes('\0')) return null;
    const abs = path.resolve(this.root, rel);
    if (!isInside(this.root, abs)) return null;
    try {
      const real = await fs.realpath(abs);
      return isInside(this.root, real) ? real : null;
    } catch {
      return null;
    }
  }

  async readFile(rel: string): Promise<string | null> {
    const real = await this.safeResolve(rel);
    if (!real) return null;
    try {
      const st = await fs.stat(real);
      if (!st.isFile() || st.size > MAX_READ_BYTES) return null;
      return await fs.readFile(real, 'utf8');
    } catch {
      return null;
    }
  }

  async size(rel: string): Promise<number | null> {
    const real = await this.safeResolve(rel);
    if (!real) return null;
    try {
      const st = await fs.stat(real);
      return st.isFile() ? st.size : null;
    } catch {
      return null;
    }
  }

  async isSymlink(rel: string): Promise<boolean> {
    const abs = path.resolve(this.root, rel);
    if (!isInside(this.root, abs)) return false;
    try {
      return (await fs.lstat(abs)).isSymbolicLink();
    } catch {
      return false;
    }
  }

  async gitLog(limit: number): Promise<GitCommit[]> {
    const cached = this.logCache.get(limit);
    if (cached) return cached;
    const SEP = '\x1e';
    const FIELD = '\x1f';
    let raw = '';
    try {
      raw = await this.git.raw([
        'log',
        `-n${limit}`,
        '--name-only',
        `--format=${SEP}%H${FIELD}%aI${FIELD}%an${FIELD}%B${FIELD}`,
      ]);
    } catch {
      // Repos without commits yet.
      this.logCache.set(limit, []);
      return [];
    }
    const commits: GitCommit[] = [];
    for (const chunk of raw.split(SEP)) {
      if (!chunk.trim()) continue;
      const parts = chunk.split(FIELD);
      const [hash, iso, authorName, message, filesPart] = parts;
      if (!hash || !iso) continue;
      commits.push({
        hash: hash.trim(),
        date: new Date(iso),
        iso,
        authorName: authorName ?? '',
        message: message ?? '',
        files: (filesPart ?? '').split('\n').map((f) => f.trim()).filter(Boolean),
      });
    }
    this.logCache.set(limit, commits);
    return commits;
  }
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
