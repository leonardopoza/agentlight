import path from 'node:path';
import type { CheckOutcome, Fix } from '../types.js';
import type { RepoContext } from '../context.js';

export const pass = (message: string, details?: string[]): CheckOutcome => ({ status: 'pass', score: 1, message, details });
export const partial = (message: string, fix: Fix, details?: string[], score = 0.5): CheckOutcome => ({ status: 'partial', score, message, fix, details });
export const fail = (message: string, fix: Fix, details?: string[]): CheckOutcome => ({ status: 'fail', score: 0, message, fix, details });
export const na = (message: string): CheckOutcome => ({ status: 'n/a', score: 0, message });

export const NO_INSTRUCTIONS = 'Without an instructions file there is nothing to evaluate: 0 points. Fixed by `instructions-exist`.';

/** Instruction-dependent checks score 0 (not n/a) when there are no instructions, so a repo without them cannot score high. */
export const noInstructions = (): CheckOutcome => ({ status: 'fail', score: 0, message: NO_INSTRUCTIONS });

export type RunnerRef =
  /** `direct`: "pnpm vitest" style, which also runs binaries from installed packages. */
  | { kind: 'script'; runner: string; name: string; raw: string; direct?: boolean }
  | { kind: 'make' | 'just'; name: string; raw: string };

const PNPM_BUILTINS = new Set(['install', 'i', 'add', 'remove', 'rm', 'uninstall', 'exec', 'dlx', 'update', 'up', 'upgrade', 'why', 'list', 'ls', 'll', 'init', 'create', 'publish', 'store', 'audit', 'outdated', 'link', 'ln', 'unlink', 'prune', 'rebuild', 'rb', 'import', 'fetch', 'patch', 'patch-commit', 'config', 'setup', 'env', 'root', 'bin', 'deploy', 'pack', 'licenses', 'self-update', 'approve-builds', 'dedupe', 'install-test', 'it', 'ci', 'help', 'start', 'test', 't']);
const YARN_BUILTINS = new Set(['install', 'add', 'remove', 'up', 'upgrade', 'dlx', 'exec', 'why', 'info', 'init', 'workspaces', 'set', 'config', 'cache', 'constraints', 'npm', 'pack', 'plugin', 'version', 'node', 'bin', 'link', 'unlink', 'global', 'create', 'dedupe', 'explain', 'rebuild', 'search', 'stage', 'unplug', 'patch', 'patch-commit', 'help', 'audit', 'outdated', 'login', 'logout', 'publish', 'tag', 'import', 'generate-lock-entry', 'check', 'licenses', 'list', 'owner', 'policies', 'team', 'upgrade-interactive', 'autoclean']);
const NPM_SCRIPT_ALIASES = new Set(['test', 't', 'tst', 'start', 'stop', 'restart']);

/** Recognises "npm run x", "pnpm x", "yarn workspace a x", "make x"... Returns null for anything else. */
export function parseRunnerCommand(raw: string): RunnerRef | null {
  let tokens = raw.trim().split(/\s+/).filter(Boolean);
  while (tokens.length && /^[A-Z_][A-Z0-9_]*=/.test(tokens[0]!)) tokens = tokens.slice(1);
  const dd = tokens.indexOf('--');
  if (dd >= 0) tokens = tokens.slice(0, dd);
  const [bin, ...rest] = tokens;
  if (!bin) return null;

  const positional = (args: string[]): string[] => {
    const out: string[] = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!;
      if (['--filter', '-F', '-C', '--dir', '--prefix', '-w', '--workspace', '--cwd'].includes(a)) { i++; continue; }
      if (a.startsWith('-')) continue;
      out.push(a);
    }
    return out;
  };

  const clean = (name: string | undefined) => (name && /^[A-Za-z0-9:_.\-\/]+$/.test(name) ? name : undefined);

  if (bin === 'npm') {
    const pos = positional(rest);
    if (pos[0] === 'run' || pos[0] === 'run-script' || pos[0] === 'rum' || pos[0] === 'urn') {
      const name = clean(pos[1]);
      return name ? { kind: 'script', runner: 'npm', name, raw } : null;
    }
    if (pos[0] && NPM_SCRIPT_ALIASES.has(pos[0])) {
      return { kind: 'script', runner: 'npm', name: pos[0] === 't' || pos[0] === 'tst' ? 'test' : pos[0], raw };
    }
    return null;
  }
  if (bin === 'pnpm' || bin === 'yarn') {
    const pos = positional(rest);
    let first = pos[0];
    let name = pos[1];
    if (bin === 'yarn' && first === 'workspace') { first = pos[2]; name = pos[3]; return clean(first) ? { kind: 'script', runner: bin, name: first!, raw } : null; }
    if (first === 'run') return clean(name) ? { kind: 'script', runner: bin, name: name!, raw } : null;
    if (first === 'test' || first === 't') return { kind: 'script', runner: bin, name: 'test', raw };
    if (first === 'start') return { kind: 'script', runner: bin, name: 'start', raw };
    const builtins = bin === 'pnpm' ? PNPM_BUILTINS : YARN_BUILTINS;
    if (first && !builtins.has(first) && clean(first) && !first.includes('/')) return { kind: 'script', runner: bin, name: first, raw, direct: true };
    return null;
  }
  if (bin === 'bun') {
    const pos = positional(rest);
    if (pos[0] === 'run' && clean(pos[1]) && !/\.[a-z]+$/i.test(pos[1]!)) return { kind: 'script', runner: 'bun', name: pos[1]!, raw };
    return null;
  }
  if (bin === 'make' || bin === 'just') {
    if (rest.some((a) => a === '-C' || a === '-f' || a.startsWith('--file') || a.startsWith('--justfile'))) return null;
    const target = positional(rest).find((a) => !a.includes('='));
    return clean(target) ? { kind: bin, name: target!, raw } : null;
  }
  return null;
}

