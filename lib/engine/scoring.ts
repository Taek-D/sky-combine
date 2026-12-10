import type { DrillId, DrillScore, StyleId } from './types';

export interface StyleInfo {
  id: StyleId;
  name: string;
  line: string;
}

export const STYLES: Record<StyleId, StyleInfo> = {
  entry: { id: 'entry', name: 'Entry', line: 'First to react, first to fire.' },
  marksman: { id: 'marksman', name: 'Marksman', line: 'Fast hands, clean picks.' },
  anchor: { id: 'anchor', name: 'Anchor', line: 'Locks on and never lets go.' },
  shotcaller: { id: 'shotcaller', name: 'Shotcaller', line: 'Reads the play before it happens.' },
  flex: { id: 'flex', name: 'Flex', line: 'Solid everywhere. Fits any role.' },
};

const STYLE_BY_DRILL: Record<DrillId, StyleId> = {
  reflex: 'entry',
  flick: 'marksman',
  track: 'anchor',
  call: 'shotcaller',
};

/** Balanced profile threshold: every drill at least FLEX_MIN and spread under FLEX_SPREAD. */
export const FLEX_MIN = 450;
export const FLEX_SPREAD = 150;

export function pickStyle(drills: Record<DrillId, DrillScore>): StyleId {
  const entries = Object.values(drills);
  const scores = entries.map((d) => d.score);
  const max = Math.max(...scores);
  const min = Math.min(...scores);
  if (min >= FLEX_MIN && max - min < FLEX_SPREAD) return 'flex';
  // ties resolve in drill order (reflex, flick, track, call)
  const best = entries.find((d) => d.score === max)!;
  return STYLE_BY_DRILL[best.id];
}

export const TIERS: { min: number; name: string }[] = [
  { min: 3000, name: 'Franchise' },
  { min: 2200, name: 'Starter' },
  { min: 1400, name: 'Prospect' },
  { min: 0, name: 'Rookie' },
];

export function tierFor(total: number): string {
  return TIERS.find((t) => total >= t.min)!.name;
}

/** Share of earlier scores strictly below this one, 0..100. Empty history = 100. */
export function percentile(total: number, others: number[]): number {
  if (others.length === 0) return 100;
  const below = others.filter((s) => s < total).length;
  return Math.round((below / others.length) * 100);
}
