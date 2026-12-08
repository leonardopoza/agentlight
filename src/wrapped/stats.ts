import type { FileSource } from '../engine/source.js';
import type { Report } from '../engine/types.js';

export interface Archetype {
  id: string;
  name: string;
  tagline: string;
}

export interface WrappedStats {
  repoName: string;
  score: number;
  before?: number;
  levelLabel: string;
  archetype: Archetype;
  aiPercent: number;
  aiTools: string[];
  commitsAnalyzed: number;
  contributors: number;
  favoriteHour: number | null;
  nightPercent: number;
  weekendPercent: number;
  monster: { file: string; lines: number } | null;
  todos: number;
  topFix: string | null;
}

const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|rb|php|cs|swift|dart|vue|svelte|scala|ex|exs|c|cc|cpp|h|hpp|m|sql)$/i;
const IGNORE = /(^|\/)(node_modules|vendor|dist|build|out|\.next|target|coverage|__snapshots__|fixtures?)\/|\.min\.|\.d\.ts$|(^|\/)(package-lock|pnpm-lock|yarn)\b/;

export function pickArchetype(r: Report): Archetype {
  const ratio = (id: string) => {
    const c = r.categories.find((k) => k.id === id);
    const checks = r.checks.filter((k) => k.category === id && k.status !== 'n/a');
    return !c || !checks.length ? null : c.score / c.weight;
  };
  const coverage = ratio('instructions-coverage') ?? 0;
  const fresh = ratio('instructions-fresh') ?? 0;
  const verify = ratio('verification') ?? 0;
  const tooling = ratio('agent-tooling') ?? 0;
  const safety = ratio('safety');

  if (r.score >= 85) return { id: 'agentlight', name: 'Agent-ready', tagline: 'The tidy house every agent wants to visit.' };
  if (coverage < 0.3) return { id: 'lone-wolf', name: 'The lone wolf', tagline: 'Here every agent has to guess how things work.' };
  if (coverage >= 0.6 && fresh < 0.5) return { id: 'good-intentions', name: 'Well-meaning legacy', tagline: 'Beautiful instructions... from another era.' };
  if (verify >= 0.7 && coverage < 0.6) return { id: 'silent-architect', name: 'The silent architect', tagline: 'Luxury tests, but nobody tells the agent.' };
  if (coverage >= 0.6 && verify < 0.4) return { id: 'all-talk', name: 'All manual, no safety net', tagline: 'Explains everything and checks nothing.' };
  if (tooling >= 0.6 && safety !== null && safety < 0.4) return { id: 'free-rein', name: 'Free rein', tagline: 'All the tools, none of the brakes.' };
  if (r.score >= 60) return { id: 'almost-there', name: 'A couple of commits away', tagline: 'On the right track: a few tweaks and it is agentlight.' };
  return { id: 'productive-chaos', name: 'Productive chaos', tagline: 'It works, just don\'t ask how.' };
}

/** Everything comes from the local repo; nothing here leaves the machine. */
export async function computeWrapped(source: FileSource, report: Report, opts: { before?: number } = {}): Promise<WrappedStats> {
  const log = (await source.gitLog(1000)).slice(0, 1000);
  const hours = new Array<number>(24).fill(0);
  let night = 0;
  let weekend = 0;
  for (const c of log) {
    const h = Number(c.iso.slice(11, 13));
    if (Number.isFinite(h)) {
      hours[h]!++;
      if (h < 6) night++;
    }
    const day = new Date(c.iso.slice(0, 10) + 'T12:00:00Z').getUTCDay();
    if (day === 0 || day === 6) weekend++;
  }
  const maxHour = Math.max(...hours);
  const favoriteHour = log.length && maxHour > 0 ? hours.indexOf(maxHour) : null;

  const tracked = (await source.listTrackedFiles()).filter((f) => CODE_EXT.test(f) && !IGNORE.test(f));
  const sizes = await mapLimit(tracked.slice(0, 5000), 32, async (f) => ({ f, size: (await source.size(f)) ?? 0 }));
  const sized = sizes.filter((x) => x.size > 0).sort((a, b) => b.size - a.size);

  let monster: WrappedStats['monster'] = null;
  for (const { f } of sized.slice(0, 5)) {
    const content = await source.readFile(f);
    if (!content) continue;
    const lines = content.split('\n').length;
    if (!monster || lines > monster.lines) monster = { file: f, lines };
  }

  const counts = await mapLimit(sized.slice(0, 3000), 32, async ({ f }) => (await source.readFile(f))?.match(/\b(TODO|FIXME|HACK|XXX)\b/g)?.length ?? 0);
  const todos = counts.reduce((a, b) => a + b, 0);

  return {
    repoName: report.repo.name,
    score: report.score,
    before: opts.before,
    levelLabel: report.levelLabel,
    archetype: pickArchetype(report),
    aiPercent: report.aiUsage.percent,
    aiTools: report.aiUsage.tools,
    commitsAnalyzed: log.length,
    contributors: new Set(log.map((c) => c.authorName)).size,
    favoriteHour,
    nightPercent: log.length ? Math.round((night / log.length) * 100) : 0,
    weekendPercent: log.length ? Math.round((weekend / log.length) * 100) : 0,
    monster,
    todos,
    topFix: report.fixPlan[0]?.title ?? null,
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
