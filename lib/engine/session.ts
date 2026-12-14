import { createDrill, type Drill } from './drills';
import { createRng, type Rng } from './rng';
import { pickStyle, tierFor } from './scoring';
import { DRILL_ORDER, type DrillId, type DrillScore, type RunResult, type SessionView, type Vec } from './types';

export interface SessionConfig {
  countdownMs: number;
  introMs: number;
  drillMs: number;
  seed: number;
}

export const DEFAULT_CONFIG: Omit<SessionConfig, 'seed'> = {
  countdownMs: 3000,
  introMs: 2200,
  drillMs: 18000,
};

/** Total length of one run with the default config (about 83 s). */
export const RUN_LENGTH_MS =
  DEFAULT_CONFIG.countdownMs + DRILL_ORDER.length * (DEFAULT_CONFIG.introMs + DEFAULT_CONFIG.drillMs);

/**
 * One player's run: countdown, then intro + drill for each of the four drills.
 * Time is passed in from outside (virtual clock), so the same code runs in the
 * browser, in unit tests and in the sped-up soak test.
 */
export class Session {
  readonly cfg: SessionConfig;
  private rng: Rng;
  phase: SessionView['phase'] = 'countdown';
  drillIndex = 0;
  private phaseStart = 0;
  private startedAt = 0;
  private lastNow = 0;
  private drill: Drill | null = null;
  private scores: Partial<Record<DrillId, DrillScore>> = {};
  private banked = 0;
  private lastScore: DrillScore | null = null;
  result: RunResult | null = null;
  /** last time the player touched the mouse (virtual clock) */
  lastInputAt = 0;

  constructor(cfg: Partial<SessionConfig> = {}) {
    this.cfg = { ...DEFAULT_CONFIG, seed: Date.now() & 0xffffffff, ...cfg };
    this.rng = createRng(this.cfg.seed);
  }

  start(now: number) {
    this.phase = 'countdown';
    this.phaseStart = now;
    this.startedAt = now;
    this.lastNow = now;
    this.lastInputAt = now;
  }

  get drillId(): DrillId {
    return DRILL_ORDER[Math.min(this.drillIndex, DRILL_ORDER.length - 1)];
  }

  get currentDrill(): Drill | null {
    return this.drill;
  }

  private phaseLength(): number {
    if (this.phase === 'countdown') return this.cfg.countdownMs;
    if (this.phase === 'intro') return this.cfg.introMs;
    if (this.phase === 'drill') return this.cfg.drillMs;
    return 0;
  }

  update(now: number) {
    const dt = Math.max(0, Math.min(now - this.lastNow, 250)); // clamp tab-switch jumps
    this.lastNow = now;
    if (this.phase === 'done') return;
    // advance through as many phase boundaries as needed (big jumps in tests)
    for (let guard = 0; guard < 12; guard++) {
      const end = this.phaseStart + this.phaseLength();
      if (now < end) break;
      this.advance(end);
      if (this.isDone()) return;
    }
    if (this.phase === 'drill' && this.drill) this.drill.update(now, dt);
  }

  private advance(at: number) {
    if (this.phase === 'countdown') {
      this.phase = 'intro';
    } else if (this.phase === 'intro') {
      this.phase = 'drill';
      this.drill = createDrill(this.drillId, this.rng, this.cfg.drillMs);
      this.drill.start(at);
      this.lastScore = null;
    } else if (this.phase === 'drill') {
      if (this.drill) {
        const score = this.drill.finish(at);
        this.scores[this.drill.id] = score;
        this.banked += score.score;
        this.lastScore = score;
      }
      this.drill = null;
      this.drillIndex++;
      if (this.drillIndex >= DRILL_ORDER.length) {
        this.finishRun(at);
        return;
      }
      this.phase = 'intro';
    }
    this.phaseStart = at;
  }

  private finishRun(at: number) {
    const drills = this.scores as Record<DrillId, DrillScore>;
    const total = DRILL_ORDER.reduce((s, id) => s + drills[id].score, 0);
    this.result = { total, drills, style: pickStyle(drills), tier: tierFor(total), durationMs: Math.round(at - this.startedAt) };
    this.phase = 'done';
    this.drill = null;
  }

  isDone(): boolean {
    return this.phase === 'done';
  }

  pointerDown(p: Vec, now: number) {
    this.lastInputAt = now;
    if (this.phase === 'drill' && this.drill) this.drill.pointerDown(p, now);
  }

  pointerMove(p: Vec, now: number) {
    this.lastInputAt = now;
    if (this.phase === 'drill' && this.drill) this.drill.pointerMove(p, now);
  }

  view(now: number): SessionView {
    const total = this.phaseLength();
    const drill = this.drill ? this.drill.view(now) : null;
    return {
      phase: this.phase,
      drillIndex: this.drillIndex,
      drillId: this.drillId,
      phaseTotalMs: total,
      phaseLeftMs: Math.max(0, this.phaseStart + total - now),
      drill,
      banked: this.banked,
      live: this.banked + (drill ? drill.live : 0),
      lastScore: this.lastScore,
    };
  }
}
