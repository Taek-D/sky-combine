/** Tiny synthesized sound effects (no audio files, no licensing questions). */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

export function unlockAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, ms: number, type: OscillatorType = 'sine', gain = 0.12, slideTo?: number) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + ms / 1000);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + ms / 1000 + 0.02);
}

export const sfx = {
  tick: () => tone(660, 90, 'square', 0.06),
  go: () => tone(880, 160, 'square', 0.08, 1320),
  hit: () => tone(1046, 70, 'triangle', 0.12, 1568),
  miss: () => tone(180, 120, 'sawtooth', 0.05, 120),
  bad: () => tone(140, 220, 'sawtooth', 0.08, 90),
  drill: () => tone(523, 140, 'triangle', 0.1, 784),
  finish: () => {
    tone(523, 120, 'triangle', 0.1);
    setTimeout(() => tone(659, 120, 'triangle', 0.1), 110);
    setTimeout(() => tone(784, 260, 'triangle', 0.12), 220);
  },
};
