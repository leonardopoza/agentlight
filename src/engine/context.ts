import path from 'node:path';
import type { FileSource, GitCommit } from './source.js';

export interface InstructionFile {
  path: string;
  tool: string;
  content: string;
  /** Lives at the repo root (or the tool's root config folder), as opposed to a nested package. */
  isRoot: boolean;
  isSymlink: boolean;
}

export interface ScriptRef {
  name: string;
  command: string;
  /** Folder of the package.json that defines it ('' for the root). */
  dir: string;
}

const INSTRUCTION_PATTERNS: Array<{ test: (p: string) => boolean; tool: string; root: (p: string) => boolean }> = [
  { test: (p) => /(^|\/)AGENTS\.md$/i.test(p), tool: 'AGENTS.md', root: (p) => !p.includes('/') },
  { test: (p) => /(^|\/)CLAUDE\.md$/.test(p), tool: 'Claude Code', root: (p) => !p.includes('/') || p === '.claude/CLAUDE.md' },
  { test: (p) => /(^|\/)GEMINI\.md$/.test(p), tool: 'Gemini', root: (p) => !p.includes('/') },
  { test: (p) => p === '.github/copilot-instructions.md', tool: 'GitHub Copilot', root: () => true },
  { test: (p) => /^\.github\/instructions\/.+\.instructions\.md$/.test(p), tool: 'GitHub Copilot', root: () => true },
  { test: (p) => p === '.cursorrules', tool: 'Cursor', root: () => true },
  { test: (p) => /^\.cursor\/rules\/.+\.(mdc|md)$/.test(p), tool: 'Cursor', root: () => true },
  { test: (p) => p === '.windsurfrules' || /^\.windsurf\/rules\/.+\.md$/.test(p), tool: 'Windsurf', root: () => true },
  { test: (p) => p === '.clinerules' || /^\.clinerules\/.+\.md$/.test(p), tool: 'Cline', root: () => true },
];

const TOOL_MARKERS: Array<{ test: (p: string) => boolean; tool: string }> = [
  { test: (p) => p.startsWith('.claude/') || p === '.mcp.json', tool: 'Claude Code' },
  { test: (p) => p.startsWith('.cursor/') || p === '.cursorignore', tool: 'Cursor' },
  { test: (p) => p.startsWith('.codex/'), tool: 'Codex' },
  { test: (p) => p.startsWith('.gemini/') || p === '.geminiignore', tool: 'Gemini' },
  { test: (p) => p === '.vscode/mcp.json' || p.startsWith('.github/prompts/'), tool: 'GitHub Copilot' },
  { test: (p) => p.startsWith('.windsurf/'), tool: 'Windsurf' },
];

const IGNORED_DIRS = /(^|\/)(node_modules|vendor|\.venv|venv|dist|build|\.next|target|coverage)\//;

export class RepoContext {
  readonly source: FileSource;
  files: string[] = [];
  tracked: string[] = [];
  fileSet = new Set<string>();
  trackedSet = new Set<string>();
  dirSet = new Set<string>();
  instructions: InstructionFile[] = [];
  /** All instruction text (plus files imported with @path), lowercased copy in `instructionsLower`. */
  instructionsText = '';
  instructionsLower = '';
  scripts: ScriptRef[] = [];
  rootScripts = new Map<string, string>();
  makeTargets = new Set<string>();
  justRecipes = new Set<string>();
  deps = new Set<string>();
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun' | null = null;
  claudeSettings: Record<string, unknown> | null = null;
  workspacePackages: string[] = [];
  agentTools = new Set<string>();
  private logCache?: GitCommit[];

  private constructor(source: FileSource) {
    this.source = source;
  }

  static async load(source: FileSource): Promise<RepoContext> {
    const ctx = new RepoContext(source);
    await ctx.init();
    return ctx;
  }

  get hasInstructions(): boolean {
    return this.instructions.length > 0;
  }

  /** The file most agents treat as the main one. */
  get primaryInstruction(): InstructionFile | undefined {
    const order = ['AGENTS.md', 'CLAUDE.md', '.claude/CLAUDE.md', 'GEMINI.md', '.github/copilot-instructions.md', '.cursorrules'];
    for (const p of order) {
      const f = this.instructions.find((i) => i.path === p);
      if (f) return f;
    }
    const roots = this.instructions.filter((i) => i.isRoot);
    const pool = roots.length ? roots : this.instructions;
    return [...pool].sort((a, b) => b.content.length - a.content.length)[0];
  }

  async read(rel: string): Promise<string | null> {
    return this.source.readFile(rel);
  }

