import { DRILL_ORDER, type DrillId } from './engine/types';

export type RawDrillStats = Partial<Record<string, number>>;
export type RawRunStats = Partial<Record<DrillId, RawDrillStats>>;

export interface RecordRun {
  id?: number;
  tag: string;
  createdAt: number;
  hidden: 0 | 1;
  raw?: RawRunStats;
}

export interface DayRecord {
  drill: DrillId;
  runId?: number;
  tag: string;
  value: number;
  text: string;
}

export const RECORD_TEXT: Record<DrillId, { label: string; phrase: string }> = {
  reflex: { label: 'FASTEST REFLEX', phrase: 'fastest reflex' },
  flick: { label: 'MOST FLICK HITS', phrase: 'most flick hits' },
  track: { label: 'BEST TRACK', phrase: 'best track' },
  call: { label: 'BEST CALLS', phrase: 'best calls' },
};

export function recordValue(drill: DrillId, raw?: RawDrillStats): number | null {
  if (!raw) return null;

  if (drill === 'reflex' || drill === 'flick' || drill === 'track') {
    const key = drill === 'reflex' ? 'medianMs' : drill === 'flick' ? 'hits' : 'onTargetPct';
    const value = raw[key];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  }

  const counts = [raw.hits, raw.misses, raw.falseAlarms, raw.correctRejects];
  if (counts.some((value) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return null;
  const [hits, misses, falseAlarms, correctRejects] = counts as [number, number, number, number];
  const decided = hits + misses + falseAlarms + correctRejects;
  return decided > 0 ? (hits + correctRejects) / decided : null;
}

function valueText(drill: DrillId, value: number) {
  if (drill === 'reflex') return `${Math.round(value)} ms`;
  if (drill === 'flick') return `${Math.round(value)} hits`;
  return `${Math.round(value * 100)}%`;
}

function isEarlier(run: RecordRun, current: RecordRun) {
  return run.createdAt < current.createdAt || (run.createdAt === current.createdAt && (run.id ?? Infinity) < (current.id ?? Infinity));
}

export function todaysBest(runs: readonly RecordRun[]): Partial<Record<DrillId, DayRecord>> {
  const winners: Partial<Record<DrillId, { run: RecordRun; value: number }>> = {};

  for (const run of runs) {
    if (run.hidden !== 0 || !run.raw) continue;

    for (const drill of DRILL_ORDER) {
      const value = recordValue(drill, run.raw[drill]);
      if (value === null) continue;

      const current = winners[drill];
      const isBetter = current === undefined || (drill === 'reflex' ? value < current.value : value > current.value);
      if (isBetter || (current && value === current.value && isEarlier(run, current.run))) {
        winners[drill] = { run, value };
      }
    }
  }

  const best: Partial<Record<DrillId, DayRecord>> = {};
  for (const drill of DRILL_ORDER) {
    const winner = winners[drill];
    if (!winner) continue;
    best[drill] = {
      drill,
      runId: winner.run.id,
      tag: winner.run.tag,
      value: winner.value,
      text: valueText(drill, winner.value),
    };
  }
  return best;
}

export function recordsHeldBy(runId: number | undefined, best: Partial<Record<DrillId, DayRecord>>): DrillId[] {
  if (runId === undefined) return [];
  return DRILL_ORDER.filter((drill) => best[drill]?.runId === runId);
}