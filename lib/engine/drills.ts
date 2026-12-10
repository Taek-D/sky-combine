import { clamp, dist, median, range, type Rng } from './rng';
import {
  VH,
  VW,
  type DrillHud,
  type DrillId,
  type DrillScore,
  type DrillView,
  type Flash,
  type ReflexState,
  type Target,
  type Vec,
} from './types';

/** Playable area inside the HUD (virtual coordinates). */
export const ARENA = { left: 120, top: 150, right: VW - 120, bottom: VH - 70 } as const;

const FLASH_MS = 450;

export interface Drill {
  readonly id: DrillId;
  start(now: number): void;
  update(now: number, dt: number): void;
  pointerDown(p: Vec, now: number): void;
  pointerMove(p: Vec, now: number): void;
  view(now: number): DrillView;
  finish(now: number): DrillScore;
}

abstract class BaseDrill implements Drill {
  abstract readonly id: DrillId;
  protected flashes: Flash[] = [];
  protected targets: Target[] = [];
  protected nextId = 1;
  protected pointer: Vec | null = null;

  constructor(protected rng: Rng) {}

  start(_now: number): void {}
  update(now: number, _dt: number): void {
    // drop old flashes so arrays never grow over a long booth day
    if (this.flashes.length) this.flashes = this.flashes.filter((f) => now - f.at < FLASH_MS);
  }
  pointerDown(_p: Vec, _now: number): void {}
  pointerMove(p: Vec, _now: number): void {
    this.pointer = p;
  }
  protected abstract hud(): DrillHud;
  view(_now: number): DrillView {
    return { id: this.id, targets: this.targets, flashes: this.flashes, hud: this.hud(), pointer: this.pointer };
  }
  abstract finish(now: number): DrillScore;

  protected randomPoint(margin: number, avoid?: Vec, minGap = 0): Vec {
    for (let i = 0; i < 12; i++) {
      const p = {
        x: range(this.rng, ARENA.left + margin, ARENA.right - margin),
        y: range(this.rng, ARENA.top + margin, ARENA.bottom - margin),
      };
      if (!avoid || dist(p.x, p.y, avoid.x, avoid.y) >= minGap) return p;
    }
    return { x: (ARENA.left + ARENA.right) / 2, y: (ARENA.top + ARENA.bottom) / 2 };
  }
}

/* ------------------------------------------------------------------ */
/* 1. REFLEX: click the moment the panel turns blue                     */
/* ------------------------------------------------------------------ */

export const REFLEX = {
  minDelay: 900,
  maxDelay: 2600,
  lapseMs: 1200,
  showMs: 650,
  best: 160,
  worst: 450,
  falseStartPenalty: 60,
};

export class ReflexDrill extends BaseDrill {
  readonly id = 'reflex' as const;
  state: ReflexState = 'wait';
  private stateAt = 0;
  private goAt = 0;
  trials: number[] = [];
  falseStarts = 0;
  lapses = 0;
  private lastMs: number | null = null;

  start(now: number) {
    this.arm(now);
  }

  private arm(now: number) {
    this.state = 'wait';
    this.stateAt = now;
    this.goAt = now + range(this.rng, REFLEX.minDelay, REFLEX.maxDelay);
  }

  update(now: number, dt: number) {
    super.update(now, dt);
    if (this.state === 'wait' && now >= this.goAt) {
      this.state = 'go';
      this.stateAt = this.goAt;
    } else if (this.state === 'go' && now - this.stateAt > REFLEX.lapseMs) {
      this.lapses++;
      this.state = 'lapse';
      this.stateAt = now;
    } else if ((this.state === 'early' || this.state === 'show' || this.state === 'lapse') && now - this.stateAt > REFLEX.showMs) {
      this.arm(now);
    }
  }

  pointerDown(_p: Vec, now: number) {
    if (this.state === 'wait') {
      this.falseStarts++;
      this.state = 'early';
      this.stateAt = now;
    } else if (this.state === 'go') {
      const ms = Math.round(now - this.goAt);
      this.trials.push(ms);
      this.lastMs = ms;
      this.state = 'show';
      this.stateAt = now;
    }
  }

  /** exposed for bots/tests */
  get isGo() {
    return this.state === 'go';
  }

  protected hud(): DrillHud {
    const m = median(this.trials);
    return { label: 'MEDIAN', value: m === null ? '--' : `${Math.round(m)} ms` };
  }

  view(now: number): DrillView {
    return { ...super.view(now), reflex: { state: this.state, lastMs: this.lastMs, trials: this.trials } };
  }

