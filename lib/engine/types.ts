export const VW = 1600;
export const VH = 900;

export type DrillId = 'reflex' | 'flick' | 'track' | 'call';
export const DRILL_ORDER: DrillId[] = ['reflex', 'flick', 'track', 'call'];

export interface Vec {
  x: number;
  y: number;
}

export type TargetKind = 'flick' | 'track' | 'go' | 'hold';

export interface Target {
  id: number;
  kind: TargetKind;
  x: number;
  y: number;
  r: number;
  bornAt: number;
  /** life length in ms (virtual clock); undefined = until hit */
  ttl?: number;
  /** track drill only: true while the pointer is inside */
  locked?: boolean;
}

export interface Flash {
  x: number;
  y: number;
  at: number;
  kind: 'hit' | 'miss' | 'reject' | 'false';
}

export type ReflexState = 'wait' | 'go' | 'early' | 'show' | 'lapse';

export interface DrillHud {
  label: string;
  value: string;
}

export interface DrillView {
  id: DrillId;
  targets: Target[];
  flashes: Flash[];
  hud: DrillHud;
  reflex?: { state: ReflexState; lastMs: number | null; trials: number[] };
  pointer?: Vec | null;
}

export interface DrillScore {
  id: DrillId;
  /** normalised 0..1000 */
  score: number;
  /** human readable headline value, e.g. "231 ms" */
  headline: string;
  raw: Record<string, number>;
}

export type StyleId = 'entry' | 'marksman' | 'anchor' | 'shotcaller' | 'flex';

export interface RunResult {
  total: number;
  drills: Record<DrillId, DrillScore>;
  style: StyleId;
  tier: string;
  durationMs: number;
}

export type SessionPhase = 'countdown' | 'intro' | 'drill' | 'done';

export interface SessionView {
  phase: SessionPhase;
  drillIndex: number;
  drillId: DrillId;
  /** ms left in the current phase */
  phaseLeftMs: number;
  phaseTotalMs: number;
  drill: DrillView | null;
}
