export interface WakeLockSentinel {
  released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void, options?: { once?: boolean }): void;
}

export interface ScreenWakeLock {
  request(type: 'screen'): Promise<WakeLockSentinel>;
}

export interface VisibilityDocument {
  hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function keepScreenAwake({ doc, wakeLock }: { doc: VisibilityDocument; wakeLock?: ScreenWakeLock | null }): () => void {
  let sentinel: WakeLockSentinel | null = null;
  let requesting = false;
  let stopped = false;

  const request = async () => {
    if (stopped || doc.hidden || !wakeLock || requesting || (sentinel && !sentinel.released)) return;
    requesting = true;
    try {
      const next = await wakeLock.request('screen');
      if (stopped || doc.hidden) {
        await next.release().catch(() => {});
        return;
      }
      sentinel = next;
      next.addEventListener?.('release', () => {
        if (sentinel === next) sentinel = null;
      }, { once: true });
    } catch {
      // Wake Lock is optional; unsupported or denied requests should not affect the booth.
    } finally {
      requesting = false;
    }
  };

  const onVisibilityChange = () => {
    if (!doc.hidden) void request();
  };

  doc.addEventListener('visibilitychange', onVisibilityChange);
  void request();

  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    const current = sentinel;
    sentinel = null;
    if (current && !current.released) void current.release().catch(() => {});
  };
}