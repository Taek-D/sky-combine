/**
 * In-page test player. It reads the game state from window.__sky and sends real
 * DOM pointer events to the canvas, like a mouse would. Skill (0..1) changes its
 * reaction time, aim error and mistake rate, so scores vary between runs.
 *
 * Installed with page.addInitScript(installBot); started with window.__bot.play().
 */
export function installBot() {
  type V = { x: number; y: number };
  type Sky = {
    screen: () => string;
    speed: () => number;
    runs: () => number;
    view: () => {
      phase: string;
      drillId: string;
      drill: null | {
        targets: { id: number; kind: string; x: number; y: number; r: number }[];
        reflex?: { state: string };
      };
    } | null;
    toClient: (x: number, y: number) => V;
  };
  const w = window as unknown as { __sky?: Sky; __bot?: unknown; __frames?: number[] };

  // frame-time sampler (kept small: last 600 frames)
  const frames: number[] = [];
  w.__frames = frames;
  let lastF = performance.now();
  const sample = (t: number) => {
    frames.push(t - lastF);
    if (frames.length > 600) frames.shift();
    lastF = t;
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);

  let active = false;
  let skill = 0.7;
  let tag = 'BOT';
  let skipTag = false;
  const seen = new Set<string>();
  let frameNo = 0;
  let reflexArmed = false;
  let rnd = Math.random;

  const canvas = () => document.querySelector('[data-testid="play-canvas"]') as HTMLCanvasElement | null;
  const fire = (type: 'pointerdown' | 'pointermove', p: V) => {
    const c = canvas();
    if (!c) return;
    c.dispatchEvent(new PointerEvent(type, { clientX: p.x, clientY: p.y, bubbles: true, pointerType: 'mouse', isPrimary: true }));
  };
  const later = (virtualMs: number, fn: () => void) => {
    const sp = w.__sky?.speed() ?? 1;
    setTimeout(fn, Math.max(0, virtualMs / sp));
  };
  const targetNow = (id: number) => w.__sky?.view()?.drill?.targets.find((t) => t.id === id);
  const aimAt = (x: number, y: number, err: number) => {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * err;
    return w.__sky!.toClient(x + Math.cos(a) * d, y + Math.sin(a) * d);
  };

  function tick() {
    if (!active) return;
    const sky = w.__sky;
    if (!sky) return void requestAnimationFrame(tick);
    const screen = sky.screen();
    if (screen === 'playing') {
      const v = sky.view();
      const d = v?.drill;
      // a resting hand still moves a little: keeps the kiosk's idle timer honest
      if (++frameNo % 12 === 0 && v?.drillId !== 'track') fire('pointermove', sky.toClient(800 + rnd() * 40, 450 + rnd() * 40));
      if (v?.phase === 'drill' && d) {
        if (v.drillId === 'reflex') {
          const st = d.reflex?.state;
          if (st === 'go' && !reflexArmed) {
            reflexArmed = true;
            later(170 + (1 - skill) * 260 + rnd() * 60, () => {
              fire('pointerdown', sky.toClient(800, 450));
              reflexArmed = false;
            });
          } else if (st === 'wait' && rnd() < (1 - skill) * 0.002) {
            fire('pointerdown', sky.toClient(800, 450)); // occasional jump start
          }
        } else if (v.drillId === 'track') {
          const t = d.targets[0];
          if (t) fire('pointermove', aimAt(t.x, t.y, t.r * (0.4 + (1 - skill) * 1.6)));
        } else {
          for (const t of d.targets) {
            const key = `${v.drillId}:${t.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const rt = 230 + (1 - skill) * 420 + rnd() * 120;
            if (v.drillId === 'flick') {
              later(rt, () => {
                const cur = targetNow(t.id);
                if (cur) fire('pointerdown', aimAt(cur.x, cur.y, cur.r * (0.3 + (1 - skill) * 1.1)));
              });
            } else if (v.drillId === 'call') {
              const clickIt = t.kind === 'go' ? rnd() > (1 - skill) * 0.25 : rnd() < (1 - skill) * 0.35;
              if (clickIt)
                later(rt, () => {
                  const cur = targetNow(t.id);
                  if (cur) fire('pointerdown', sky.toClient(cur.x, cur.y));
                });
            }
          }
        }
      }
    } else if (screen === 'result') {
      active = false;
      if (skipTag) return;
      const letters = tag.split('');
      let i = 0;
      const typeNext = () => {
        if (i < letters.length) {
          (document.querySelector(`[data-letter="${letters[i++]}"]`) as HTMLButtonElement | null)?.click();
          setTimeout(typeNext, 20);
        } else (document.querySelector('[data-testid="save-tag"]') as HTMLButtonElement | null)?.click();
      };
      setTimeout(typeNext, 30);
      return;
    }
    requestAnimationFrame(tick);
  }

  w.__bot = {
    /** Start a run from the attract screen and play it to the result screen. */
    play(opts: { skill?: number; tag?: string; skipTag?: boolean; startClick?: boolean } = {}) {
      skill = opts.skill ?? 0.7;
      tag = opts.tag ?? 'BOT';
      skipTag = !!opts.skipTag;
      seen.clear();
      reflexArmed = false;
      active = true;
      if (opts.startClick !== false) (document.querySelector('[data-testid="start"]') as HTMLButtonElement | null)?.click();
      requestAnimationFrame(tick);
    },
    stop() {
      active = false;
    },
    frames: () => frames.slice(),
  };
}
