import { describe, expect, it } from 'vitest';
import { chaseLine, drillGrade, isStreakMilestone, nextTier, reflexGrade, streakSemitones, tierIndex } from './feel';
import { Fx, FX_LIMITS, type FxSoundKind } from './fx';
import type { DrillScore, Flash, SessionView } from './engine/types';

/** a 2D context that accepts every call and property and does nothing */
function nullCtx(): CanvasRenderingContext2D {
  const store: Record<string, unknown> = {};
  return new Proxy(store, {
    get: (t, k: string) => (k in t ? t[k] : () => undefined),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
}

function view(over: Partial<SessionView> & { flashes?: Flash[]; streak?: number; drillId?: SessionView['drillId'] } = {}): SessionView {
  const { flashes = [], streak = 0, ...rest } = over;
  return {
    phase: 'drill',
    drillIndex: 1,
    drillId: 'flick',
    phaseLeftMs: 10000,
    phaseTotalMs: 18000,
    banked: 0,
    live: 0,
    lastScore: null,
    drill: { id: rest.drillId ?? 'flick', targets: [], flashes, hud: { label: '', value: '' }, streak, bestStreak: streak, live: 0 },
    ...rest,
  };
}

const flash = (seq: number, kind: Flash['kind'], streak: number, at = seq * 100): Flash => ({ x: 400, y: 400, at, kind, seq, streak });

function recorder() {
  const heard: [FxSoundKind, number][] = [];
  return { heard, fx: new Fx((k, n) => heard.push([k, n])) };
}

describe('feel helpers', () => {
  it('grades reaction times and drill scores', () => {
    expect(reflexGrade(185).word).toBe('LIGHTNING');
    expect(reflexGrade(230).word).toBe('SHARP');
    expect(reflexGrade(400).word).toBe('SLOW');
    expect(drillGrade(950).word).toBe('ELITE');
    expect(drillGrade(100).word).toBe('WARMING UP');
  });
  it('streak pitch rises one semitone per hit and caps at an octave', () => {
    expect(streakSemitones(1)).toBe(0);
    expect(streakSemitones(4)).toBe(3);
    expect(streakSemitones(40)).toBe(12);
    expect([4, 5, 9, 10].map(isStreakMilestone)).toEqual([false, true, false, true]);
  });
  it('names the next tier and the points to #1', () => {
    expect(nextTier(2050)).toEqual({ name: 'Starter', need: 150 });
    expect(nextTier(3200)).toBeNull();
    expect(tierIndex(0)).toBe(0);
    expect(tierIndex(3000)).toBe(3);
    expect(chaseLine(2000, 3, 5, 2400)).toBe('401 points to take #1 today.');
    expect(chaseLine(2399, 2, 5, 2400)).toBe('2 points to take #1 today.');
    expect(chaseLine(2600, 1, 5, 2400)).toContain("You're #1 today");
    expect(chaseLine(2600, 1, 1, null)).toBeNull();
  });
});

describe('effects layer', () => {
  it('turns each new flash into exactly one sound, with the streak, and shouts every 5 in a row', () => {
    const { fx, heard } = recorder();
    const flashes: Flash[] = [];
    for (let i = 1; i <= 5; i++) {
      flashes.push(flash(i, 'hit', i));
      fx.update(view({ flashes: [...flashes], streak: i }), i * 100);
      fx.update(view({ flashes: [...flashes], streak: i }), i * 100 + 16); // same flash seen again
    }
    expect(heard.filter(([k]) => k === 'hit').map(([, n]) => n)).toEqual([1, 2, 3, 4, 5]);
    expect(heard).toContainEqual(['streak', 5]);
    flashes.push(flash(6, 'miss', 0));
    fx.update(view({ flashes, streak: 0 }), 700);
    expect(heard[heard.length - 1]).toEqual(['miss', 0]);
  });

  it('starts counting flashes again in a new drill', () => {
    const { fx, heard } = recorder();
    fx.update(view({ flashes: [flash(1, 'hit', 1)], drillIndex: 1 }), 100);
    fx.update(view({ phase: 'intro', drill: null, drillIndex: 2 }), 200);
    fx.update(view({ flashes: [flash(1, 'false', 0)], drillIndex: 3, drillId: 'call' }), 300);
    expect(heard.map(([k]) => k)).toEqual(['hit', 'wrong']);
  });

  it('plays the drill-result jingle once when a drill hands over to the next intro', () => {
    const { fx, heard } = recorder();
    const last: DrillScore = { id: 'flick', score: 780, headline: '26 hits', raw: {} };
    fx.update(view(), 0);
    fx.update(view({ phase: 'intro', drill: null, drillIndex: 2, lastScore: last }), 16);
    fx.update(view({ phase: 'intro', drill: null, drillIndex: 2, lastScore: last }), 32);
    expect(heard).toEqual([['grade', 780]]);
    expect(() => fx.drawBanner(nullCtx(), view({ phase: 'intro', drill: null, drillIndex: 2, lastScore: last }), 400, 'sans-serif')).not.toThrow();
  });

  it('never holds more than its fixed pools, and everything expires', () => {
    const fx = new Fx();
    const flashes: Flash[] = [];
    for (let i = 1; i <= 300; i++) {
      flashes.push(flash(i, i % 3 ? 'hit' : 'false', i % 3 ? i : 0, i));
      fx.update(view({ flashes: flashes.slice(-5), streak: i }), i);
    }
    expect(fx.activeParticles).toBeLessThanOrEqual(FX_LIMITS.particles);
    expect(fx.activePopups).toBeLessThanOrEqual(FX_LIMITS.popups);
    fx.draw(nullCtx(), 5000, 'sans-serif');
    expect(fx.activeParticles).toBe(0);
    expect(fx.activePopups).toBe(0);
  });

  it('with reduced motion: no particles and no shake, but the text feedback stays', () => {
    const fx = new Fx();
    fx.reducedMotion = true;
    fx.update(view({ flashes: [flash(1, 'false', 0, 100)] }), 100);
    expect(fx.activeParticles).toBe(0);
    expect(fx.activePopups).toBe(1);
    expect(fx.shake(150)).toEqual({ x: 0, y: 0 });
  });

  it('shakes briefly on a wrong call, then settles', () => {
    const fx = new Fx();
    fx.update(view({ flashes: [flash(1, 'false', 0, 100)] }), 100);
    const s = fx.shake(130);
    expect(Math.abs(s.x) + Math.abs(s.y)).toBeGreaterThan(0);
    expect(fx.shake(400)).toEqual({ x: 0, y: 0 });
  });

  it('eases the HUD score up without overshooting and drops at once', () => {
    const fx = new Fx();
    fx.update(view({ live: 0 }), 0);
    let prev = 0;
    for (let t = 16; t < 1000; t += 16) {
      fx.update(view({ live: 300 }), t);
      expect(fx.shown).toBeGreaterThanOrEqual(prev);
      expect(fx.shown).toBeLessThanOrEqual(300);
      prev = fx.shown;
    }
    expect(fx.shown).toBe(300);
    fx.update(view({ live: 250 }), 1100);
    expect(fx.shown).toBe(250);
    fx.reset();
    expect(fx.shown).toBe(0);
    expect(fx.activeParticles).toBe(0);
  });
});
