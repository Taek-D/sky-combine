import { describe, expect, it } from 'vitest';
import { ATTRACT_DEMO_LENGTH_MS, AttractDemo } from './attract-demo';

describe('attract demo', () => {
  it('starts on the first drill without countdown or intro phases', () => {
    const demo = new AttractDemo(42);

    expect(demo.view.phase).toBe('drill');
    expect(demo.view.drillIndex).toBe(0);
    expect(demo.view.drill).not.toBeNull();
  });

  it('produces the same preview frames for the same seed', () => {
    const first = new AttractDemo(42);
    const second = new AttractDemo(42);

    for (let frame = 0; frame < 300; frame++) {
      expect(first.tick(16)).toEqual(second.tick(16));
    }
  });

  it('scripts the ghost through every drill and loops back to a clean preview', () => {
    const demo = new AttractDemo(42);
    const drills = new Set<string>();
    const phases = new Set<string>();
    const ghostActions = { reflex: false, flick: false, track: false, call: false };
    let view = demo.view;

    for (let frame = 0; frame < Math.ceil(ATTRACT_DEMO_LENGTH_MS / 16); frame++) {
      view = demo.tick(16);
      phases.add(view.phase);
      if (view.phase !== 'drill' || !view.drill) continue;

      drills.add(view.drillId);
      if (view.drillId === 'reflex' && view.drill.reflex?.state === 'show') ghostActions.reflex = true;
      if (view.drillId === 'flick' && view.drill.flashes.some((flash) => flash.kind === 'hit')) ghostActions.flick = true;
      if (view.drillId === 'track' && view.drill.targets.some((target) => target.locked)) ghostActions.track = true;
      if (view.drillId === 'call' && view.drill.flashes.some((flash) => flash.kind === 'hit')) ghostActions.call = true;
    }

    expect([...drills]).toEqual(['reflex', 'flick', 'track', 'call']);
    expect([...phases]).toEqual(['drill']);
    expect(ghostActions).toEqual({ reflex: true, flick: true, track: true, call: true });
    expect(view.phase).toBe('drill');
    expect(view.drillIndex).toBe(0);
  });
});