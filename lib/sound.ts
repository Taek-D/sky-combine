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

export function soundEnabled() {
  return enabled;
}

function tone(freq: number, ms: number, type: OscillatorType = 'sine', gain = 0.12, slideTo?: number, delayMs = 0) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + delayMs / 1000;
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

const semis = (base: number, n: number) => base * Math.pow(2, n / 12);

export const sfx = {
  /** hit sound climbs one semitone per hit in a row (n = semitones, 0..12) */
  hitStreak: (n: number) => tone(semis(1046, n), 70, 'triangle', 0.12, semis(1568, n)),
  hold: () => tone(740, 60, 'sine', 0.05),
  late: () => tone(300, 140, 'triangle', 0.05, 200),
  streak: (n: number) => {
    const b = semis(784, Math.min(12, Math.floor(n / 5) * 2));
    tone(b, 80, 'square', 0.05);
    tone(b * 1.25, 80, 'square', 0.05, undefined, 70);
    tone(b * 1.5, 160, 'square', 0.06, undefined, 140);
  },
  lock: () => tone(988, 45, 'sine', 0.04),
  lockTick: (secs: number) => tone(semis(659, Math.min(secs, 12) * 2), 90, 'triangle', 0.06),
  /** short jingle after a drill: more notes for a better grade */
  grade: (score: number) => {
    const notes = score >= 900 ? [523, 659, 784, 1046] : score >= 750 ? [523, 659, 784] : score >= 550 ? [523, 659] : [392];
    notes.forEach((f, i) => tone(f, i === notes.length - 1 ? 220 : 90, 'triangle', 0.08, undefined, i * 85));
  },
  /** player card: tier reveal, brighter for higher tiers (0..3) */
  reveal: (tier: number) => {
    const base = [392, 440, 523, 659][Math.max(0, Math.min(3, tier))];
    tone(base, 380, 'triangle', 0.09);
    tone(base * 1.25, 380, 'triangle', 0.07, undefined, 40);
    tone(base * 1.5, 520, 'triangle', 0.08, undefined, 80);
  },
  count: () => tone(1318, 25, 'square', 0.025),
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
