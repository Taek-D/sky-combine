import { describe, expect, it } from 'vitest';
import { CallDrill, FlickDrill, LIVE_SETTLE, ReflexDrill, TrackDrill } from './drills';
import { createRng } from './rng';
import { RUN_LENGTH_MS, Session } from './session';

/**
 * Game-feel additions to the engine (streaks, live HUD points, flash sequence numbers,
 * drill result during the next intro). None of them may change a saved score.
 */

/** A deterministic, imperfect scripted player (misses, jump starts, wrong calls). */
function scripted(seed: number, playerSeed: number) {
  const s = new Session({ seed });
  const r = createRng(playerSeed);
  s.start(0);
  let goSince = -1;
  let nextClick = 0;
  const seen = new Set<number>();
  const lives: number[] = [];
  for (let t = 0; t < 90000 && !s.isDone(); t += 16) {
    s.update(t);
    if (s.isDone()) break;
    const v = s.view(t);
    lives.push(v.live);
    const d = v.drill;
    if (v.phase !== 'drill' || !d) continue;
    if (v.drillId === 'reflex') {
      if (d.reflex!.state === 'go') {
        if (goSince < 0) goSince = t;
        if (t - goSince >= 190 + r() * 120) {
          s.pointerDown({ x: 800, y: 450 }, t);
          goSince = -1;
        }
      } else {
        goSince = -1;
        if (d.reflex!.state === 'wait' && r() < 0.002) s.pointerDown({ x: 800, y: 450 }, t);
      }
    } else if (v.drillId === 'flick') {
      const tg = d.targets[0];
      if (tg && t >= nextClick) {
        const off = r() < 0.2 ? tg.r * 1.5 : tg.r * 0.4 * r();
        s.pointerDown({ x: tg.x + off, y: tg.y }, t);
        nextClick = t + 380 + r() * 200;
      }
    } else if (v.drillId === 'track') {
      const tg = d.targets[0];
      if (tg) s.pointerMove({ x: tg.x + (r() < 0.3 ? tg.r * 1.4 : tg.r * 0.5 * r()), y: tg.y }, t);
    } else {
      for (const tg of d.targets) {
        if (seen.has(tg.id) || t - tg.bornAt < 320) continue;
        seen.add(tg.id);
        const click = tg.kind === 'go' ? r() < 0.9 : r() < 0.2;
        if (click) s.pointerDown({ x: tg.x, y: tg.y }, t);
      }
    }
  }
  const res = s.result!;
  return {
    scores: { total: res.total, reflex: res.drills.reflex.score, flick: res.drills.flick.score, track: res.drills.track.score, call: res.drills.call.score },
    lives,
  };
}

describe('game-feel additions leave scoring alone', () => {
  it('gives the same scores as the engine before the change (commit f2a4e2a)', () => {
    // reference numbers produced by running this exact script against the f2a4e2a engine
    const before = [
      { total: 2674, reflex: 432, flick: 615, track: 714, call: 913 },
      { total: 3087, reflex: 741, flick: 885, track: 669, call: 792 },
      { total: 2701, reflex: 551, flick: 720, track: 722, call: 708 },
    ];
    expect([1, 2, 3].map((k) => scripted(100 + k, 200 + k).scores)).toEqual(before);
  });

  it('keeps the run length at 84 s (83.8 s)', () => {
    expect(RUN_LENGTH_MS).toBe(83800);
  });
});

