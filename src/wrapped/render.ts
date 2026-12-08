import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import type { Level } from '../engine/types.js';
import type { WrappedStats } from './stats.js';

const require = createRequire(import.meta.url);
const fontFile = (pkg: string, file: string) => readFileSync(require.resolve(`@fontsource/${pkg}/files/${file}`));

/** One colour per level, like a traffic light. The brand lime is also the colour of the top level. */
export const LEVEL_COLOR: Record<Level, string> = {
  'agentlight': '#C6F432', // 80–100
  'agent-friendly': '#FFB020', // 60–79
  'needs-help': '#FF8A3D', // 40–59
  'hostile': '#FF5D5D', // 0–39
};

const BRAND = '#C6F432';
const BG = '#0A0D12';
const PANEL = '#11161D';
const BORDER = '#1E2630';
const TEXT = '#EEF1F4';
const MUTED = '#A3AFBB';
const DIM = '#7F8B97';

type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown } };
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({ type, props: { style: { display: 'flex', ...style }, children } });
const serif = { fontFamily: 'Instrument Serif', fontStyle: 'italic', fontWeight: 400 };
const mono = { fontFamily: 'Geist Mono' };

function truncateMiddle(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, Math.floor(max / 2) - 1)}…${s.slice(-Math.ceil(max / 2) + 1)}`;
}

function truncateEnd(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

interface Tile { value: string; label: string; sub?: string; highlight?: boolean }

function tile({ value, label, sub, highlight }: Tile): Node {
  return el('div', {
    flexDirection: 'column',
    justifyContent: 'flex-end',
    flex: 1,
    minWidth: 0,
    padding: '20px 24px',
    borderRadius: 20,
    backgroundColor: highlight ? BRAND : PANEL,
    border: `1px solid ${highlight ? BRAND : BORDER}`,
    color: highlight ? BG : TEXT,
  }, [
    el('div', { fontSize: 52, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1 }, value),
    el('div', { fontSize: 21, fontWeight: highlight ? 700 : 500, marginTop: 10 }, label),
    el('div', { fontSize: 17, color: highlight ? '#2B3A0A' : DIM, marginTop: 4, height: 22 }, sub ?? ''),
  ]);
}

export function wrappedTiles(s: WrappedStats): Tile[] {
  const refsTile: Tile = s.hasInstructions
    ? { value: String(s.brokenRefs), label: s.brokenRefs === 1 ? 'broken reference' : 'broken references', sub: 'in the agent instructions' }
    : { value: '—', label: 'no instructions yet', sub: 'add an AGENTS.md to start' };

  const fixes = s.quickFixes;
  const reachTile: Tile =
    s.score >= 100 || !s.nextFix
      ? { value: '0', label: 'fixes left', sub: 'every check passes' }
      : fixes > 0
        ? { value: `+${s.quickGain} pts`, label: 'within reach', sub: `with ${fixes} quick ${fixes === 1 ? 'fix' : 'fixes'}` }
        : { value: `+${100 - s.score} pts`, label: 'within reach', sub: 'with a few larger fixes' };

  const celebrateRefs = s.hasInstructions && s.brokenRefs === 0;
  refsTile.highlight = celebrateRefs;
  reachTile.highlight = !celebrateRefs;

  return [
    { value: `${s.checksPassing}/${s.checksTotal}`, label: 'checks passing', sub: 'out of the ones that apply' },
    refsTile,
    reachTile,
    { value: `${s.aiPercent}%`, label: 'written with AI', sub: s.aiTools.length ? s.aiTools.slice(0, 2).join(', ') : 'of the recent commits' },
  ];
}

export function wrappedTree(s: WrappedStats): Node {
  const color = LEVEL_COLOR[s.level];
  const delta = s.before !== undefined && s.before !== s.score ? s.score - s.before : null;
  const rest = s.archetype.name.slice(s.archetype.lead.length);
  const tiles = wrappedTiles(s);
  const lamps = ['hostile', 'needs-help', 'agent-friendly', 'agentlight'] as const;

  // Satori sizes boxes without the padding: 1200x630 minus 2x48 horizontally and 44+36 vertically.
  return el('div', { width: 1104, height: 550, padding: '44px 48px 36px', backgroundColor: BG, color: TEXT, fontFamily: 'Geist', flexDirection: 'column' }, [
    el('div', { flex: 1, gap: 40 }, [
      // Left: who, how much and what kind.
      el('div', { width: 500, flexDirection: 'column' }, [
        el('div', { alignItems: 'center', gap: 16 }, [
          el('div', { gap: 7, padding: '8px 11px', backgroundColor: PANEL, border: `1px solid ${BORDER}`, borderRadius: 999 },
            lamps.map((l) => el('div', { width: 16, height: 16, borderRadius: 999, backgroundColor: l === s.level ? LEVEL_COLOR[l] : '#232B35' }))),
          el('div', { alignItems: 'baseline', fontSize: 23, fontWeight: 700 }, [
            el('span', {}, 'agentlight'),
            el('span', { ...serif, fontSize: 28, color: BRAND, marginLeft: 7 }, 'wrapped'),
          ]),
        ]),
        el('div', { ...mono, fontWeight: 500, fontSize: 22, color: MUTED, marginTop: 28 }, truncateMiddle(s.repoName, 34)),
        el('div', { alignItems: 'flex-end', marginTop: 10 }, [
          el('div', { fontSize: 168, fontWeight: 800, letterSpacing: -9, lineHeight: 0.82, color }, String(s.score)),
          el('div', { flexDirection: 'column', alignItems: 'flex-start', marginLeft: 20, marginBottom: 4 }, delta === null
            ? [el('div', { fontSize: 30, color: DIM }, '/100')]
            : [
                el('div', { fontSize: 26, fontWeight: 800, color: BG, backgroundColor: color, borderRadius: 999, padding: '3px 14px' }, `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`),
                el('div', { fontSize: 22, color: DIM, marginTop: 8 }, `from ${s.before}`),
              ]),
        ]),
        el('div', { fontSize: 28, fontWeight: 700, color, marginTop: 18 }, s.levelLabel),
        el('div', { flexWrap: 'wrap', alignItems: 'baseline', marginTop: 'auto', lineHeight: 1.05 }, [
          el('span', { ...serif, fontSize: 52, color, marginRight: rest.startsWith(' ') ? 12 : 0 }, s.archetype.lead),
          el('span', { fontSize: 44, fontWeight: 800, letterSpacing: -1.5 }, rest.trim()),
        ]),
        el('div', { fontSize: 21, lineHeight: 1.35, color: MUTED, marginTop: 10 }, s.archetype.tagline),
      ]),
      // Right: four numbers that say something about the repo.
      el('div', { flex: 1, flexDirection: 'column', gap: 16 }, [
        el('div', { flex: 1, gap: 16 }, [tile(tiles[0]!), tile(tiles[1]!)]),
        el('div', { flex: 1, gap: 16 }, [tile(tiles[2]!), tile(tiles[3]!)]),
      ]),
    ]),
    el('div', { justifyContent: 'space-between', alignItems: 'center', marginTop: 26, paddingTop: 18, borderTop: `1px solid ${BORDER}`, fontSize: 19 }, [
      s.nextFix
        ? el('div', { color: '#C9D2DB' }, [
            el('span', { color, fontWeight: 700, marginRight: 8 }, 'Next:'),
            el('span', {}, `${truncateEnd(s.nextFix.title, 44)} · +${s.nextFix.gain} pts`),
          ])
        : el('div', { color: '#C9D2DB' }, 'Analysed locally · nothing leaves your machine'),
      el('div', { fontWeight: 700 }, [
        el('span', { marginRight: 10 }, 'Yours?'),
        el('span', { ...mono, fontWeight: 500, color: BRAND }, 'npx agentlight'),
      ]),
    ]),
  ]);
}

export async function renderWrappedPng(s: WrappedStats): Promise<Buffer> {
  const svg = await satori(wrappedTree(s) as never, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Geist', data: fontFile('geist-sans', 'geist-sans-latin-400-normal.woff'), weight: 400, style: 'normal' },
      { name: 'Geist', data: fontFile('geist-sans', 'geist-sans-latin-500-normal.woff'), weight: 500, style: 'normal' },
      { name: 'Geist', data: fontFile('geist-sans', 'geist-sans-latin-700-normal.woff'), weight: 700, style: 'normal' },
      { name: 'Geist', data: fontFile('geist-sans', 'geist-sans-latin-800-normal.woff'), weight: 800, style: 'normal' },
      { name: 'Geist Mono', data: fontFile('geist-mono', 'geist-mono-latin-500-normal.woff'), weight: 500, style: 'normal' },
      { name: 'Instrument Serif', data: fontFile('instrument-serif', 'instrument-serif-latin-400-italic.woff'), weight: 400, style: 'italic' },
    ],
  });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}
