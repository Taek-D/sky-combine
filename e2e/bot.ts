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


  /* ---------------- human-like mode (used for the demo video) ----------------
   * The default mode teleports the pointer, which is fine for tests but plays
   * like a machine. Human mode moves a cursor with Fitts'-law timing, adds aim
   * scatter, a reaction delay, a lagging and wandering hand on Track and the odd
   * wrong call. Numbers are picked to land around a strong (top-tier) player.
   */
  let human = false;
  const H0 = {
    reflexMs: 215, reflexSd: 25, jumpStartPerFrame: 0.0004,
    fittsA: 60, fittsB: 95, // ms, ms per bit
    flickReact: [150, 70], flickScatter: 0.5, fixScatter: 0.3,
    trackLagMs: 75, trackPredictMs: 45, trackWanderSd: 0.4, trackWanderMs: 500,
    callDecide: [250, 110], callGoClick: 0.96, callHoldClick: 0.08, callScatter: 0.35,
  };
  let H = { ...H0 };
  /** skill 0.85 = the strong player above; lower skill = slower and less precise. */
  const scaleH = (sk: number) => {
    const m = Math.max(0.85, 1 + (0.85 - sk) * 1.3);
    H = {
      ...H0,
      reflexMs: H0.reflexMs * m,
      fittsA: H0.fittsA * m,
      fittsB: H0.fittsB * m,
      flickScatter: H0.flickScatter * m,
      trackLagMs: H0.trackLagMs * m,
      trackWanderSd: H0.trackWanderSd * m,
      callDecide: [H0.callDecide[0] * m, H0.callDecide[1]],
      callGoClick: Math.min(0.99, H0.callGoClick / m),
      callHoldClick: H0.callHoldClick * m * m,
      callScatter: H0.callScatter * m,
    };
  };
  const cur: V = { x: 800, y: 450 }; // cursor, game coordinates
  let mv: null | { from: V; to: V; t0: number; dur: number; then?: () => void } = null;
  let busy = false;
  let queue: number[] = [];
  let lastDrill = '';
  let lastT = 0;
  let prevT: V | null = null;
  const wander: V = { x: 0, y: 0 };
  const vnow = () => performance.now() * (w.__sky?.speed() ?? 1);
  const gauss = () => {
    let u = 0, q = 0;
    while (!u) u = rnd();
    while (!q) q = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * q);
  };
  const putCursor = (p: V) => {
    cur.x = p.x;
    cur.y = p.y;
    fire('pointermove', w.__sky!.toClient(p.x, p.y));
  };
  const clickHere = () => fire('pointerdown', w.__sky!.toClient(cur.x, cur.y));
  function goTo(to: V, width: number, then?: () => void) {
    const d = Math.hypot(to.x - cur.x, to.y - cur.y);
    const dur = (H.fittsA + H.fittsB * Math.log2(d / width + 1)) * (0.9 + rnd() * 0.25);
    mv = { from: { ...cur }, to, t0: vnow(), dur, then };
  }
  function stepMove() {
    if (!mv) return;
    const k = Math.min(1, (vnow() - mv.t0) / mv.dur);
    const e = 1 - Math.pow(1 - k, 3); // fast start, slow landing
    putCursor({ x: mv.from.x + (mv.to.x - mv.from.x) * e, y: mv.from.y + (mv.to.y - mv.from.y) * e });
    if (k >= 1) {
      const f = mv.then;
      mv = null;
      f?.();
    }
  }
  function aimAndClick(id: number, scatter: number, reactMs: number) {
    busy = true;
    later(reactMs, () => {
      const c = targetNow(id);
      if (!c) return void (busy = false);
      const sd = c.r * scatter;
      goTo({ x: c.x + gauss() * sd, y: c.y + gauss() * sd }, c.r * 2, () =>
        later(25 + rnd() * 40, () => {
          clickHere();
          busy = false;
        }),
      );
    });
  }
  function humanTick(sky: Sky) {
    const v = sky.view();
    const d = v?.drill;
    const drillKey = `${v?.phase}:${v?.drillId}`;
    if (drillKey !== lastDrill) {
      lastDrill = drillKey;
      mv = null;
      busy = false;
      queue = [];
      prevT = null;
      lastT = 0;
    }
    stepMove();
    const now = vnow();
    const dt = lastT ? Math.min(100, now - lastT) : 16;
    lastT = now;
    if (!mv && v?.drillId !== 'track' && ++frameNo % 20 === 0) putCursor({ x: cur.x + gauss() * 0.6, y: cur.y + gauss() * 0.6 });
    if (v?.phase !== 'drill' || !d) return;
    if (v.drillId === 'reflex') {
      const st = d.reflex?.state;
      if (st === 'go' && !reflexArmed) {
        reflexArmed = true;
        later(Math.max(150, H.reflexMs + gauss() * H.reflexSd), () => {
          clickHere();
          reflexArmed = false;
        });
      } else if (st === 'wait' && rnd() < H.jumpStartPerFrame) clickHere();
    } else if (v.drillId === 'flick') {
      const t = d.targets[0];
      if (t && !busy) {
        const first = !seen.has(`flick:${t.id}`);
        seen.add(`flick:${t.id}`);
        aimAndClick(t.id, first ? H.flickScatter : H.fixScatter, first ? H.flickReact[0] + rnd() * H.flickReact[1] : 90 + rnd() * 50);
      }
    } else if (v.drillId === 'track') {
      const t = d.targets[0];
      if (!t) return;
      const vel = prevT ? { x: (t.x - prevT.x) / dt, y: (t.y - prevT.y) / dt } : { x: 0, y: 0 };
      prevT = { x: t.x, y: t.y };
      const a = Math.exp(-dt / H.trackWanderMs);
      const s = t.r * H.trackWanderSd * Math.sqrt(1 - a * a);
      wander.x = wander.x * a + s * gauss();
      wander.y = wander.y * a + s * gauss();
      const aim = { x: t.x + vel.x * H.trackPredictMs + wander.x, y: t.y + vel.y * H.trackPredictMs + wander.y };
      const f = 1 - Math.exp(-dt / H.trackLagMs);
      putCursor({ x: cur.x + (aim.x - cur.x) * f, y: cur.y + (aim.y - cur.y) * f });
    } else if (v.drillId === 'call') {
      for (const t of d.targets) {
        const key = `call:${t.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (rnd() < (t.kind === 'go' ? H.callGoClick : H.callHoldClick)) queue.push(t.id);
      }
      while (!busy && queue.length) {
        const id = queue.shift()!;
        if (!targetNow(id)) continue;
        aimAndClick(id, H.callScatter, H.callDecide[0] + rnd() * H.callDecide[1]);
      }
    }
  }
  function tick() {
    if (!active) return;
    const sky = w.__sky;
    if (!sky) return void requestAnimationFrame(tick);
    const screen = sky.screen();
    if (screen === 'playing' && human) {
      humanTick(sky);
    } else if (screen === 'playing') {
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
    play(opts: { skill?: number; tag?: string; skipTag?: boolean; startClick?: boolean; human?: boolean } = {}) {
      human = !!opts.human;
      scaleH(opts.skill ?? 0.85);
      lastDrill = '';
      mv = null;
      busy = false;
      queue = [];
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