export function runnerExists(ctx: RepoContext, ref: RunnerRef): boolean {
  if (ref.kind === 'make') return ctx.makeTargets.has(ref.name);
  if (ref.kind === 'just') return ctx.justRecipes.has(ref.name);
  if (ctx.scripts.some((s) => s.name === ref.name)) return true;
  // "pnpm vitest", "yarn tsc": runs the binary of an installed package.
  if (ref.kind === 'script' && ref.direct) return ctx.deps.has(ref.name) || [...(BIN_TO_PACKAGE[ref.name] ?? [])].some((p) => ctx.deps.has(p));
  return false;
}

const BIN_TO_PACKAGE: Record<string, string[]> = {
  tsc: ['typescript'], tsx: ['tsx'], vitest: ['vitest'], jest: ['jest'], eslint: ['eslint'], prettier: ['prettier'],
  biome: ['@biomejs/biome'], prisma: ['prisma'], 'drizzle-kit': ['drizzle-kit'], next: ['next'], vite: ['vite'],
  playwright: ['@playwright/test', 'playwright'], cypress: ['cypress'], turbo: ['turbo'], nx: ['nx'], tsup: ['tsup'],
  'ts-node': ['ts-node'], nodemon: ['nodemon'], astro: ['astro'], nuxt: ['nuxt'], 'react-scripts': ['react-scripts'],
};

const PATH_EXTENSIONS = new Set(['md', 'mdx', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'jsonc', 'yml', 'yaml', 'toml', 'py', 'go', 'rs', 'java', 'kt', 'rb', 'php', 'cs', 'sql', 'sh', 'css', 'scss', 'html', 'vue', 'svelte', 'prisma', 'graphql', 'gql', 'proto', 'txt', 'ini', 'cfg', 'swift', 'dart', 'ex', 'exs', 'mdc']);

export interface PathRef {
  ref: string;
  resolved: boolean;
}

/** Paths mentioned in `code` spans or relative markdown links, checked against the repo. */
export function findPathReferences(ctx: RepoContext, md: string, fromFile: string): PathRef[] {
  const candidates = new Set<string>();
  const inline = [...md.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? '');
  const links = [...md.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1] ?? '');
  for (const raw of [...inline, ...links]) {
    let c = raw.trim().replace(/[.,;:)]+$/, '').replace(/:\d+(:\d+)?$/, '');
    if (!c || /[\s*{}<>$|"'?!=]/.test(c)) continue;
    if (/^(https?:|mailto:|~|\/|@|-|#|\.\.)/.test(c)) continue;
    c = c.replace(/^\.\//, '');
    if (/^\.env(\.|$)/.test(path.posix.basename(c)) || /\.local\.(md|json)$/.test(c)) continue;
    // File suffixes used as examples (".test.ts", ".tsx"), not real files.
    if (/^\.(test|spec|d|stories|module|e2e|config)\./.test(c) || /^\.[A-Za-z0-9]+$/.test(c)) continue;
    const ext = /\.([A-Za-z0-9]{1,6})$/.exec(c)?.[1]?.toLowerCase();
    const hasExt = !!ext && PATH_EXTENSIONS.has(ext);
    if (!c.includes('/') && !hasExt) continue;
    // Bare file names ("kebab-case.ts", "state.json") are usually examples; only judge well-known config files.
    if (!c.includes('/') && !/(config|rc)\.[a-z]+$|^(package|tsconfig|turbo|nx|lerna|docker-compose|compose|pyproject|Cargo|go)\.|^(Makefile|Dockerfile|justfile)$/.test(c)) continue;
    if (/^(node_modules|dist|build|out|\.next|target|vendor)\//.test(c)) continue;
    if (c.includes('/') && !hasExt) {
      // Without an extension it may be a package import ("react-dom/client"); only judge it if its first folder is real.
      const first = c.replace(/\/+$/, '').split('/')[0]!;
      if (!ctx.dirSet.has(first)) continue;
    }
    candidates.add(c);
  }

  const baseDir = path.posix.dirname(fromFile) === '.' ? '' : path.posix.dirname(fromFile);
  const out: PathRef[] = [];
  for (const c of candidates) {
    const clean = c.replace(/\/+$/, '');
    let resolved = ctx.exists(clean) || (baseDir !== '' && ctx.exists(path.posix.join(baseDir, clean)));
    if (!resolved && !clean.includes('/')) resolved = ctx.files.some((f) => path.posix.basename(f) === clean);
    if (!resolved && clean.includes('/')) resolved = ctx.files.some((f) => f.endsWith('/' + clean)) || [...ctx.dirSet].some((d) => d.endsWith('/' + clean));
    out.push({ ref: c, resolved });
  }
  return out;
}

export function mentions(ctx: RepoContext, word: string): boolean {
  return ctx.instructionsLower.includes(word.toLowerCase());
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
