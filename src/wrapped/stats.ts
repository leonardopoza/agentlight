import type { Report } from '../engine/types.js';

export interface Archetype {
  id: string;
  name: string;
  /** The start of `name`, drawn in italic serif on the card (the rest goes in bold). */
  lead: string;
  tagline: string;
}

export interface WrappedStats {
  repoName: string;
  score: number;
  before?: number;
  level: Report['level'];
  levelLabel: string;
  archetype: Archetype;
  /** Checks that pass, out of the ones that apply to this repo. */
  checksPassing: number;
  checksTotal: number;
  hasInstructions: boolean;
  /** Commands and paths mentioned in the instructions that do not exist. */
  brokenRefs: number;
  /** Points the quick fixes would add, and how many quick fixes there are. */
  quickGain: number;
  quickFixes: number;
  aiPercent: number;
  aiTools: string[];
  nextFix: { title: string; gain: number } | null;
}

const ARCHETYPES = {
  'agentlight': { name: 'Agent-ready', lead: 'Agent-', tagline: 'The tidy house every agent wants to visit.' },
  'lone-wolf': { name: 'The lone wolf', lead: 'The lone', tagline: 'Here every agent has to guess how things work.' },
  'good-intentions': { name: 'Well-meaning legacy', lead: 'Well-meaning', tagline: 'Beautiful instructions... from another era.' },
  'silent-architect': { name: 'The silent architect', lead: 'The silent', tagline: 'Luxury tests, but nobody tells the agent.' },
  'all-talk': { name: 'All manual, no safety net', lead: 'All manual,', tagline: 'Explains everything and checks nothing.' },
  'free-rein': { name: 'Free rein', lead: 'Free', tagline: 'All the tools, none of the brakes.' },
  'almost-there': { name: 'A couple of commits away', lead: 'A couple of', tagline: 'On the right track: a few tweaks and it is agentlight.' },
  'productive-chaos': { name: 'Productive chaos', lead: 'Productive', tagline: 'It works, just don\'t ask how.' },
} as const;

const archetype = (id: keyof typeof ARCHETYPES): Archetype => ({ id, ...ARCHETYPES[id] });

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

  if (r.score >= 85) return archetype('agentlight');
  if (coverage < 0.3) return archetype('lone-wolf');
  if (coverage >= 0.6 && fresh < 0.5) return archetype('good-intentions');
  if (verify >= 0.7 && coverage < 0.6) return archetype('silent-architect');
  if (coverage >= 0.6 && verify < 0.4) return archetype('all-talk');
  if (tooling >= 0.6 && safety !== null && safety < 0.4) return archetype('free-rein');
  if (r.score >= 60) return archetype('almost-there');
  return archetype('productive-chaos');
}

/** Broken references are listed one per line in the details of these checks when they do not pass. */
const REFERENCE_CHECKS = ['commands-valid', 'paths-valid'];

/** Everything comes from the report, which is computed locally; nothing here leaves the machine. */
export function computeWrapped(report: Report, opts: { before?: number } = {}): WrappedStats {
  const applicable = report.checks.filter((c) => c.status !== 'n/a');
  const brokenRefs = report.checks
    .filter((c) => REFERENCE_CHECKS.includes(c.id) && (c.status === 'fail' || c.status === 'partial'))
    .reduce((n, c) => n + (c.details?.length ?? 0), 0);
  const quick = report.fixPlan.filter((f) => f.effort === 'quick');
  const next = report.fixPlan[0];

  return {
    repoName: report.repo.name,
    score: report.score,
    before: opts.before,
    level: report.level,
    levelLabel: report.levelLabel,
    archetype: pickArchetype(report),
    checksPassing: applicable.filter((c) => c.status === 'pass').length,
    checksTotal: applicable.length,
    hasInstructions: report.detected.instructionFiles.length > 0,
    brokenRefs,
    // Gains are rounded per fix, so their sum can overshoot what is left.
    quickGain: Math.min(quick.reduce((n, f) => n + f.gain, 0), 100 - report.score),
    quickFixes: quick.length,
    aiPercent: report.aiUsage.percent,
    aiTools: report.aiUsage.tools,
    nextFix: next ? { title: next.title, gain: next.gain } : null,
  };
}
