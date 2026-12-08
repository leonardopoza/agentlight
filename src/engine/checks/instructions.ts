import type { CheckDefinition } from '../types.js';
import { extractCommandCandidates, extractInlineCode, stripCodeBlocks } from '../context.js';
import { fail, findPathReferences, na, noInstructions, parseRunnerCommand, partial, pass, plural, runnerExists } from './helpers.js';

// Detection stays bilingual (English and Spanish) so instructions written in either language are recognised.
const SECTION_RULES: Array<{ key: string; label: string; re: RegExp }> = [
  { key: 'commands', label: 'commands (build, test, lint)', re: /\b(commands?|scripts?|build|testing|tests?|lint|setup|development|comandos|desarrollo|getting started)\b/i },
  { key: 'structure', label: 'project map', re: /\b(structure|architecture|layout|overview|directory|directories|folders|project map|codebase|estructura|arquitectura|carpetas|organizaci[oó]n)\b/i },
  { key: 'conventions', label: 'conventions', re: /\b(conventions?|code style|style guide|guidelines?|patterns?|naming|best practices for this|convenciones|estilo|patrones|normas)\b/i },
  { key: 'boundaries', label: 'what not to touch', re: /\b(do not|don't|never|must not|avoid|forbidden|off-limits|no toques|no modifiques|nunca|prohibido|evita|no edites)\b/i },
  { key: 'validation', label: 'how to validate a change', re: /\b(before (committing|pushing|opening)|verify|validate|definition of done|checklist|run the tests|make sure .* pass|antes de (hacer commit|subir|abrir)|verifica|valida|comprueba)\b/i },
];

const GENERIC_PATTERNS: RegExp[] = [
  /write (clean|good|quality|high[- ]quality|readable|maintainable) code/i,
  /follow (the )?best practices/i,
  /\bbe careful\b/i,
  /make sure (the|your) code is (good|correct|clean)/i,
  /\buse meaningful (variable )?names\b/i,
  /keep (the )?code (clean|simple)/i,
  /\bwrite tests?\b(?! (with|using|in|for) )/i,
  /c[oó]digo limpio/i,
  /buenas pr[aá]cticas/i,
  /s[eé] cuidadoso/i,
  /c[oó]digo (legible|mantenible|de calidad)/i,
  /you are an? (expert|senior|world[- ]class)/i,
  /eres un (experto|desarrollador senior)/i,
];

const TECH_GROUPS: Array<{ name: string; members: Array<{ label: string; mention: RegExp; dep: string[] }> }> = [
  {
    name: 'test runner',
    members: [
      { label: 'Jest', mention: /\bjest\b/i, dep: ['jest'] },
      { label: 'Vitest', mention: /\bvitest\b/i, dep: ['vitest'] },
      { label: 'Mocha', mention: /\bmocha\b/i, dep: ['mocha'] },
      { label: 'pytest', mention: /\bpytest\b/i, dep: ['pytest'] },
    ],
  },
  {
    name: 'linter / formatter',
    members: [
      { label: 'ESLint', mention: /\beslint\b/i, dep: ['eslint'] },
      { label: 'Biome', mention: /\bbiome\b/i, dep: ['@biomejs/biome'] },
      { label: 'Prettier', mention: /\bprettier\b/i, dep: ['prettier'] },
      { label: 'Ruff', mention: /\bruff\b/i, dep: ['ruff'] },
      { label: 'Flake8', mention: /\bflake8\b/i, dep: ['flake8'] },
    ],
  },
  {
    name: 'ORM',
    members: [
      { label: 'Prisma', mention: /\bprisma\b/i, dep: ['prisma', '@prisma/client'] },
      { label: 'Drizzle', mention: /\bdrizzle\b/i, dep: ['drizzle-orm'] },
      { label: 'TypeORM', mention: /\btypeorm\b/i, dep: ['typeorm'] },
      { label: 'Sequelize', mention: /\bsequelize\b/i, dep: ['sequelize'] },
      { label: 'SQLAlchemy', mention: /\bsqlalchemy\b/i, dep: ['sqlalchemy'] },
      { label: 'Mongoose', mention: /\bmongoose\b/i, dep: ['mongoose'] },
    ],
  },
];

export const instructionChecks: CheckDefinition[] = [
  // ───────────── 1. Coverage ─────────────
  {
    id: 'instructions-exist',
    category: 'instructions-coverage',
    title: 'There is an instructions file for agents',
    weight: 8,
    why: 'It is the first thing an agent reads when it enters the repo. Without it, the agent has to guess how the project is installed, tested and organised, and it guesses wrong.',
    run(ctx) {
      const root = ctx.instructions.filter((i) => i.isRoot);
      if (root.length) return pass(`Found: ${root.map((i) => i.path).join(', ')}.`);
      if (ctx.hasInstructions) {
        return partial(
          `There are only instructions in subfolders (${ctx.instructions.map((i) => i.path).join(', ')}), none at the root.`,
          { description: 'Create an AGENTS.md at the root with what applies to the whole repo, and keep the subfolder files for what is specific to each package.', effort: 'quick' },
        );
      }
      return fail('There is no AGENTS.md, CLAUDE.md, or Cursor or Copilot rules.', {
        description: 'Create an AGENTS.md at the root with: setup, test and lint commands; a folder map; conventions; what not to touch; and how to validate a change. If you use Claude Code, create a CLAUDE.md that only contains "@AGENTS.md". This also unlocks the rest of the instruction checks, which currently score 0.',
        effort: 'quick',
      });
    },
  },
  {
    id: 'instructions-sections',
    category: 'instructions-coverage',
    title: 'The instructions cover the essentials',
    weight: 8,
    why: 'An agent needs to know five things: how to run things, where everything is, which conventions to follow, what not to touch and how to check it has not broken anything. Every gap is a source of mistakes.',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const text = ctx.instructionsText;
      const hasCommandBlock = /```[a-z]*\n[^`]*\b(npm|pnpm|yarn|bun|make|just|pytest|go test|cargo|uv|poetry)\b/i.test(text);
      const found = SECTION_RULES.filter((r) => r.re.test(text) || (r.key === 'commands' && hasCommandBlock));
      const missing = SECTION_RULES.filter((r) => !found.includes(r));
      const score = found.length / SECTION_RULES.length;
      if (!missing.length) return pass('Covers commands, project map, conventions, boundaries and validation.');
      const fix = { description: `Add a section to the instructions for: ${missing.map((m) => m.label).join('; ')}.`, effort: 'quick' as const };
      const msg = `Missing: ${missing.map((m) => m.label).join(', ')}.`;
      return score >= 0.4 ? partial(msg, fix, undefined, score) : { ...fail(msg, fix), score };
    },
  },
  {
    id: 'monorepo-nested',
    category: 'instructions-coverage',
    title: 'Per-package instructions in monorepos',
    weight: 4,
    why: 'In a monorepo each package has its own commands and rules. One file per package stops the agent from applying to the backend what only holds for the frontend.',
    run(ctx) {
      const pkgs = ctx.workspacePackages;
      if (pkgs.length < 2) return na('It does not look like a monorepo.');
      if (!ctx.hasInstructions) return noInstructions();
      const lower = ctx.instructionsLower;
      const covered = pkgs.filter((p) => {
        const base = p.split('/').pop()!.toLowerCase();
        return ctx.instructions.some((i) => i.path.startsWith(p + '/')) || lower.includes(p.toLowerCase()) || (base.length > 3 && new RegExp(`[\\s\`/(]${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\`/),.:]`).test(lower));
      });
      const ratio = covered.length / pkgs.length;
      const parents = [...new Set(pkgs.map((p) => p.split('/')[0]!))];
      const parentsMentioned = parents.filter((d) => lower.includes(d.toLowerCase() + '/'));
      const missing = pkgs.filter((p) => !covered.includes(p));
      if (ratio >= 0.5) return pass(`${covered.length} of ${pkgs.length} packages have their own instructions or are described.`);
      const fix = { description: `Describe what each main package is for in the root AGENTS.md, or add an AGENTS.md to the most important ones (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}).`, effort: 'medium' as const };
      const score = Math.max(ratio, parentsMentioned.length === parents.length ? 0.5 : 0);
      return score > 0
        ? partial(`Only ${covered.length} of ${pkgs.length} packages are described${parentsMentioned.length ? ` (although ${parentsMentioned.map((d) => d + '/').join(', ')} are mentioned)` : ''}.`, fix, missing.slice(0, 10), score)
        : fail(`None of the ${pkgs.length} packages has instructions or is mentioned.`, fix, missing.slice(0, 10));
    },
  },

  // ───────────── 2. Freshness ─────────────
  {
    id: 'commands-valid',
    category: 'instructions-fresh',
    title: 'The commands mentioned exist',
    weight: 10,
    why: 'If the instructions say "npm run e2e" and that script no longer exists, the agent runs it, fails and starts improvising. It is the most common reason an agent "does silly things".',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const refs = new Map<string, ReturnType<typeof parseRunnerCommand>>();
      for (const inst of ctx.instructions) {
        for (const cmd of extractCommandCandidates(inst.content)) {
          const ref = parseRunnerCommand(cmd);
          if (ref) refs.set(`${ref.kind}:${ref.name}`, ref);
        }
      }
      if (!refs.size) {
        return partial('The instructions do not mention any concrete command (npm run…, make…).', {
          description: 'Add the exact commands to install, start, test and lint, in code blocks.',
          effort: 'quick',
        }, undefined, 0.3);
      }
      const broken = [...refs.values()].filter((r) => r && !runnerExists(ctx, r));
      if (!broken.length) return pass(`All ${plural(refs.size, 'command mentioned exists', 'commands mentioned exist')}.`);
      const list = broken.map((r) => `"${r!.raw}" → ${r!.kind === 'script' ? 'no script' : `no ${r!.kind} target`} "${r!.name}"`);
      const ratio = 1 - broken.length / refs.size;
      const fix = { description: `Fix or remove from the instructions: ${broken.map((r) => `"${r!.raw}"`).join(', ')}. Use the real scripts from package.json or the Makefile.`, effort: 'quick' as const };
      return ratio >= 0.5
        ? partial(`${plural(broken.length, 'command mentioned does not exist', 'commands mentioned do not exist')}.`, fix, list, ratio)
        : fail(`${broken.length} of ${refs.size} commands mentioned do not exist.`, fix, list);
    },
  },
  {
    id: 'paths-valid',
    category: 'instructions-fresh',
    title: 'The paths mentioned exist',
    weight: 7,
    why: 'The paths in the instructions are the agent\'s map. If they point to folders that were moved or deleted, it will look in places that do not exist or create files in the wrong place.',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const all = ctx.instructions.flatMap((i) => findPathReferences(ctx, i.content, i.path));
      const unique = new Map(all.map((r) => [r.ref, r]));
      if (!unique.size) {
        return partial('The instructions do not mention any path in the repo.', {
          description: 'Add a map of the main folders and what is in each one (for example `src/api/` → endpoints).',
          effort: 'quick',
        }, undefined, 0.5);
      }
      const missing = [...unique.values()].filter((r) => !r.resolved);
      if (!missing.length) return pass(`All ${unique.size} paths mentioned exist.`);
      const ratio = 1 - missing.length / unique.size;
      const fix = { description: `Update or remove these paths from the instructions: ${missing.map((m) => `\`${m.ref}\``).join(', ')}.`, effort: 'quick' as const };
      const details = missing.map((m) => `${m.ref} does not exist`);
      return ratio >= 0.6
        ? partial(`${plural(missing.length, 'path mentioned does not exist', 'paths mentioned do not exist')}.`, fix, details, ratio)
        : fail(`${missing.length} of ${unique.size} paths mentioned do not exist.`, fix, details);
    },
  },
  {
    id: 'tech-consistency',
    category: 'instructions-fresh',
    title: 'The technology mentioned matches the real one',
    weight: 4,
    why: 'If the instructions say Jest and the repo uses Vitest, or they say npm and there is a pnpm-lock, the agent will write tests or commands that do not work.',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const issues: string[] = [];
      const cmds = ctx.instructions.flatMap((i) => extractCommandCandidates(i.content));
      if (ctx.packageManager) {
        const used = new Set(cmds.map((c) => c.split(/\s+/)[0]).filter((b): b is string => !!b && ['npm', 'pnpm', 'yarn', 'bun'].includes(b)));
        if (used.size && !used.has(ctx.packageManager) && !(ctx.packageManager === 'npm' && used.has('npx'))) {
          issues.push(`The instructions use ${[...used].join('/')} but the repo uses ${ctx.packageManager} (from the lockfile or the packageManager field).`);
        }
      }
      for (const group of TECH_GROUPS) {
        const present = group.members.filter((m) => m.dep.some((d) => ctx.deps.has(d)));
        if (!present.length) continue;
        for (const m of group.members) {
          if (m.mention.test(ctx.instructionsText) && !present.includes(m)) {
            const presentMentioned = present.some((p) => p.mention.test(ctx.instructionsText));
            if (!presentMentioned) issues.push(`The instructions mention ${m.label} as the ${group.name}, but the repo uses ${present.map((p) => p.label).join('/')}.`);
          }
        }
      }
      if (!issues.length) return pass('No contradictions found between the instructions and the dependencies.');
      const fix = { description: `Update the instructions: ${issues.join(' ')}`, effort: 'quick' as const };
      return issues.length === 1 ? partial('There is 1 contradiction with the real technology.', fix, issues) : fail(`There are ${issues.length} contradictions with the real technology.`, fix, issues);
    },
  },
  {
    id: 'instructions-staleness',
    category: 'instructions-fresh',
    title: 'The instructions have not gone stale',
    weight: 4,
    why: 'Instructions are usually written once and then nobody touches them. The more the code changes without them changing, the more likely they are to lie.',
    async run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const log = await ctx.gitLog();
      if (!log.length) return na('The repo has no git history yet.');
      const instPaths = new Set(ctx.instructions.map((i) => i.path));
      const idx = log.findIndex((c) => c.files.some((f) => instPaths.has(f)));
      if (idx === -1) return pass('The instructions are new (not in any commit yet, or older than the history analysed).');
      const last = log[idx]!;
      const newer = log.slice(0, idx).filter((c) => c.files.some((f) => !instPaths.has(f)));
      const days = Math.round((Date.now() - last.date.getTime()) / 86_400_000);

      // Top-level folders that appeared after the last edit and that the instructions never mention.
      const firstSeen = new Map<string, number>();
      log.forEach((c, i) => c.files.forEach((f) => { const top = f.split('/')[0]!; if (f.includes('/')) firstSeen.set(top, i); }));
      const newDirs = [...firstSeen.entries()].filter(([dir, i]) => i < idx && ctx.dirSet.has(dir) && !dir.startsWith('.') && !ctx.instructionsLower.includes(dir.toLowerCase())).map(([d]) => d);

      const details = [`Last edit: ${days} days ago (${last.date.toISOString().slice(0, 10)}).`, `${plural(newer.length, 'code commit', 'code commits')} since then.`];
      if (newDirs.length) details.push(`New folders not mentioned: ${newDirs.join(', ')}.`);
      const fix = { description: `Review the instructions: ${plural(newer.length, 'commit', 'commits')} and ${days} days have passed since the last edit${newDirs.length ? `, and new folders such as ${newDirs.slice(0, 3).join(', ')} are missing` : ''}.`, effort: 'quick' as const };

      if (newer.length > 100 && days > 90) return fail('The instructions look abandoned.', fix, details);
      if ((newer.length > 30 && days > 30) || newDirs.length >= 2) return partial('The instructions are starting to fall behind the code.', fix, details);
      return pass('The instructions were updated recently relative to the code.', details);
    },
  },

  // ───────────── 3. Quality ─────────────
  {
    id: 'instructions-size',
    category: 'instructions-quality',
    title: 'Reasonable size',
    weight: 5,
    why: 'Four lines of instructions do not help, and a thousand eat the agent\'s context and dilute what matters. Ideally it reads in two minutes and links to the rest.',
    run(ctx) {
      const main = ctx.primaryInstruction;
      if (!main) return noInstructions();
      const lines = main.content.split('\n').filter((l) => l.trim()).length;
      const tokens = Math.round(main.content.length / 4);
      const info = [`${main.path}: ${lines} non-empty lines, ~${tokens} tokens.`];
      if (lines < 10) return fail(`${main.path} is too short (${lines} lines).`, { description: 'Expand the instructions with commands, project map, conventions and boundaries. 20-300 lines is a good range.', effort: 'quick' }, info);
      if (lines < 20) return partial(`${main.path} is a bit short (${lines} lines).`, { description: 'Add whatever is missing of commands, map, conventions and boundaries.', effort: 'quick' }, info);
      if (lines <= 400) return pass(`${main.path} has a reasonable size (${lines} lines, ~${tokens} tokens).`, info);
      const fix = { description: `Split ${main.path}: keep the essentials and move the detail to docs/ (or to per-folder AGENTS.md files), linking it with @path in Claude Code.`, effort: 'medium' as const };
      if (lines <= 800) return partial(`${main.path} is long (${lines} lines).`, fix, info);
      return fail(`${main.path} is too long (${lines} lines, ~${tokens} tokens).`, fix, info);
    },
  },
  {
    id: 'instructions-specific',
    category: 'instructions-quality',
    title: 'Concrete instructions, not generic ones',
    weight: 5,
    why: '"Write clean code" changes nothing in how an agent behaves. "Validate inputs with zod in src/api/schemas.ts" does. Generic text takes up context without adding anything.',
    run(ctx) {
      if (!ctx.hasInstructions) return noInstructions();
      const prose = stripCodeBlocks(ctx.instructionsText);
      const generic = prose.split('\n').filter((l) => GENERIC_PATTERNS.some((re) => re.test(l))).map((l) => l.trim().slice(0, 120));
      const codeRefs = extractInlineCode(ctx.instructionsText).length + (ctx.instructionsText.match(/```/g)?.length ?? 0) / 2;
      const lines = prose.split('\n').filter((l) => l.trim()).length || 1;
      const density = codeRefs / lines;
      const details = generic.length ? generic.map((g) => `Generic: "${g}"`) : undefined;
      const fix = { description: `Replace the generic phrases with verifiable rules that name concrete files, libraries or commands${generic.length ? ` (for example, change "${generic[0]}")` : ''}.`, effort: 'quick' as const };
      if (generic.length <= 1 && density >= 0.08) return pass('The instructions are concrete: they mention files, commands and tools.');
      if (generic.length >= 4 || density < 0.03) return fail(`The instructions are too generic (${plural(generic.length, 'filler phrase', 'filler phrases')}, few concrete references).`, fix, details);
      return partial(`There ${generic.length === 1 ? 'is' : 'are'} ${plural(generic.length, 'generic phrase', 'generic phrases')} and few concrete references.`, fix, details);
    },
  },
  {
    id: 'multi-tool-consistency',
    category: 'instructions-quality',
    title: 'A single source of truth across tools',
    weight: 5,
    why: 'If CLAUDE.md, AGENTS.md and the Cursor rules say different things, each agent works with different rules and they end up diverging. The healthy setup is one main file that the others import.',
    async run(ctx) {
      const roots = ctx.instructions.filter((i) => i.isRoot);
      const tools = new Set(roots.map((i) => i.tool));
      if (tools.size < 2) return na('There are only instructions for one tool.');
      const main = ctx.primaryInstruction!;
      const others = roots.filter((i) => i.tool !== main.tool);
      const mainName = main.path.split('/').pop()!;
      const linked = others.filter((o) => o.isSymlink || o.content.trim() === main.content.trim() || o.content.includes(`@${main.path}`) || o.content.includes(mainName));
      const independent = others.filter((o) => !linked.includes(o));
      if (!independent.length) return pass(`${main.path} is the main source and the others reuse it.`);

      const conflicts: string[] = [];
      const pmOf = (txt: string) => new Set((txt.match(/\b(npm|pnpm|yarn|bun) (run|install|test|i)\b/g) ?? []).map((m) => m.split(' ')[0]));
      const mainPm = pmOf(main.content);
      for (const o of independent) {
        const pm = pmOf(o.content);
        if (mainPm.size && pm.size && ![...pm].some((p) => mainPm.has(p))) conflicts.push(`${o.path} uses ${[...pm].join('/')} and ${main.path} uses ${[...mainPm].join('/')}.`);
      }
      const fix = { description: `Keep ${main.path} as the single source and make ${independent.map((o) => o.path).join(', ')} import it (in CLAUDE.md a single "@${mainName}" line is enough) or be a symlink.`, effort: 'quick' as const };
      if (conflicts.length) return fail('The instructions for different tools contradict each other.', fix, conflicts);
      return partial(`There are ${independent.length + 1} independent instruction files that can diverge.`, fix, independent.map((o) => `${o.path} does not reuse ${main.path}`));
    },
  },
];
