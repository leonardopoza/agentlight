import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import type { WrappedStats } from './stats.js';

const require = createRequire(import.meta.url);
const font = (weight: 400 | 500 | 700) => readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`));

const LEVEL_COLOR: Record<string, string> = {
  'agentlight': '#5DCAA5',
  'Agent-friendly': '#85B7EB',
  'Works with help': '#EF9F27',
  'Hostile to agents': '#F0997B',
};

type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown } };
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({ type, props: { style: { display: 'flex', ...style }, children } });

function stat(label: string, value: string, sub?: string): Node {
  return el('div', { flexDirection: 'column', backgroundColor: '#1c1f26', borderRadius: 16, padding: '18px 22px', flex: 1, minWidth: 0 }, [
    el('div', { fontSize: 20, color: '#9aa0aa' }, label),
    el('div', { fontSize: 38, fontWeight: 700, color: '#f2f3f5', marginTop: 4 }, value),
    ...(sub ? [el('div', { fontSize: 18, color: '#9aa0aa', marginTop: 2 }, sub)] : []),
  ]);
}

function truncateMiddle(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, Math.floor(max / 2) - 1)}…${s.slice(-Math.ceil(max / 2) + 1)}`;
}

export function wrappedTree(s: WrappedStats): Node {
  const accent = LEVEL_COLOR[s.levelLabel] ?? '#85B7EB';
  const monsterName = s.monster ? truncateMiddle(s.monster.file.split('/').pop() ?? s.monster.file, 22) : '—';
  const hour = s.favoriteHour === null ? '—' : `${String(s.favoriteHour).padStart(2, '0')}:00`;

  // Satori sizes boxes without the padding, so the inner box is 1200x630 minus 2x56.
  return el('div', { width: 1088, height: 518, backgroundColor: '#0f1115', padding: 56, flexDirection: 'column', fontFamily: 'Inter', color: '#f2f3f5' }, [
    el('div', { justifyContent: 'space-between', alignItems: 'center' }, [
      el('div', { fontSize: 26, color: '#9aa0aa' }, truncateMiddle(s.repoName, 40)),
      el('div', { fontSize: 22, color: accent, border: `2px solid ${accent}`, borderRadius: 999, padding: '6px 18px' }, 'agentlight Wrapped'),
    ]),
    el('div', { marginTop: 28, alignItems: 'flex-end' }, [
      ...(s.before !== undefined && s.before !== s.score
        ? [el('div', { fontSize: 44, color: '#5f6470', marginRight: 20, marginBottom: 22 }, `from ${s.before} to`)]
        : []),
      el('div', { fontSize: 140, fontWeight: 700, lineHeight: 1, color: accent }, String(s.score)),
      el('div', { flexDirection: 'column', marginLeft: 22, marginBottom: 16 }, [
        el('div', { fontSize: 30, color: '#9aa0aa' }, '/100'),
        el('div', { fontSize: 34, fontWeight: 500 }, s.levelLabel),
      ]),
    ]),
    el('div', { flexDirection: 'column', marginTop: 22 }, [
      el('div', { fontSize: 40, fontWeight: 700 }, s.archetype.name),
      el('div', { fontSize: 24, color: '#9aa0aa', marginTop: 4 }, s.archetype.tagline),
    ]),
    el('div', { marginTop: 34, gap: 16 }, [
      stat('AI commits', `${s.aiPercent}%`, s.aiTools.length ? s.aiTools.slice(0, 2).join(', ') : undefined),
      stat('Favourite hour', hour, s.nightPercent ? `${s.nightPercent}% after midnight` : undefined),
      stat('The monster', s.monster ? `${s.monster.lines.toLocaleString('en-US')} lines` : '—', s.monster ? monsterName : undefined),
      stat('TODOs', s.todos.toLocaleString('en-US'), s.weekendPercent ? `${s.weekendPercent}% weekend commits` : undefined),
    ]),
    el('div', { marginTop: 'auto', justifyContent: 'space-between', fontSize: 20, color: '#5f6470' }, [
      el('div', {}, 'npx agentlight'),
      el('div', {}, 'Analysed locally · nothing leaves your machine'),
    ]),
  ]);
}

export async function renderWrappedPng(s: WrappedStats): Promise<Buffer> {
  const svg = await satori(wrappedTree(s) as never, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Inter', data: font(400), weight: 400, style: 'normal' },
      { name: 'Inter', data: font(500), weight: 500, style: 'normal' },
      { name: 'Inter', data: font(700), weight: 700, style: 'normal' },
    ],
  });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
