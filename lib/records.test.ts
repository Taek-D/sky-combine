import { describe, expect, it } from 'vitest';
import { recordsHeldBy, todaysBest } from './records';

const run = (
  id: number,
  tag: string,
  createdAt: number,
  raw?: Record<string, Record<string, number>>,
  hidden: 0 | 1 = 0,
) => ({
  id,
  tag,
  createdAt,
  hidden,
  raw,
});

describe('today records', () => {
  it('chooses the fastest Reflex median and most Flick hits', () => {
    const best = todaysBest([
      run(1, 'AAA', 100, { reflex: { medianMs: 240 }, flick: { hits: 5 } }),
      run(2, 'BBB', 200, { reflex: { medianMs: 180 }, flick: { hits: 7 } }),
      run(3, 'CCC', 300, { reflex: { medianMs: 210 }, flick: { hits: 9 } }),
    ]);

    expect(best.reflex).toMatchObject({ runId: 2, tag: 'BBB', value: 180 });
    expect(best.flick).toMatchObject({ runId: 3, tag: 'CCC', value: 9 });
  });

  it('lists the records held by a run in drill order', () => {
    const best = todaysBest([
      run(5, 'AAA', 100, {
        reflex: { medianMs: 201 },
        flick: { hits: 8 },
        track: { onTargetPct: 0.8 },
        call: { hits: 3, misses: 1, falseAlarms: 0, correctRejects: 0 },
      }),
      run(6, 'BBB', 200, {
        reflex: { medianMs: 210 },
        flick: { hits: 9 },
        track: { onTargetPct: 0.5 },
        call: { hits: 0, misses: 2, falseAlarms: 1, correctRejects: 1 },
      }),
    ]);

    expect(recordsHeldBy(5, best)).toEqual(['reflex', 'track', 'call']);
  });

  it('ignores hidden runs, old rows without raw stats, and zero Reflex medians', () => {
    const best = todaysBest([
      run(1, 'HIDE', 100, { reflex: { medianMs: 100 }, flick: { hits: 10 } }, 1),
      run(2, 'OLD', 200),
      run(3, 'ZERO', 300, { reflex: { medianMs: 0 }, flick: { hits: 2 } }),
      run(4, 'VALID', 400, { reflex: { medianMs: 220 }, flick: { hits: 5 } }),
    ]);

    expect(best.reflex).toMatchObject({ runId: 4, tag: 'VALID', value: 220 });
    expect(best.flick).toMatchObject({ runId: 4, tag: 'VALID', value: 5 });
  });

  it('breaks equal-value ties in favor of the earlier run', () => {
    const best = todaysBest([
      run(1, 'LATER', 200, { reflex: { medianMs: 180 }, flick: { hits: 9 } }),
      run(9, 'EARLIER', 100, { reflex: { medianMs: 180 }, flick: { hits: 9 } }),
    ]);

    expect(best.reflex).toMatchObject({ runId: 9, tag: 'EARLIER' });
    expect(best.flick).toMatchObject({ runId: 9, tag: 'EARLIER' });
  });

  it('calculates Track and Call percentages from their raw stats', () => {
    const best = todaysBest([
      run(7, 'AAA', 100, {
        track: { onTargetPct: 0.875 },
        call: { hits: 6, misses: 2, falseAlarms: 1, correctRejects: 1 },
      }),
    ]);

    expect(best.track).toMatchObject({ value: 0.875, text: '88%' });
    expect(best.call).toMatchObject({ value: 0.7, text: '70%' });
  });
});