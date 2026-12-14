import { ARENA } from './engine/drills';
import { VW, type Flash, type SessionView } from './engine/types';
import { drillGrade, isStreakMilestone, reflexGrade, type GradeColor } from './feel';
import { C } from './palette';

/**
 * Game-feel layer on top of the canvas: particle bursts, floating text, screen shake,
 * a smoothed HUD score and the drill-result banner between drills.
 *
 * It only reads SessionView (the engine never knows it exists) and never touches the DOM;
 * it draws into the 2D context it is given. All objects are allocated once, in fixed-size
 * pools, so a booth day of runs does not grow memory. Particles are stateless after spawn
 * (position is a function of age), so there is no per-particle update step.
 */

export type FxSoundKind =
  | 'hit' // n = streak
  | 'miss'
  | 'wrong'
  | 'hold' // n = streak
  | 'expired'
  | 'react' // n = reaction ms
  | 'early'
  | 'slow'
  | 'streak' // n = streak
  | 'lock'
  | 'lockTick' // n = whole seconds locked
  | 'grade'; // n = drill score

export const FX_LIMITS = { particles: 160, popups: 14 };

const GRADE_COLOR: Record<GradeColor, string> = { amber: C.amber, green: C.green, sky: C.sky, white: C.white, dim: C.dim };

interface Particle {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  color: string;
}

interface Popup {
  on: boolean;
  x: number;
  y: number;
  text: string;
  sub: string;
  color: string;
  born: number;
  life: number;
  size: number;
}