describe('live HUD points', () => {
  it('Flick live points equal the score formula at every step', () => {
    const d = new FlickDrill(createRng(1));
    d.start(0);
    for (let i = 0; i < 40; i++) {
      const t = d.view(0).targets[0];
      const miss = i % 4 === 3;
      d.pointerDown({ x: t.x + (miss ? t.r * 3 : 0), y: t.y }, i * 100);
      expect(d.view(i * 100).live).toBe(d.finish().score);
    }
  });

  it('Track live points climb from 0 and end at the drill score', () => {
    const d = new TrackDrill(createRng(2), 18000);
    d.start(0);
    let prev = 0;
    for (let t = 16; t <= 18000; t += 16) {
      const p = d.positionAt(t);
      d.pointerMove(t % 3000 < 2000 ? p : { x: -500, y: -500 }, t);
      d.update(t, 16);
      const live = d.view(t).live;
      expect(live).toBeGreaterThanOrEqual(prev);
      prev = live;
    }
    expect(Math.abs(d.view(18000).live - d.finish().score)).toBeLessThanOrEqual(1);
  });

  it('Reflex and Call live points ease in, then match the score', () => {
    const r = new ReflexDrill(createRng(3));
    r.trials = [200];
    expect(r.view(0).live).toBe(Math.round(r.finish().score / LIVE_SETTLE.reflexTrials));
    r.trials = [200, 210, 220];
    expect(r.view(0).live).toBe(r.finish().score);

    const c = new CallDrill(createRng(4), 18000);
    c.start(0);
    for (let t = 0; t < 18000; t += 16) {
      c.update(t, 16);
      for (const tg of [...c.view(t).targets]) if (tg.kind === 'go' && t - tg.bornAt > 250) c.pointerDown({ x: tg.x, y: tg.y }, t);
    }
    expect(c.view(18000).live).toBe(c.finish().score);
  });

  it('session live = finished drills + current drill, and the last drill result is shown in the next intro', () => {
    const s = new Session({ seed: 7 });
    s.start(0);
    let sawIntroWithResult = false;
    for (let t = 0; t <= RUN_LENGTH_MS; t += 16) {
      s.update(t);
      if (s.isDone()) break;
      const v = s.view(t);
      if (v.phase === 'drill' && v.drill) {
        expect(v.live).toBe(v.banked + v.drill.live);
        expect(v.lastScore).toBeNull();
      }
      if (v.phase === 'intro' && v.drillIndex > 0) {
        expect(v.lastScore?.id).toBe(['reflex', 'flick', 'track', 'call'][v.drillIndex - 1]);
        expect(v.live).toBe(v.banked);
        sawIntroWithResult = true;
      }
    }
    expect(sawIntroWithResult).toBe(true);
    s.update(RUN_LENGTH_MS);
    expect(s.result!.total).toBe(s.view(RUN_LENGTH_MS).banked);
  });
});

describe('streaks and flash sequence', () => {
  it('Flick streak counts hits in a row and a miss resets it', () => {
    const d = new FlickDrill(createRng(5));
    d.start(0);
    const hit = (t: number) => {
      const tg = d.view(t).targets[0];
      d.pointerDown({ x: tg.x, y: tg.y }, t);
    };
    for (let i = 0; i < 6; i++) hit(i * 100);
    expect(d.view(600).streak).toBe(6);
    const tg = d.view(600).targets[0];
    d.pointerDown({ x: tg.x + tg.r * 3, y: tg.y }, 650);
    const v = d.view(650);
    expect(v.streak).toBe(0);
    expect(v.bestStreak).toBe(6);
    const seqs = v.flashes.map((f) => f.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(v.flashes[v.flashes.length - 1]).toMatchObject({ kind: 'miss', streak: 0 });
  });

  it('Call streak counts right clicks and good holds; a timed-out blue circle breaks it', () => {
    const c = new CallDrill(createRng(6), 18000);
    c.start(0);
    let sawExpired = false;
    let maxStreak = 0;
    for (let t = 0; t < 18000; t += 16) {
      c.update(t, 16);
      const v = c.view(t);
      maxStreak = Math.max(maxStreak, v.streak);
      if (v.flashes.some((f) => f.kind === 'expired')) sawExpired = true;
      // click only the first half of the drill, then let blue circles time out
      if (t < 9000) for (const tg of [...v.targets]) if (tg.kind === 'go' && t - tg.bornAt > 250) c.pointerDown({ x: tg.x, y: tg.y }, t);
    }
    expect(maxStreak).toBeGreaterThan(5);
    expect(sawExpired).toBe(true);
    expect(c.view(18000).streak).toBeLessThan(maxStreak);
  });

  it('Track lock time grows while on target and resets when the cursor leaves', () => {
    const d = new TrackDrill(createRng(8), 18000);
    d.start(0);
    for (let t = 16; t <= 1600; t += 16) {
      d.pointerMove(d.positionAt(t), t);
      d.update(t, 16);
    }
    expect(d.view(1600).lockMs).toBeGreaterThan(1500);
    d.pointerMove({ x: -500, y: -500 }, 1616);
    d.update(1616, 16);
    expect(d.view(1616).lockMs).toBe(0);
    expect(d.bestLockMs).toBeGreaterThan(1500);
  });
});
