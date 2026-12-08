import type { CheckResult, Report } from './engine/types.js';

const ICON: Record<CheckResult['status'], string> = { pass: '✅', partial: '⚠️', fail: '❌', 'n/a': '➖' };

export function renderReport(r: Report): string {
  const lines: string[] = [];
  lines.push(`# agentlight: ${r.score}/100 · ${r.levelLabel}`);
  lines.push(`Repo: ${r.repo.name}`);
  lines.push('');
  lines.push('## By category');
  for (const c of r.categories) {
    const checks = r.checks.filter((k) => k.category === c.id);
    const allNa = checks.every((k) => k.status === 'n/a');
    lines.push(`- ${c.name}: ${allNa ? 'not applicable' : `${c.score}/${c.weight}`}`);
  }
  lines.push('');
  lines.push('## Checks');
  for (const k of r.checks) {
    lines.push(`- ${ICON[k.status]} \`${k.id}\` ${k.title}: ${k.message}`);
    for (const d of k.details?.slice(0, 6) ?? []) lines.push(`  - ${d}`);
  }
  if (r.fixPlan.length) {
    lines.push('');
    lines.push(renderFixPlan(r, 5));
  }
  lines.push('');
  lines.push('## Detected');
  lines.push(`- Instructions: ${r.detected.instructionFiles.join(', ') || 'none'}`);
  lines.push(`- AI tools: ${r.detected.agentTools.join(', ') || 'none'}`);
  if (r.aiUsage.commitsAnalyzed) {
    lines.push(`- AI commits: ${r.aiUsage.percent}% of the last ${r.aiUsage.commitsAnalyzed}${r.aiUsage.tools.length ? ` (${r.aiUsage.tools.join(', ')})` : ''} · informational, does not count towards the score`);
  }
  return lines.join('\n');
}

export function renderFixPlan(r: Report, limit = r.fixPlan.length): string {
  if (!r.fixPlan.length) return `## Fix plan\nNothing to fix: ${r.score}/100.`;
  const lines = [`## Fix plan (from ${r.score} to ${Math.min(100, r.score + r.fixPlan.reduce((s, f) => s + f.gain, 0))} if you apply everything)`];
  const quick = r.fixPlan.filter((f) => f.effort === 'quick').slice(0, limit);
  const medium = r.fixPlan.filter((f) => f.effort === 'medium').slice(0, limit);
  if (quick.length) {
    lines.push('', '### Quick (under 15 minutes)');
    quick.forEach((f, i) => lines.push(`${i + 1}. +${f.gain} · \`${f.checkId}\` ${f.description}`));
  }
  if (medium.length) {
    lines.push('', '### An afternoon');
    medium.forEach((f, i) => lines.push(`${i + 1}. +${f.gain} · \`${f.checkId}\` ${f.description}`));
  }
  return lines.join('\n');
}