const DRAG_MS = 180; // particle velocity decay time constant

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Fx {
  reducedMotion = false;
  /** HUD score, eased toward SessionView.live */
  shown = 0;
  /** last time the HUD score went up (for a small pop) */
  bumpAt = -1e9;
  streakBumpAt = -1e9;
  bannerAt = -1e9;

  private readonly ps: Particle[] = [];
  private readonly pops: Popup[] = [];
  private pi = 0;
  private popi = 0;
  private lastNow = 0;
  private lastTarget = 0;
  private drillIndex = -1;
  private phase = '';
  private lastSeq = 0;
  private prevReflex = '';
  private prevLocked = false;
  private lockSecs = 0;
  private lastLockSound = -1e9;
  private lastTrail = -1e9;
  private lastStreak = 0;
  private shakeAt = -1e9;
  private shakeAmp = 0;
  private readonly offset = { x: 0, y: 0 };

  constructor(private readonly onSound?: (kind: FxSoundKind, n: number) => void) {
    for (let i = 0; i < FX_LIMITS.particles; i++) this.ps.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, born: 0, life: 0, size: 0, color: C.white });
    for (let i = 0; i < FX_LIMITS.popups; i++) this.pops.push({ on: false, x: 0, y: 0, text: '', sub: '', color: C.white, born: 0, life: 0, size: 0 });
  }

  /** Back to a clean state for the next player (pools are reused, not re-created). */
  reset() {
    for (const p of this.ps) p.on = false;
    for (const p of this.pops) p.on = false;
    this.shown = 0;
    this.lastTarget = 0;
    this.bumpAt = this.streakBumpAt = this.bannerAt = this.shakeAt = -1e9;
    this.drillIndex = -1;
    this.phase = '';
    this.lastSeq = 0;
    this.prevReflex = '';
    this.prevLocked = false;
    this.lockSecs = 0;
    this.lastStreak = 0;
    this.lastNow = 0;
  }

  /** counts for tests and the soak report */
  get activeParticles() {
    return this.ps.reduce((n, p) => n + (p.on ? 1 : 0), 0);
  }
  get activePopups() {
    return this.pops.reduce((n, p) => n + (p.on ? 1 : 0), 0);
  }

  update(v: SessionView, now: number) {
    const dt = Math.max(0, Math.min(now - this.lastNow, 100));
    this.lastNow = now;

    // HUD score
    if (v.live > this.lastTarget) this.bumpAt = now;
    this.lastTarget = v.live;
    if (this.reducedMotion || v.live < this.shown) this.shown = v.live;
    else {
      this.shown += (v.live - this.shown) * (1 - Math.exp(-dt / 90));
      if (v.live - this.shown < 0.5) this.shown = v.live;
    }

    // phase / drill changes
    if (v.drillIndex !== this.drillIndex || v.phase !== this.phase) {
      if (v.phase === 'intro' && v.lastScore && this.phase === 'drill') {
        this.bannerAt = now;
        this.onSound?.('grade', v.lastScore.score);
      }
      if (v.drillIndex !== this.drillIndex || v.phase !== 'drill') {
        this.lastSeq = 0;
        this.prevReflex = '';
        this.prevLocked = false;
        this.lockSecs = 0;
        this.lastStreak = 0;
      }
      this.drillIndex = v.drillIndex;
      this.phase = v.phase;
    }
    const d = v.drill;
    if (v.phase !== 'drill' || !d) return;

    if (d.streak > this.lastStreak) this.streakBumpAt = now;
    this.lastStreak = d.streak;

    for (const f of d.flashes) {
      if (f.seq <= this.lastSeq) continue;
      this.lastSeq = f.seq;
      this.onFlash(v, f, now);
    }

    if (d.reflex) {
      const st = d.reflex.state;
      if (st !== this.prevReflex) {
        if (this.prevReflex === 'go' && st === 'show' && d.reflex.lastMs !== null) {
          const g = reflexGrade(d.reflex.lastMs);
          // either side of the big "### ms" text, so the number stays readable
          const cy = (ARENA.top + ARENA.bottom) / 2 - 80;
          for (const x of [VW / 2 - 360, VW / 2 + 360]) {
            this.burst(x, cy, 14, GRADE_COLOR[g.color], 0.9, now);
            this.ring(x, cy, GRADE_COLOR[g.color], now);
          }
          this.onSound?.('react', d.reflex.lastMs);
        } else if (this.prevReflex === 'wait' && st === 'early') {
          this.kick(10, now);
          this.onSound?.('early', 0);
        } else if (this.prevReflex === 'go' && st === 'lapse') {
          this.onSound?.('slow', 0);
        }
        this.prevReflex = st;
      }
    }

    if (v.drillId === 'track') {
      const t = d.targets[0];
      const locked = !!t?.locked;
      if (t && locked && !this.prevLocked && now - this.lastLockSound > 220) {
        this.lastLockSound = now;
        this.onSound?.('lock', 0);
      }
      if (t && locked) {
        const secs = Math.floor((d.lockMs ?? 0) / 1000);
        if (secs > this.lockSecs) {
          this.lockSecs = secs;
          this.ring(t.x, t.y, C.green, now);
          this.burst(t.x, t.y, 10, C.green, 0.5, now);
          this.onSound?.('lockTick', secs);
          if (secs % 3 === 0) this.popup(t.x, t.y - t.r - 40, `${secs}s LOCKED`, '', C.green, 30, 700, now);
        }
        if (now - this.lastTrail > 70) {
          this.lastTrail = now;
          const a = (now / 160) % (Math.PI * 2);
          this.spark(t.x + Math.cos(a) * t.r, t.y + Math.sin(a) * t.r, Math.cos(a) * 0.08, Math.sin(a) * 0.08, C.green, 420, 5, now);
        }
      } else this.lockSecs = 0;
      this.prevLocked = locked;
    }
  }

  private onFlash(v: SessionView, f: Flash, now: number) {
    const flick = v.drillId === 'flick';
    if (f.kind === 'hit') {
      const big = f.streak >= 10;
      this.burst(f.x, f.y, big ? 22 : 14, big ? C.amber : C.green, big ? 1.1 : 0.8, now);
      this.ring(f.x, f.y, C.green, now);
      const ms = f.ms !== undefined ? `${f.ms} ms` : '';
      const maxed = flick && (v.drill?.live ?? 0) >= 1000;
      this.popup(f.x, f.y - 46, flick ? (maxed ? 'MAX' : '+30') : 'RIGHT', ms, C.green, 34, 650, now);
      this.onSound?.('hit', f.streak);
      if (isStreakMilestone(f.streak)) this.milestone(f.streak, now);
    } else if (f.kind === 'reject') {
      this.popup(f.x, f.y - 40, 'GOOD HOLD', '', C.green, 24, 600, now);
      this.burst(f.x, f.y, 6, C.dim, 0.4, now);
      this.onSound?.('hold', f.streak);
      if (isStreakMilestone(f.streak)) this.milestone(f.streak, now);
    } else if (f.kind === 'miss') {
      this.popup(f.x, f.y - 40, '-15', 'MISS', C.red, 30, 600, now);
      this.burst(f.x, f.y, 6, C.red, 0.4, now);
      this.kick(5, now);
      this.onSound?.('miss', 0);
    } else if (f.kind === 'false') {
      this.popup(f.x, f.y - 46, 'WRONG CALL', 'leave red alone', C.red, 32, 750, now);
      this.burst(f.x, f.y, 10, C.red, 0.6, now);
      this.kick(9, now);
      this.onSound?.('wrong', 0);
    } else if (f.kind === 'expired') {
      this.popup(f.x, f.y - 40, 'TOO LATE', '', C.amber, 26, 600, now);
      this.onSound?.('expired', 0);
    }
  }

  private milestone(streak: number, now: number) {
    this.popup(VW / 2, ARENA.top + 30, `${streak} IN A ROW`, streak >= 15 ? 'UNSTOPPABLE' : streak >= 10 ? 'ON FIRE' : 'NICE', C.amber, 46, 900, now);
    this.kick(3, now);
    this.onSound?.('streak', streak);
  }

  /** small screen shake; nothing with reduced motion */
  private kick(amp: number, now: number) {
    if (this.reducedMotion) return;
    this.shakeAt = now;
    this.shakeAmp = amp;
  }

  shake(now: number): { x: number; y: number } {
    const age = now - this.shakeAt;
    if (this.reducedMotion || age > 220 || age < 0) {
      this.offset.x = this.offset.y = 0;
    } else {
      const k = this.shakeAmp * (1 - age / 220);
      this.offset.x = k * Math.sin(age * 0.11);
      this.offset.y = k * Math.cos(age * 0.137);
    }
    return this.offset;
  }

  private spark(x: number, y: number, vx: number, vy: number, color: string, life: number, size: number, now: number) {
    if (this.reducedMotion) return;
    const p = this.ps[this.pi];
    this.pi = (this.pi + 1) % this.ps.length;
    p.on = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.born = now;
    p.life = life;
    p.size = size;
    p.color = color;
  }

  private burst(x: number, y: number, n: number, color: string, speed: number, now: number) {
    if (this.reducedMotion) return;
    for (let i = 0; i < n; i++) {
      // even spread with a little jitter from a cheap hash, so it is repeatable
      const a = (i / n) * Math.PI * 2 + ((i * 7919) % 13) * 0.04;
      const s = speed * (0.55 + ((i * 104729) % 17) / 34);
      this.spark(x, y, Math.cos(a) * s, Math.sin(a) * s, i % 3 === 0 ? C.white : color, 420 + (i % 4) * 60, 4 + (i % 3) * 2, now);
    }
  }

  /** an expanding ring is a particle with size < 0 (drawn as a stroke) */
  private ring(x: number, y: number, color: string, now: number) {
    if (this.reducedMotion) return;
    this.spark(x, y, 0, 0, color, 380, -1, now);
  }

  private popup(x: number, y: number, text: string, sub: string, color: string, size: number, life: number, now: number) {
    const p = this.pops[this.popi];
    this.popi = (this.popi + 1) % this.pops.length;
    p.on = true;
    p.x = x;
    p.y = y;
    p.text = text;
    p.sub = sub;
    p.color = color;
    p.size = size;
    p.born = now;
    p.life = life;
  }

  /** particles and floating text, in virtual coordinates */
  draw(ctx: CanvasRenderingContext2D, now: number, fam: string) {
    for (const p of this.ps) {
      if (!p.on) continue;
      const age = now - p.born;
      if (age < 0 || age > p.life) {
        p.on = false;
        continue;
      }
      const k = age / p.life;
      ctx.globalAlpha = 1 - k;
      if (p.size < 0) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * (1 - k) + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 24 + k * 70, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const travel = DRAG_MS * (1 - Math.exp(-age / DRAG_MS));
        const s = p.size * (1 - k * 0.6);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x + p.vx * travel - s / 2, p.y + p.vy * travel - s / 2, s, s);
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.pops) {
      if (!p.on) continue;
      const age = now - p.born;
      if (age < 0 || age > p.life) {
        p.on = false;
        continue;
      }
      const k = age / p.life;
      const rise = this.reducedMotion ? 0 : 36 * (1 - (1 - k) * (1 - k));
      const pop = this.reducedMotion ? 1 : age < 120 ? 1.35 - 0.35 * (age / 120) : 1;
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      ctx.save();
      ctx.translate(p.x, p.y - rise);
      ctx.scale(pop, pop);
      ctx.font = `700 ${p.size}px ${fam}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(3,6,13,0.85)';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      if (p.sub) {
        ctx.font = `600 ${Math.round(p.size * 0.55)}px ${fam}`;
        ctx.strokeText(p.sub, 0, p.size * 0.85);
        ctx.fillStyle = C.white;
        ctx.fillText(p.sub, 0, p.size * 0.85);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** drill result line shown during the next drill's intro (inside the existing 2.2 s) */
  drawBanner(ctx: CanvasRenderingContext2D, v: SessionView, now: number, fam: string) {
    const last = v.lastScore;
    if (v.phase !== 'intro' || !last) return;
    const age = Math.max(0, now - this.bannerAt);
    const g = drillGrade(last.score);
    const k = this.reducedMotion ? 1 : Math.min(1, age / 700);
    const shownScore = Math.round(last.score * (1 - Math.pow(1 - k, 3)));
    const y = 190;
    const w = 760;
    const x = VW / 2 - w / 2;
    ctx.globalAlpha = this.reducedMotion ? 1 : Math.min(1, age / 150);
    pill(ctx, x, y - 52, w, 104, 22);
    ctx.fillStyle = 'rgba(13,24,48,0.92)';
    ctx.fill();
    ctx.strokeStyle = GRADE_COLOR[g.color];
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.dim;
    ctx.font = `600 22px ${fam}`;
    ctx.fillText(`${last.id.toUpperCase()} DONE`, x + 32, y - 16);
    ctx.fillStyle = C.white;
    ctx.font = `500 22px ${fam}`;
    ctx.fillText(last.headline, x + 32, y + 18);
    ctx.textAlign = 'center';
    ctx.fillStyle = C.white;
    ctx.font = `700 54px ${fam}`;
    ctx.fillText(String(shownScore), VW / 2 + 40, y);
    const stamp = this.reducedMotion ? 1 : age < 480 ? 0 : Math.min(1, (age - 480) / 160);
    if (stamp > 0) {
      ctx.save();
      ctx.translate(x + w - 130, y);
      const sc = 1.6 - 0.6 * stamp;
      ctx.scale(sc, sc);
      ctx.globalAlpha = stamp;
      ctx.fillStyle = GRADE_COLOR[g.color];
      ctx.font = `700 ${g.word.length > 6 ? 24 : 34}px ${fam}`;
      ctx.fillText(g.word, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