  finish(): DrillScore {
    const m = median(this.trials);
    const base = m === null ? 0 : ((REFLEX.worst - m) / (REFLEX.worst - REFLEX.best)) * 1000;
    const score = Math.round(clamp(base - this.falseStarts * REFLEX.falseStartPenalty, 0, 1000));
    return {
      id: this.id,
      score,
      headline: m === null ? 'no clicks' : `${Math.round(m)} ms`,
      raw: { medianMs: m ?? 0, trials: this.trials.length, falseStarts: this.falseStarts, lapses: this.lapses },
    };
  }
}

/* ------------------------------------------------------------------ */
/* 2. FLICK: one target at a time, click it fast                        */
/* ------------------------------------------------------------------ */

export const FLICK = { startR: 38, minR: 22, shrinkPerHit: 0.6, minGap: 260, pointsPerHit: 30, missPenalty: 15 };

export class FlickDrill extends BaseDrill {
  readonly id = 'flick' as const;
  hits = 0;
  misses = 0;
  private hitTimes: number[] = [];

  start(now: number) {
    this.spawn(now);
  }

  private spawn(now: number, prev?: Vec) {
    const r = Math.max(FLICK.minR, FLICK.startR - this.hits * FLICK.shrinkPerHit);
    const p = this.randomPoint(r + 10, prev, FLICK.minGap);
    this.targets = [{ id: this.nextId++, kind: 'flick', x: p.x, y: p.y, r, bornAt: now }];
  }

  pointerDown(p: Vec, now: number) {
    const t = this.targets[0];
    if (!t) return;
    if (dist(p.x, p.y, t.x, t.y) <= t.r) {
      this.hits++;
      this.hitTimes.push(now - t.bornAt);
      this.flashes.push({ x: t.x, y: t.y, at: now, kind: 'hit' });
      this.spawn(now, t);
    } else {
      this.misses++;
      this.flashes.push({ x: p.x, y: p.y, at: now, kind: 'miss' });
    }
  }

  protected hud(): DrillHud {
    return { label: 'HITS', value: String(this.hits) };
  }

  finish(): DrillScore {
    const shots = this.hits + this.misses;
    const acc = shots ? this.hits / shots : 0;
    const score = Math.round(clamp(this.hits * FLICK.pointsPerHit - this.misses * FLICK.missPenalty, 0, 1000));
    const avg = this.hitTimes.length ? this.hitTimes.reduce((a, b) => a + b, 0) / this.hitTimes.length : 0;
    return {
      id: this.id,
      score,
      headline: `${this.hits} hits · ${Math.round(acc * 100)}%`,
      raw: { hits: this.hits, misses: this.misses, accuracy: acc, avgTimeToHitMs: Math.round(avg) },
    };
  }
}

/* ------------------------------------------------------------------ */
/* 3. TRACK: keep the cursor on a moving target                         */
/* ------------------------------------------------------------------ */

export const TRACK = { r: 46, baseSpeed: 1, speedUp: 0.9 };

export class TrackDrill extends BaseDrill {
  readonly id = 'track' as const;
  onMs = 0;
  totalMs = 0;
  private t0 = 0;
  private phase: number[] = [];
  private duration: number;

  constructor(rng: Rng, durationMs: number) {
    super(rng);
    this.duration = durationMs;
    this.phase = [0, 0, 0, 0].map(() => range(rng, 0, Math.PI * 2));
  }

  start(now: number) {
    this.t0 = now;
    const p = this.positionAt(now);
    this.targets = [{ id: this.nextId++, kind: 'track', x: p.x, y: p.y, r: TRACK.r, bornAt: now, locked: false }];
  }

  /** Smooth, non-repeating path from two summed sine waves per axis. Gets faster over time. */
  positionAt(now: number): Vec {
    const el = (now - this.t0) / 1000;
    const k = TRACK.baseSpeed + (TRACK.speedUp * Math.min(el * 1000, this.duration)) / this.duration;
    const s = el * k;
    const cx = (ARENA.left + ARENA.right) / 2;
    const cy = (ARENA.top + ARENA.bottom) / 2;
    const ax = (ARENA.right - ARENA.left) / 2 - TRACK.r - 20;
    const ay = (ARENA.bottom - ARENA.top) / 2 - TRACK.r - 20;
    return {
      x: cx + ax * (0.62 * Math.sin(s * 1.1 + this.phase[0]) + 0.38 * Math.sin(s * 2.3 + this.phase[1])),
      y: cy + ay * (0.6 * Math.sin(s * 1.5 + this.phase[2]) + 0.4 * Math.sin(s * 2.9 + this.phase[3])),
    };
  }

  update(now: number, dt: number) {
    super.update(now, dt);
    const t = this.targets[0];
    if (!t) return;
    const p = this.positionAt(now);
    t.x = p.x;
    t.y = p.y;
    this.totalMs += dt;
    t.locked = !!this.pointer && dist(this.pointer.x, this.pointer.y, t.x, t.y) <= t.r;
    if (t.locked) this.onMs += dt;
  }

