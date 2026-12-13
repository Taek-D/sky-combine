import { describe, expect, it, vi } from 'vitest';
import { keepScreenAwake } from './wake-lock';

describe('keepScreenAwake', () => {
  it('waits for visibility before requesting the screen wake lock', async () => {
    const doc = new EventTarget() as EventTarget & { hidden: boolean };
    doc.hidden = true;
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ released: false, release }));
    const stop = keepScreenAwake({ doc, wakeLock: { request } });

    expect(request).not.toHaveBeenCalled();
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(1);
    stop();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('requests a screen wake lock when visible and requests again after becoming visible', async () => {
    const doc = new EventTarget() as EventTarget & { hidden: boolean };
    doc.hidden = false;
    const sentinels: Array<{ released: boolean; release: () => Promise<void> }> = [];
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => {
      const sentinel = { released: false, release };
      sentinels.push(sentinel);
      return sentinel;
    });
    const stop = keepScreenAwake({ doc, wakeLock: { request } });

    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    doc.hidden = true;
    sentinels[0].released = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
    stop();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('silently tolerates an unsupported wake lock and a denied request', async () => {
    const doc = new EventTarget() as EventTarget & { hidden: boolean };
    doc.hidden = false;
    expect(() => keepScreenAwake({ doc })).not.toThrow();

    const request = vi.fn(async () => {
      throw new Error('denied');
    });
    const stop = keepScreenAwake({ doc, wakeLock: { request } });
    await Promise.resolve();
    expect(request).toHaveBeenCalledWith('screen');
    expect(() => stop()).not.toThrow();
  });

  it('releases a lock request that resolves after stop', async () => {
    const doc = new EventTarget() as EventTarget & { hidden: boolean };
    doc.hidden = false;
    let resolveRequest!: (sentinel: { released: boolean; release: () => Promise<void> }) => void;
    const request = vi.fn(() => new Promise<{ released: boolean; release: () => Promise<void> }>((resolve) => {
      resolveRequest = resolve;
    }));
    const stop = keepScreenAwake({ doc, wakeLock: { request } });
    const release = vi.fn(async () => {});

    stop();
    resolveRequest({ released: false, release });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(release).toHaveBeenCalledTimes(1);
  });
});