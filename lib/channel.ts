/**
 * Same-machine messaging between the game window and the leaderboard window
 * (second monitor). BroadcastChannel works offline and needs no server.
 */
export type SkyMessage =
  | { type: 'run-saved'; id: number }
  | { type: 'run-updated'; id: number }
  | { type: 'cleared' }
  | { type: 'settings' }
  | { type: 'fullscreen-request' }
  | { type: 'player-status'; status: 'attract' | 'playing' | 'result' };

const NAME = 'sky-combine';
let ch: BroadcastChannel | null = null;

function channel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!ch) ch = new BroadcastChannel(NAME);
  return ch;
}

export function notify(msg: SkyMessage) {
  channel()?.postMessage(msg);
}

/** Subscribe; returns an unsubscribe function. Uses its own channel so the sender also gets nothing back. */
export function listen(fn: (msg: SkyMessage) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const own = new BroadcastChannel(NAME);
  own.onmessage = (e) => fn(e.data as SkyMessage);
  return () => own.close();
}
