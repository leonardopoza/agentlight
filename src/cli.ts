#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { analyze, VERSION } from './engine/index.js';
import { LocalSource } from './engine/source.js';
import { renderReport } from './format.js';
import { buildPayload, describePayload, detectGithubSlug, sendPayload } from './publish.js';
import { defaultSearchRoots, findRepos, resolveTarget } from './repos.js';
import { AccessError, loadAllowedRoots, resolveRepoRoot } from './security.js';
import { createServer } from './server.js';
import { createWrapped } from './wrapped/index.js';
import { computeWrapped } from './wrapped/stats.js';

const HELP = `agentlight ${VERSION} · Is your repo well set up for AI agents?

Usage (without [repo] the repo in the current folder is used; a name like "argus" also works):
  agentlight analyze [repo] [--json]                   Score from 0 to 100, details and fix plan.
  agentlight wrapped [repo] [--before N] [--out f.png]  Shareable card, generated locally.
  agentlight publish [repo] [--anonymous] [--confirm]   Preview of what would be published; with --confirm, sends it.
  agentlight repos [folders...]                        Lists the git repos inside those folders.
  agentlight mcp [allowed folders...]                  MCP server (stdio) for Claude, Cursor, etc.

Nothing leaves your machine except with "publish --confirm".`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      const next = argv[i + 1];
      if (v !== undefined) flags.set(k!, v);
      else if (['before', 'out'].includes(k!) && next && !next.startsWith('--')) flags.set(k!, argv[++i]!);
      else flags.set(k!, true);
    } else positional.push(a);
  }
  return { positional, flags };
}

async function openRepo(target: string | undefined) {
  const roots = await loadAllowedRoots([]);
  const root = await resolveRepoRoot(await resolveTarget(target, roots), roots);
  const source = new LocalSource(root);
  return { source, report: await analyze(source) };
}

function beforeFlag(args: Args): number | undefined {
  const raw = args.flags.get('before');
  const n = typeof raw === 'string' ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : undefined;
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  const json = args.flags.has('json');
  const out = (s: string) => process.stdout.write(s + '\n');

  switch (cmd) {
    case 'mcp': {
      const roots = await loadAllowedRoots(args.positional);
      // stdout is the MCP channel: anything informative goes to stderr.
      process.stderr.write(`agentlight ${VERSION} MCP ready${roots.length ? ` · allowed folders: ${roots.join(', ')}` : ''}\n`);
      serveStdio(() => createServer(roots), { onerror: (e) => process.stderr.write(`agentlight: ${e.message}\n`) });
      return;
    }
    case 'analyze': {
      const { report } = await openRepo(args.positional[0]);
      out(json ? JSON.stringify(report, null, 2) : renderReport(report));
      return;
    }
    case 'wrapped': {
      const { source, report } = await openRepo(args.positional[0]);
      const outFlag = args.flags.get('out');
      const { stats, file } = await createWrapped(source, report, { before: beforeFlag(args), out: typeof outFlag === 'string' ? outFlag : undefined });
      if (json) out(JSON.stringify({ file, stats }, null, 2));
      else {
        out(`Wrapped saved to: ${file}`);
        out(`${stats.score}/100 · ${stats.levelLabel} · ${stats.archetype.name}: ${stats.archetype.tagline}`);
        out('It was generated on your machine. Share it wherever you like.');
      }
      return;
    }
    case 'publish': {
      const { source, report } = await openRepo(args.positional[0]);
      const slug = await detectGithubSlug(source.root);
      const wrapped = await computeWrapped(source, report, { before: beforeFlag(args) });
      const payload = buildPayload(report, slug, { anonymous: args.flags.has('anonymous'), wrapped });
      if (!args.flags.has('confirm')) {
        if (json) out(JSON.stringify({ preview: true, payload }, null, 2));
        else {
          out(describePayload(payload));
          if (!slug && !args.flags.has('anonymous')) out('\nNo GitHub remote (origin) was found, so it would be published anonymously.');
          out('\nNothing has been sent. To send it, run the command again with --confirm.');
        }
        return;
      }
      const result = await sendPayload(payload);
      if (json) out(JSON.stringify(result, null, 2));
      else if (result.status === 'not-open') out(`The ranking is not open yet, so nothing has been sent.\nWhat would have been sent was saved to: ${result.savedTo}`);
      else if (result.status === 'sent') out(`Published.${result.url ? ` Your link: ${result.url}` : ''}${result.message ? `\n${result.message}` : ''}`);
      else {
        out(result.message);
        process.exitCode = 1;
      }
      return;
    }
    case 'repos': {
      const allowed = await loadAllowedRoots([]);
      const roots = args.positional.length ? await loadAllowedRoots(args.positional, {}) : allowed.length ? allowed : defaultSearchRoots();
      const repos = await findRepos(roots);
      if (json) out(JSON.stringify(repos, null, 2));
      else out(repos.length ? repos.map((r) => `${r.name}\t${r.path}`).join('\n') : 'No git repos found.');
      return;
    }
    default:
      out(HELP);
      if (cmd && cmd !== '--help' && cmd !== '-h' && cmd !== 'help') process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof AccessError ? 'Access denied' : 'Error'}: ${(err as Error).message}\n`);
  process.exitCode = 1;
});
