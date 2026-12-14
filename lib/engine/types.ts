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
  /** reject = red square left alone (Call), expired = blue circle timed out (Call) */
  kind: 'hit' | 'miss' | 'reject' | 'false' | 'expired';
  /** increases by one per flash within a drill, so the effects layer can spot new ones */
  seq: number;
  /** streak after this event (0 = broken) */
  streak: number;
  /** time to hit in ms, for hits */
  ms?: number;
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
  /** Flick and Call: right actions in a row. 0 for Reflex and Track. */
  streak: number;
  bestStreak: number;
  /** Track only: how long the cursor has stayed on the target without leaving (ms) */
  lockMs?: number;
  /**
   * Points earned so far in this drill, for the HUD only. It reaches the drill's real
   * score by the end of the drill; the saved score always comes from finish().
   */
  live: number;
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
  /** sum of the finished drills' scores */
  banked: number;
  /** banked + the current drill's live points (HUD only) */
  live: number;
  /** score of the drill that just ended (shown during the next intro), else null */
  lastScore: DrillScore | null;
}
