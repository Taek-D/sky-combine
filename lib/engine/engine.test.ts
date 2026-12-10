import { describe, expect, it } from 'vitest';
import { CallDrill, FlickDrill, ReflexDrill, TrackDrill, REFLEX } from './drills';
import { createRng, median } from './rng';
import { percentile, pickStyle, tierFor } from './scoring';
import { RUN_LENGTH_MS, Session } from './session';
import type { DrillId, DrillScore } from './types';
import { cleanTag } from '../tag';

const rng = () => createRng(42);

describe('rng helpers', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(1);
    const b = createRng(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('median works for odd, even and empty', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('Reflex drill', () => {
  it('records reaction time from the go signal', () => {
    const d = new ReflexDrill(rng());
    d.start(0);
    let t = 0;
    while (!d.isGo) d.update((t += 16), 16);
    const goAt = t;
    d.update(goAt + 200, 200);
    d.pointerDown({ x: 0, y: 0 }, goAt + 200);
    expect(d.trials).toHaveLength(1);
    expect(d.trials[0]).toBeGreaterThanOrEqual(200);
    expect(d.trials[0]).toBeLessThan(216);
  });
  it('punishes clicks before the signal', () => {
    const d = new ReflexDrill(rng());
    d.start(0);
    d.pointerDown({ x: 0, y: 0 }, 10);
    expect(d.falseStarts).toBe(1);
    expect(d.state).toBe('early');
    expect(d.finish().score).toBe(0);
  });
  it('maps best and worst reaction times to 1000 and 0', () => {
    const d = new ReflexDrill(rng());
    d.trials = [REFLEX.best];
    expect(d.finish().score).toBe(1000);
    d.trials = [REFLEX.worst];
    expect(d.finish().score).toBe(0);
  });
});

describe('Flick drill', () => {
  it('counts hits and misses and spawns a new target after a hit', () => {
    const d = new FlickDrill(rng());
    d.start(0);
    const first = d.view(0).targets[0];
    d.pointerDown({ x: first.x, y: first.y }, 300);
    const second = d.view(300).targets[0];
    expect(d.hits).toBe(1);
    expect(second.id).not.toBe(first.id);
    d.pointerDown({ x: second.x + second.r + 50, y: second.y }, 400);
    expect(d.misses).toBe(1);
    expect(d.finish().score).toBe(30 - 15);
  });
  it('shrinks targets as the player hits more', () => {
    const d = new FlickDrill(rng());
    d.start(0);
    const r0 = d.view(0).targets[0].r;
    for (let i = 0; i < 10; i++) {
      const t = d.view(0).targets[0];
      d.pointerDown({ x: t.x, y: t.y }, i * 100);
    }
    expect(d.view(0).targets[0].r).toBeLessThan(r0);
  });
});

describe('Track drill', () => {
  it('scores the share of time the cursor stays on target', () => {
    const d = new TrackDrill(rng(), 18000);
    d.start(0);
    let t = 0;
    for (let i = 0; i < 100; i++) {
      t += 16;
      const p = d.positionAt(t);
      // on target for the first half only
      d.pointerMove(i < 50 ? p : { x: -500, y: -500 }, t);
      d.update(t, 16);
    }
    expect(d.pct).toBeGreaterThan(0.45);
    expect(d.pct).toBeLessThan(0.55);
  });
  it('keeps the target inside the arena for the whole drill', () => {
    const d = new TrackDrill(rng(), 18000);
    d.start(0);
    for (let t = 0; t <= 18000; t += 50) {
      const p = d.positionAt(t);
      expect(p.x).toBeGreaterThan(120);
      expect(p.x).toBeLessThan(1480);
      expect(p.y).toBeGreaterThan(150);
      expect(p.y).toBeLessThan(830);
    }
  });
});

describe('Call drill', () => {
  it('rewards clicking go targets and holding on red ones', () => {
    const d = new CallDrill(rng(), 18000);
    d.start(0);
    for (let t = 0; t < 18000; t += 16) {
      d.update(t, 16);
      for (const target of [...d.view(t).targets]) {
        if (target.kind === 'go' && t - target.bornAt > 250) d.pointerDown({ x: target.x, y: target.y }, t);
      }
    }
    expect(d.hits).toBeGreaterThan(10);
    expect(d.falseAlarms).toBe(0);
    expect(d.misses).toBe(0);
    expect(d.finish().score).toBe(1000);
  });
  it('penalises clicking red targets', () => {
    const d = new CallDrill(rng(), 18000);
    d.start(0);
    for (let t = 0; t < 18000; t += 16) {
      d.update(t, 16);
      for (const target of [...d.view(t).targets]) d.pointerDown({ x: target.x, y: target.y }, t);
    }
    expect(d.falseAlarms).toBeGreaterThan(0);
    expect(d.finish().score).toBeLessThan(1000);
  });
  it('never shows more than two targets at once', () => {
    const d = new CallDrill(rng(), 18000);
    d.start(0);
    for (let t = 0; t < 18000; t += 16) {
      d.update(t, 16);
      expect(d.view(t).targets.length).toBeLessThanOrEqual(2);
    }
  });
});

describe('scoring', () => {
  const mk = (r: number, f: number, t: number, c: number) =>
    ({
      reflex: { id: 'reflex', score: r, headline: '', raw: {} },
      flick: { id: 'flick', score: f, headline: '', raw: {} },
      track: { id: 'track', score: t, headline: '', raw: {} },
      call: { id: 'call', score: c, headline: '', raw: {} },
    }) as Record<DrillId, DrillScore>;
  it('picks the style of the strongest drill', () => {
    expect(pickStyle(mk(900, 300, 300, 300))).toBe('entry');
    expect(pickStyle(mk(300, 900, 300, 300))).toBe('marksman');
    expect(pickStyle(mk(300, 300, 900, 300))).toBe('anchor');
    expect(pickStyle(mk(300, 300, 300, 900))).toBe('shotcaller');
  });
  it('calls a high, even profile Flex', () => {
    expect(pickStyle(mk(600, 650, 620, 700))).toBe('flex');
    expect(pickStyle(mk(200, 250, 220, 240))).not.toBe('flex');
  });
  it('maps totals to tiers', () => {
    expect(tierFor(0)).toBe('Rookie');
    expect(tierFor(1400)).toBe('Prospect');
    expect(tierFor(2200)).toBe('Starter');
    expect(tierFor(3999)).toBe('Franchise');
  });
  it('computes percentile against other runs', () => {
    expect(percentile(500, [])).toBe(100);
    expect(percentile(500, [100, 200, 600, 700])).toBe(50);
  });
});

describe('Session', () => {
  it('runs countdown, four intros and four drills, then produces a result', () => {
    const s = new Session({ seed: 3 });
    s.start(0);
    const phases = new Set<string>();
    for (let t = 0; t <= RUN_LENGTH_MS + 100; t += 16) {
      s.update(t);
      const v = s.view(t);
      phases.add(`${v.phase}:${v.drillId}`);
    }
    expect(s.phase).toBe('done');
    expect(s.result).not.toBeNull();
    expect(Object.keys(s.result!.drills)).toEqual(['reflex', 'flick', 'track', 'call']);
    expect(s.result!.durationMs).toBe(RUN_LENGTH_MS);
    expect(phases.has('drill:call')).toBe(true);
  });
  it('is under 90 seconds long', () => {
    expect(RUN_LENGTH_MS).toBeLessThan(90000);
  });
  it('survives a huge time jump (tab in background) without getting stuck', () => {
    const s = new Session({ seed: 3 });
    s.start(0);
    s.update(RUN_LENGTH_MS * 2);
    expect(s.phase).toBe('done');
  });
  it('ignores input outside drills', () => {
    const s = new Session({ seed: 3 });
    s.start(0);
    s.pointerDown({ x: 800, y: 450 }, 10);
    expect(s.currentDrill).toBeNull();
  });
});

describe('tags', () => {
  it('cleans and blocks tags', () => {
    expect(cleanTag('ab')).toBe('AB');
    expect(cleanTag('a-b-c-d')).toBe('ABC');
    expect(cleanTag('')).toBe('???');
    expect(cleanTag('kkk')).toBe('***');
  });
});