  get pct() {
    return this.totalMs ? this.onMs / this.totalMs : 0;
  }

  protected hud(): DrillHud {
    return { label: 'ON TARGET', value: `${Math.round(this.pct * 100)}%` };
  }

  finish(): DrillScore {
    const score = Math.round(clamp(this.pct * 1000, 0, 1000));
    return { id: this.id, score, headline: `${Math.round(this.pct * 100)}% on target`, raw: { onTargetPct: this.pct } };
  }
}

/* ------------------------------------------------------------------ */
/* 4. CALL: click blue circles, hold fire on red squares (go / no-go)   */
/* ------------------------------------------------------------------ */

export const CALL = {
  r: 40,
  goRatio: 0.7,
  startInterval: 900,
  endInterval: 560,
  startTtl: 1000,
  endTtl: 720,
  falseAlarmWeight: 1.5,
};

export class CallDrill extends BaseDrill {
  readonly id = 'call' as const;
  hits = 0;
  misses = 0;
  falseAlarms = 0;
  correctRejects = 0;
  spawnedGo = 0;
  spawnedHold = 0;
  private nextSpawn = 0;
  private t0 = 0;
  private rts: number[] = [];

  constructor(rng: Rng, private duration: number) {
    super(rng);
  }

  start(now: number) {
    this.t0 = now;
    this.nextSpawn = now + 350;
  }

  private progress(now: number) {
    return clamp((now - this.t0) / this.duration, 0, 1);
  }

  update(now: number, dt: number) {
    super.update(now, dt);
    // expire
    if (this.targets.length) {
      const keep: Target[] = [];
      for (const t of this.targets) {
        if (now - t.bornAt >= (t.ttl ?? 0)) {
          if (t.kind === 'go') this.misses++;
          else {
            this.correctRejects++;
            this.flashes.push({ x: t.x, y: t.y, at: now, kind: 'reject' });
          }
        } else keep.push(t);
      }
      this.targets = keep;
    }
    // spawn (never more than 2 on screen)
    if (now >= this.nextSpawn && this.targets.length < 2) {
      const pr = this.progress(now);
      const ttl = CALL.startTtl + (CALL.endTtl - CALL.startTtl) * pr;
      const kind = this.rng() < CALL.goRatio ? 'go' : 'hold';
      const p = this.randomPoint(CALL.r + 10, this.targets[0], CALL.r * 3);
      this.targets.push({ id: this.nextId++, kind, x: p.x, y: p.y, r: CALL.r, bornAt: now, ttl });
      if (kind === 'go') this.spawnedGo++;
      else this.spawnedHold++;
      this.nextSpawn = now + CALL.startInterval + (CALL.endInterval - CALL.startInterval) * pr;
    }
  }

  pointerDown(p: Vec, now: number) {
    // topmost (latest) target first
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (dist(p.x, p.y, t.x, t.y) <= t.r) {
        if (t.kind === 'go') {
          this.hits++;
          this.rts.push(now - t.bornAt);
          this.flashes.push({ x: t.x, y: t.y, at: now, kind: 'hit' });
        } else {
          this.falseAlarms++;
          this.flashes.push({ x: t.x, y: t.y, at: now, kind: 'false' });
        }
        this.targets.splice(i, 1);
        return;
      }
    }
  }

  protected hud(): DrillHud {
    return { label: 'CALLS', value: `${this.hits + this.correctRejects} / ${this.hits + this.correctRejects + this.misses + this.falseAlarms}` };
  }

  finish(): DrillScore {
    // targets still on screen at the buzzer are not counted
    const decided = this.hits + this.misses + this.falseAlarms + this.correctRejects;
    const good = this.hits + this.correctRejects - CALL.falseAlarmWeight * this.falseAlarms;
    // 50% right is what random clicking gets, so it maps to 0; 100% maps to 1000
    const acc = decided ? good / decided : 0;
    const score = Math.round(clamp(((acc - 0.5) / 0.5) * 1000, 0, 1000));
    const avgRt = this.rts.length ? this.rts.reduce((a, b) => a + b, 0) / this.rts.length : 0;
    return {
      id: this.id,
      score,
      headline: `${this.hits + this.correctRejects}/${decided} right calls`,
      raw: {
        hits: this.hits,
        misses: this.misses,
        falseAlarms: this.falseAlarms,
        correctRejects: this.correctRejects,
        avgRtMs: Math.round(avgRt),
      },
    };
  }
}

export function createDrill(id: DrillId, rng: Rng, durationMs: number): Drill {
  switch (id) {
    case 'reflex':
      return new ReflexDrill(rng);
    case 'flick':
      return new FlickDrill(rng);
    case 'track':
      return new TrackDrill(rng, durationMs);
    case 'call':
      return new CallDrill(rng, durationMs);
  }
}

