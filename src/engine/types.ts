export type CheckStatus = 'pass' | 'partial' | 'fail' | 'n/a';
export type Effort = 'quick' | 'medium';

export type CategoryId =
  | 'instructions-coverage'
  | 'instructions-fresh'
  | 'instructions-quality'
  | 'verification'
  | 'agent-tooling'
  | 'context-noise'
  | 'safety';

export interface Category {
  id: CategoryId;
  name: string;
  weight: number;
}

export interface Fix {
  /** Concrete instruction a human or an agent can follow. */
  description: string;
  effort: Effort;
}

/** What a single check returns. `score` is a 0..1 fraction of the check's weight. */
export interface CheckOutcome {
  status: CheckStatus;
  score: number;
  message: string;
  details?: string[];
  fix?: Fix;
}

export interface CheckDefinition {
  id: string;
  category: CategoryId;
  title: string;
  /** Points inside its category. The weights of a category's checks add up to the category weight. */
  weight: number;
  /** Why this matters for an AI agent. Shown by explain_check. */
  why: string;
  run(ctx: import('./context.js').RepoContext): Promise<CheckOutcome> | CheckOutcome;
}

export interface CheckResult extends CheckOutcome {
  id: string;
  category: CategoryId;
  title: string;
  maxPoints: number;
  points: number;
}

export interface CategoryResult {
  id: CategoryId;
  name: string;
  weight: number;
  points: number;
  maxPoints: number;
  /** Category score scaled to its weight, after n/a checks are taken out. */
  score: number;
}

export interface FixPlanItem {
  checkId: string;
  title: string;
  gain: number;
  effort: Effort;
  description: string;
}

export interface AiUsage {
  commitsAnalyzed: number;
  aiCommits: number;
  percent: number;
  tools: string[];
}

export type Level = 'hostile' | 'needs-help' | 'agent-friendly' | 'agentlight';

export interface Report {
  tool: { name: 'agentlight'; version: string };
  repo: { root: string; name: string };
  generatedAt: string;
  score: number;
  level: Level;
  levelLabel: string;
  categories: CategoryResult[];
  checks: CheckResult[];
  fixPlan: FixPlanItem[];
  aiUsage: AiUsage;
  detected: { instructionFiles: string[]; agentTools: string[]; packageManager: string | null };
}
