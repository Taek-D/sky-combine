import Dexie, { type Table } from 'dexie';
import type { DrillId, RunResult, StyleId } from '../engine/types';
import { percentile } from '../engine/scoring';
import { notify } from '../channel';

export interface RunRecord {
  id?: number;
  tag: string;
  total: number;
  style: StyleId;
  tier: string;
  scores: Record<DrillId, number>;
  headlines: Record<DrillId, string>;
  durationMs: number;
  createdAt: number;
  /** local calendar day, YYYY-MM-DD */
  day: string;
  event: string;
  /** 1 = hidden by operator (kept for stats, not shown on boards) */
  hidden: 0 | 1;
  raw?: Partial<Record<DrillId, Record<string, number>>>;
}

interface Setting {
  key: string;
  value: unknown;
}

class SkyDB extends Dexie {
  runs!: Table<RunRecord, number>;
  settings!: Table<Setting, string>;
  constructor() {
    super('sky-combine');
    this.version(1).stores({
      runs: '++id, day, total, createdAt, [day+hidden]',
      settings: 'key',
    });
  }
}

let _db: SkyDB | null = null;
export function db(): SkyDB {
  if (!_db) _db = new SkyDB();
  return _db;
}

export function localDay(ts = Date.now()): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const DEFAULT_TAG = '???';

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db().settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setSetting(key: string, value: unknown) {
  await db().settings.put({ key, value });
  notify({ type: 'settings' });
}

/** Save the run immediately (tag "???"); the player can rename it afterwards. */
export async function saveRun(result: RunResult): Promise<RunRecord> {
  const now = Date.now();
  const scores = {} as Record<DrillId, number>;
  const headlines = {} as Record<DrillId, string>;
  const raw = {} as Record<DrillId, Record<string, number>>;
  for (const [id, d] of Object.entries(result.drills)) {
    scores[id as DrillId] = d.score;
    headlines[id as DrillId] = d.headline;
    raw[id as DrillId] = d.raw;
  }
  const rec: RunRecord = {
    tag: DEFAULT_TAG,
    total: result.total,
    style: result.style,
    tier: result.tier,
    scores,
    headlines,
    durationMs: result.durationMs,
    createdAt: now,
    day: localDay(now),
    event: await getSetting('eventName', 'Cloud9 Booth'),
    hidden: 0,
    raw,
  };
  rec.id = await db().runs.add(rec);
  notify({ type: 'run-saved', id: rec.id });
  return rec;
}

export async function setTag(id: number, tag: string) {
  await db().runs.update(id, { tag });
  notify({ type: 'run-updated', id });
}

export async function visibleRunsForDay(day = localDay()): Promise<RunRecord[]> {
  return db().runs.where('[day+hidden]').equals([day, 0]).toArray();
}

export async function topForDay(n: number, day = localDay()): Promise<RunRecord[]> {
  const rows = await visibleRunsForDay(day);
  return rows.sort((a, b) => b.total - a.total || a.createdAt - b.createdAt).slice(0, n);
}

export async function topAllTime(n: number): Promise<RunRecord[]> {
  const rows = await db().runs.orderBy('total').reverse().filter((r) => r.hidden === 0).limit(n).toArray();
  return rows;
}

export async function latestRun(): Promise<RunRecord | undefined> {
  return db().runs.orderBy('createdAt').reverse().filter((r) => r.hidden === 0).first();
}

/** Rank (1-based) among today's visible runs and percentile against the runs before it. */
export async function standing(rec: RunRecord): Promise<{ rank: number; pct: number; count: number }> {
  const rows = await visibleRunsForDay(rec.day);
  const others = rows.filter((r) => r.id !== rec.id).map((r) => r.total);
  const rank = others.filter((t) => t > rec.total).length + 1;
  return { rank, pct: percentile(rec.total, others), count: rows.length };
}

export async function runsForDay(day = localDay()): Promise<RunRecord[]> {
  return db().runs.where('day').equals(day).reverse().sortBy('createdAt');
}

export async function setHidden(id: number, hidden: boolean) {
  await db().runs.update(id, { hidden: hidden ? 1 : 0 });
  notify({ type: 'run-updated', id });
}

export async function clearDay(day = localDay()) {
  await db().runs.where('day').equals(day).delete();
  notify({ type: 'cleared' });
}

export async function exportCsv(): Promise<string> {
  const rows = await db().runs.orderBy('createdAt').toArray();
  const head = ['id', 'created_at', 'day', 'event', 'tag', 'total', 'tier', 'style', 'reflex', 'flick', 'track', 'call', 'duration_ms', 'hidden'];
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) =>
    [r.id, new Date(r.createdAt).toISOString(), r.day, r.event, r.tag, r.total, r.tier, r.style, r.scores.reflex, r.scores.flick, r.scores.track, r.scores.call, r.durationMs, r.hidden]
      .map(esc)
      .join(','),
  );
  return [head.join(','), ...lines].join('\n');
}

export async function countRuns(): Promise<number> {
  return db().runs.count();
}
