import type { AiUsage, Category, CategoryResult, CheckDefinition, CheckOutcome, CheckResult, FixPlanItem, Level, Report } from './types.js';
import { RepoContext } from './context.js';
import type { FileSource } from './source.js';
import { instructionChecks } from './checks/instructions.js';
import { agentSetupChecks } from './checks/agent-setup.js';

export const VERSION = '0.4.0';

export const CATEGORIES: Category[] = [
  { id: 'instructions-coverage', name: 'Instructions: presence and coverage', weight: 15 },
  { id: 'instructions-fresh', name: 'Up-to-date instructions', weight: 20 },
  { id: 'instructions-quality', name: 'Instruction quality', weight: 10 },
  { id: 'verification', name: 'The agent can check its work', weight: 25 },
  { id: 'agent-tooling', name: 'Agent tooling', weight: 10 },
  { id: 'context-noise', name: 'Context and noise', weight: 8 },
  { id: 'safety', name: 'Safety and permissions', weight: 12 },
];

export const CHECKS: CheckDefinition[] = [...instructionChecks, ...agentSetupChecks];

const LEVELS: Array<{ min: number; level: Level; label: string }> = [
  { min: 80, level: 'agentlight', label: 'agentlight' },
  { min: 60, level: 'agent-friendly', label: 'Agent-friendly' },
  { min: 40, level: 'needs-help', label: 'Works with help' },
  { min: 0, level: 'hostile', label: 'Hostile to agents' },
];

const AI_TRAILERS: Array<[RegExp, string]> = [
  [/co-authored-by:[^\n]*(claude|anthropic)/i, 'Claude'],
  [/co-authored-by:[^\n]*copilot/i, 'GitHub Copilot'],
  [/co-authored-by:[^\n]*cursor/i, 'Cursor'],
  [/co-authored-by:[^\n]*(codex|openai|chatgpt)/i, 'Codex'],
  [/co-authored-by:[^\n]*gemini/i, 'Gemini'],
  [/co-authored-by:[^\n]*aider/i, 'Aider'],
  [/co-authored-by:[^\n]*devin/i, 'Devin'],
  [/generated with \[?claude code/i, 'Claude'],
];
const AI_AUTHORS: Array<[RegExp, string]> = [
  [/claude\[bot\]|claude-code/i, 'Claude'],
  [/copilot(-swe-agent)?\[bot\]|^copilot$/i, 'GitHub Copilot'],
  [/devin-ai/i, 'Devin'],
  [/cursor(agent)?\[bot\]/i, 'Cursor'],
  [/codex\[bot\]|chatgpt-codex/i, 'Codex'],
];

/** Runs every check. Each check is isolated: if one throws, it is reported as n/a instead of breaking the report. */
export async function analyze(source: FileSource): Promise<Report> {
  const ctx = await RepoContext.load(source);
  const checks: CheckResult[] = [];
  for (const def of CHECKS) {
    let outcome: CheckOutcome;
    try {
      outcome = await def.run(ctx);
    } catch (err) {
      outcome = { status: 'n/a' as const, score: 0, message: `Could not be evaluated: ${(err as Error).message}` };
    }
    checks.push({ ...outcome, id: def.id, category: def.category, title: def.title, maxPoints: def.weight, points: 0 });
  }

  // Score: n/a checks drop out and the remaining ones keep the category's relative weight.
  const applicableWeight = checks.filter((c) => c.status !== 'n/a').reduce((s, c) => s + c.maxPoints, 0);
  const scale = applicableWeight > 0 ? 100 / applicableWeight : 0;
  for (const c of checks) c.points = c.status === 'n/a' ? 0 : round1(c.score * c.maxPoints * scale);

  const categories: CategoryResult[] = CATEGORIES.map((cat) => {
    const inCat = checks.filter((c) => c.category === cat.id && c.status !== 'n/a');
    const max = inCat.reduce((s, c) => s + c.maxPoints, 0);
    const got = inCat.reduce((s, c) => s + c.score * c.maxPoints, 0);
    return {
      id: cat.id,
      name: cat.name,
      weight: cat.weight,
      maxPoints: round1(max * scale),
      points: round1(got * scale),
      score: max > 0 ? Math.round((got / max) * cat.weight) : 0,
    };
  });

  const score = Math.round(checks.reduce((s, c) => s + c.points, 0));
  const level = LEVELS.find((l) => score >= l.min)!;

  const fixPlan: FixPlanItem[] = checks
    .filter((c) => c.fix && c.status !== 'pass' && c.status !== 'n/a')
    .map((c) => ({
      checkId: c.id,
      title: c.title,
      gain: Math.max(1, Math.round((1 - c.score) * c.maxPoints * scale)),
      effort: c.fix!.effort,
      description: c.fix!.description,
    }))
    .sort((a, b) => (a.effort === b.effort ? b.gain - a.gain : a.effort === 'quick' ? -1 : 1));

  return {
    tool: { name: 'agentlight', version: VERSION },
    repo: { root: source.root, name: source.name },
    generatedAt: new Date().toISOString(),
    score,
    level: level.level,
    levelLabel: level.label,
    categories,
    checks,
    fixPlan,
    aiUsage: await aiUsage(ctx),
    detected: {
      instructionFiles: ctx.instructions.map((i) => i.path),
      agentTools: [...ctx.agentTools].sort(),
      packageManager: ctx.packageManager,
    },
  };
}

/** Informational only: using more AI does not make a repo better set up, so this never affects the score. */
async function aiUsage(ctx: RepoContext): Promise<AiUsage> {
  const log = (await ctx.gitLog()).slice(0, 500);
  const tools = new Set<string>();
  let ai = 0;
  for (const c of log) {
    const hits = [...AI_TRAILERS.filter(([re]) => re.test(c.message)), ...AI_AUTHORS.filter(([re]) => re.test(c.authorName))];
    if (hits.length) {
      ai++;
      for (const [, t] of hits) tools.add(t);
    }
  }
  return { commitsAnalyzed: log.length, aiCommits: ai, percent: log.length ? Math.round((ai / log.length) * 100) : 0, tools: [...tools].sort() };
}

export function explainCheck(id: string): CheckDefinition | undefined {
  return CHECKS.find((c) => c.id === id);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export type { Report } from './types.js';