  async json<T = Record<string, unknown>>(rel: string): Promise<T | null> {
    const raw = await this.read(rel);
    if (raw == null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async gitLog(): Promise<GitCommit[]> {
    if (!this.logCache) this.logCache = await this.source.gitLog(1000);
    return this.logCache;
  }

  exists(rel: string): boolean {
    const clean = rel.replace(/^\.\//, '').replace(/\/+$/, '');
    return this.fileSet.has(clean) || this.dirSet.has(clean);
  }

  private async init(): Promise<void> {
    this.files = await this.source.listFiles();
    this.tracked = await this.source.listTrackedFiles();
    this.fileSet = new Set(this.files);
    this.trackedSet = new Set(this.tracked);
    for (const f of this.files) {
      const parts = f.split('/');
      for (let i = 1; i < parts.length; i++) this.dirSet.add(parts.slice(0, i).join('/'));
    }

    for (const f of this.files) {
      for (const m of TOOL_MARKERS) if (m.test(f)) this.agentTools.add(m.tool);
    }

    await this.loadInstructions();
    await this.loadScripts();
    await this.loadDeps();
    this.claudeSettings = await this.json('.claude/settings.json');
  }

  private async loadInstructions(): Promise<void> {
    for (const f of this.files) {
      if (IGNORED_DIRS.test(f)) continue;
      const pattern = INSTRUCTION_PATTERNS.find((p) => p.test(f));
      if (!pattern) continue;
      const content = await this.read(f);
      if (content == null) continue;
      this.instructions.push({
        path: f,
        tool: pattern.tool,
        content,
        isRoot: pattern.root(f),
        isSymlink: await this.source.isSymlink(f),
      });
      this.agentTools.add(pattern.tool === 'AGENTS.md' ? 'AGENTS.md (Codex, Cursor, Copilot...)' : pattern.tool);
    }

    // Claude Code lets CLAUDE.md pull other files in with "@path". Fold them into the text we check.
    const texts: string[] = [];
    const seen = new Set<string>();
    for (const inst of this.instructions) {
      texts.push(inst.content);
      for (const ref of extractImports(inst.content)) {
        const rel = path.posix.normalize(path.posix.join(path.posix.dirname(inst.path), ref));
        if (seen.has(rel) || this.instructions.some((i) => i.path === rel)) continue;
        seen.add(rel);
        const imported = await this.read(rel);
        if (imported) texts.push(imported);
      }
    }
    this.instructionsText = texts.join('\n\n');
    this.instructionsLower = this.instructionsText.toLowerCase();
  }

  private async loadScripts(): Promise<void> {
    const pkgFiles = this.files.filter((f) => f.endsWith('package.json') && !IGNORED_DIRS.test(f) && (f === 'package.json' || f.endsWith('/package.json')));
    for (const f of pkgFiles) {
      const pkg = await this.json<{ scripts?: Record<string, string>; packageManager?: string; workspaces?: unknown }>(f);
      if (!pkg) continue;
      const dir = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f);
      for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
        this.scripts.push({ name, command: String(command), dir });
        if (dir === '') this.rootScripts.set(name, String(command));
      }
      if (dir === '' && typeof pkg.packageManager === 'string') {
        const pm = pkg.packageManager.split('@')[0];
        if (pm === 'npm' || pm === 'pnpm' || pm === 'yarn' || pm === 'bun') this.packageManager = pm;
      }
      if (dir !== '') this.workspacePackages.push(dir);
    }

    if (!this.packageManager) {
      if (this.fileSet.has('pnpm-lock.yaml')) this.packageManager = 'pnpm';
      else if (this.fileSet.has('yarn.lock')) this.packageManager = 'yarn';
      else if (this.fileSet.has('bun.lockb') || this.fileSet.has('bun.lock')) this.packageManager = 'bun';
      else if (this.fileSet.has('package-lock.json')) this.packageManager = 'npm';
    }

    const makefile = (await this.read('Makefile')) ?? (await this.read('makefile'));
    if (makefile) {
      for (const m of makefile.matchAll(/^([A-Za-z0-9][A-Za-z0-9_.\/-]*)\s*:(?!=)/gm)) {
        if (m[1] && !m[1].startsWith('.')) this.makeTargets.add(m[1]);
      }
    }
    const justfile = (await this.read('justfile')) ?? (await this.read('Justfile'));
    if (justfile) {
      for (const m of justfile.matchAll(/^@?([A-Za-z0-9][A-Za-z0-9_-]*)[^\n:=]*:(?!=)/gm)) {
        if (m[1]) this.justRecipes.add(m[1]);
      }
    }

    // Python / other workspaces: folders with their own manifest count as packages too.
    for (const f of this.files) {
      if (IGNORED_DIRS.test(f)) continue;
      if (/\/(pyproject\.toml|go\.mod|Cargo\.toml)$/.test(f)) this.workspacePackages.push(path.posix.dirname(f));
    }
    const NOT_PACKAGES = /(^|\/)(examples?|samples?|demos?|docs?|tests?|__tests__|fixtures?|e2e|benchmarks?|scripts|tools|templates?|playground|\.github|common|config)(\/|$)/;
    this.workspacePackages = [...new Set(this.workspacePackages)]
      .filter((p) => p.split('/').length <= 2 && !NOT_PACKAGES.test(p))
      .sort();
  }

  private async loadDeps(): Promise<void> {
    for (const f of this.files) {
      if (IGNORED_DIRS.test(f)) continue;
      if (f === 'package.json' || f.endsWith('/package.json')) {
        const pkg = await this.json<Record<string, Record<string, string>>>(f);
        for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
          for (const name of Object.keys(pkg?.[key] ?? {})) this.deps.add(name.toLowerCase());
        }
      } else if (/(^|\/)pyproject\.toml$/.test(f)) {
        const raw = (await this.read(f)) ?? '';
        for (const m of raw.matchAll(/["']([A-Za-z][A-Za-z0-9_.-]*)(?:\[[^\]]*\])?\s*(?:[<>=~!;][^"']*)?["']/g)) if (m[1]) this.deps.add(m[1].toLowerCase());
        for (const m of raw.matchAll(/^([A-Za-z0-9_.-]+)\s*=/gm)) if (m[1]) this.deps.add(m[1].toLowerCase());
      } else if (/(^|\/)requirements[^/]*\.txt$/.test(f)) {
        const raw = (await this.read(f)) ?? '';
        for (const line of raw.split('\n')) {
          const name = line.trim().split(/[<>=~!\[; ]/)[0];
          if (name && !name.startsWith('#') && !name.startsWith('-')) this.deps.add(name.toLowerCase());
        }
      }
    }
    // Config files are as good as a dependency for knowing which tool is in use.
    const configHints: Array<[RegExp, string]> = [
      [/(^|\/)jest\.config\./, 'jest'],
      [/(^|\/)vitest\.config\./, 'vitest'],
      [/(^|\/)(pytest\.ini|conftest\.py)$/, 'pytest'],
      [/(^|\/)biome\.jsonc?$/, '@biomejs/biome'],
      [/(^|\/)\.eslintrc|(^|\/)eslint\.config\./, 'eslint'],
      [/(^|\/)\.prettierrc|(^|\/)prettier\.config\./, 'prettier'],
      [/(^|\/)playwright\.config\./, '@playwright/test'],
      [/(^|\/)cypress\.config\./, 'cypress'],
      [/(^|\/)ruff\.toml$/, 'ruff'],
    ];
    for (const f of this.files) for (const [re, dep] of configHints) if (re.test(f)) this.deps.add(dep);
  }
}

/** "@docs/arch.md" style imports used by Claude Code, outside code blocks. */
export function extractImports(md: string): string[] {
  const out: string[] = [];
  for (const line of stripCodeBlocks(md).split('\n')) {
    for (const m of line.matchAll(/(?:^|\s)@([A-Za-z0-9_.\/-]+\.[A-Za-z0-9]+)/g)) {
      if (m[1] && !m[1].includes('@')) out.push(m[1]);
    }
  }
  return out;
}

export function stripCodeBlocks(md: string): string {
  return md.replace(/```[\s\S]*?```/g, '');
}

/** Commands an agent would copy: lines in fenced blocks plus inline `code` spans. */
export function extractCommandCandidates(md: string): string[] {
  const out: string[] = [];
  for (const block of md.matchAll(/```[a-zA-Z]*\n([\s\S]*?)```/g)) {
    for (const line of (block[1] ?? '').split('\n')) {
      const clean = line.replace(/^\s*[$>]\s*/, '').replace(/\s+#.*$/, '').trim();
      if (clean) out.push(...clean.split(/\s*(?:&&|\|\||;)\s*/));
    }
  }
  for (const span of stripCodeBlocks(md).matchAll(/`([^`\n]+)`/g)) {
    if (span[1]) out.push(...span[1].trim().split(/\s*(?:&&|\|\||;)\s*/));
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Inline `code` spans outside fenced blocks. */
export function extractInlineCode(md: string): string[] {
  return [...stripCodeBlocks(md).matchAll(/`([^`\n]+)`/g)].map((m) => (m[1] ?? '').trim()).filter(Boolean);
}
