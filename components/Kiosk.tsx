'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Radar from './Radar';
import ScoreReveal from './ScoreReveal';
import { Fx, type FxSoundKind } from '@/lib/fx';
import { chaseLine, reflexGrade, streakSemitones } from '@/lib/feel';
import { AttractDemo, ATTRACT_DEMO_SEED } from '@/lib/attract-demo';
import { Session } from '@/lib/engine/session';
import { STYLES } from '@/lib/engine/scoring';
import type { DrillId, SessionView } from '@/lib/engine/types';
import { drawSession, fitViewport, toClient, toVirtual, DRILL_TEXT, type Viewport } from '@/lib/render';
import { recordsHeldBy, RECORD_TEXT, todaysBest } from '@/lib/records';
import { saveRun, setTag, standing, topForDay, getSetting, visibleRunsForDay, type RunRecord } from '@/lib/store/db';
import { listen, notify } from '@/lib/channel';
import { useBoothScreen } from '@/lib/booth';
import { sfx, unlockAudio, setSoundEnabled } from '@/lib/sound';
import { cleanTag, TAG_ALPHABET, TAG_LEN } from '@/lib/tag';

type Screen = 'attract' | 'playing' | 'result' | 'saved';

/** Real-time idle limits (ms). Divided by ?speed= in automated tests. */
const IDLE_ABORT_PLAY = 20000; // nobody touched the mouse during a run
const IDLE_RESULT = 25000; // result screen left alone
const SAVED_MS = 5000;
const ATTRACT_GUARD = 700; // ignore stray clicks right after reset

const REACT_PITCH = { LIGHTNING: 12, SHARP: 7, SOLID: 4, OK: 2, SLOW: 0 } as Record<string, number>;

function playFx(kind: FxSoundKind, n: number) {
  switch (kind) {
    case 'hit':
      return sfx.hitStreak(streakSemitones(n));
    case 'react':
      return sfx.hitStreak(REACT_PITCH[reflexGrade(n).word] ?? 0);
    case 'miss':
      return sfx.miss();
    case 'wrong':
    case 'early':
      return sfx.bad();
    case 'hold':
      return sfx.hold();
    case 'expired':
    case 'slow':
      return sfx.late();
    case 'streak':
      return sfx.streak(n);
    case 'lock':
      return sfx.lock();
    case 'lockTick':
      return sfx.lockTick(n);
    case 'grade':
      return sfx.grade(n);
  }
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readParams() {
  if (typeof window === 'undefined') return { speed: 1, seed: undefined as number | undefined };
  const q = new URLSearchParams(window.location.search);
  const speed = Math.min(20, Math.max(0.25, Number(q.get('speed')) || 1));
  const seed = q.get('seed') ? Number(q.get('seed')) : undefined;
  return { speed, seed };
}

export default function Kiosk({ fontFamily }: { fontFamily: string }) {
  useBoothScreen();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<Session | null>(null);
  const attractDemoRef = useRef<AttractDemo | null>(null);
  const vpRef = useRef<Viewport>({ scale: 1, ox: 0, oy: 0, dpr: 1 });
  const rafRef = useRef<number>(0);
  const demoRafRef = useRef<number>(0);
  const paramsRef = useRef(readParams());
  const screenRef = useRef<Screen>('attract');
  const screenSinceRef = useRef(-Infinity); // no guard on first load
  const lastRealInputRef = useRef(0);
  const prevRef = useRef({ phase: '', drill: -1, count: -1, reflex: '' });
  const runCounterRef = useRef(0);
  // effects for the real run (with sound) and for the muted attract preview
  const fxRef = useRef<Fx | null>(null);
  const demoFxRef = useRef<Fx | null>(null);
  if (!fxRef.current) fxRef.current = new Fx(playFx);
  if (!demoFxRef.current) demoFxRef.current = new Fx();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [chase, setChase] = useState<string | null>(null);

  const [screen, setScreenState] = useState<Screen>('attract');
  const [run, setRun] = useState<RunRecord | null>(null);
  const [stand, setStand] = useState<{ rank: number; pct: number; count: number } | null>(null);
  const [newRecords, setNewRecords] = useState<DrillId[]>([]);
  const [top, setTop] = useState<RunRecord[]>([]);
  const [tag, setTagInput] = useState('');
  const [eventName, setEventName] = useState('Cloud9 Booth');
  const [fullscreenPrompt, setFullscreenPrompt] = useState(false);
  const fullscreenPromptTimerRef = useRef<number>(0);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    screenSinceRef.current = performance.now();
    lastRealInputRef.current = performance.now();
    setScreenState(s);
    notify({ type: 'player-status', status: s === 'playing' ? 'playing' : s === 'attract' ? 'attract' : 'result' });
  }, []);

  const vnow = () => performance.now() * paramsRef.current.speed;

  const refreshTop = useCallback(async () => {
    setTop(await topForDay(5));
    setEventName(await getSetting('eventName', 'Cloud9 Booth'));
    setSoundEnabled(await getSetting('sound', true));
  }, []);

  useEffect(() => {
    void refreshTop();
    const off = listen((m) => {
      if (m.type === 'fullscreen-request') {
        if (document.fullscreenElement) return;
        setFullscreenPrompt(true);
        window.clearTimeout(fullscreenPromptTimerRef.current);
        fullscreenPromptTimerRef.current = window.setTimeout(() => setFullscreenPrompt(false), 30000);
        return;
      }
      if (m.type !== 'player-status') void refreshTop();
    });
    return () => {
      off();
      window.clearTimeout(fullscreenPromptTimerRef.current);
    };
  }, [refreshTop]);

  // reduced motion: no shake or particles, no count-up
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      fxRef.current!.reducedMotion = mq.matches;
      demoFxRef.current!.reducedMotion = mq.matches;
      setReducedMotion(mq.matches);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // canvas sizing
  useEffect(() => {
    const resize = () => {
      const c = canvasRef.current;
      if (!c) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      vpRef.current = fitViewport(w, h, dpr);
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const stopAttractDemo = useCallback(() => {
    cancelAnimationFrame(demoRafRef.current);
    demoRafRef.current = 0;
    attractDemoRef.current = null;
  }, []);

  useEffect(() => {
    if (screen !== 'attract' || screenRef.current !== 'attract') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const demo = new AttractDemo(paramsRef.current.seed ?? ATTRACT_DEMO_SEED);
    attractDemoRef.current = demo;
    const demoFx = demoFxRef.current!;
    demoFx.reset();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastFrameAt: number | null = null;

    const draw = () => {
      if (screenRef.current !== 'attract' || attractDemoRef.current !== demo) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const view = demo.view;
      demoFx.update(view, demo.now);
      drawSession(ctx, vpRef.current, view, demo.now, fontFamily, demoFx);
    };

    const stopLoop = () => {
      cancelAnimationFrame(demoRafRef.current);
      demoRafRef.current = 0;
      lastFrameAt = null;
    };

    const frame = (timestamp: number) => {
      demoRafRef.current = 0;
      if (document.hidden || screenRef.current !== 'attract' || attractDemoRef.current !== demo) return;
      const delta = lastFrameAt === null ? 0 : (timestamp - lastFrameAt) * paramsRef.current.speed;
      lastFrameAt = timestamp;
      demo.tick(delta);
      draw();
      if (!motion.matches) demoRafRef.current = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      stopLoop();
      if (document.hidden) return;
      if (motion.matches) {
        draw();
        return;
      }
      demoRafRef.current = requestAnimationFrame(frame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };
    const onResize = () => {
      if (motion.matches) draw();
    };

    startLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', onResize);
    motion.addEventListener('change', startLoop);
    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      motion.removeEventListener('change', startLoop);
      if (attractDemoRef.current === demo) attractDemoRef.current = null;
    };
  }, [screen, fontFamily]);

  const backToAttract = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    sessionRef.current = null;
    setRun(null);
    setStand(null);
    setNewRecords([]);
    setChase(null);
    setTagInput('');
    fxRef.current?.reset();
    setScreen('attract');
    void refreshTop();
  }, [refreshTop, setScreen]);

  const finishRun = useCallback(
    async (s: Session) => {
      if (!s.result) return;
      sfx.finish();
      const rec = await saveRun(s.result);
      setNewRecords(recordsHeldBy(rec.id, todaysBest(await visibleRunsForDay(rec.day))));
      runCounterRef.current++;
      const st = await standing(rec);
      const topOther = (await topForDay(2)).find((r) => r.id !== rec.id)?.total ?? null;
      setChase(chaseLine(rec.total, st.rank, st.count, topOther));
      setRun(rec);
      setStand(st);
      setScreen('result');
    },
    [setScreen],
  );

  const playSounds = (v: SessionView) => {
    const p = prevRef.current;
    if (v.phase === 'countdown') {
      const n = Math.ceil(v.phaseLeftMs / 1000);
      if (n !== p.count) sfx.tick();
      p.count = n;
    }
    // later intros open with the drill-result jingle from the effects layer instead
    if (v.phase === 'intro' && v.drillIndex === 0 && (p.phase !== 'intro' || p.drill !== v.drillIndex)) sfx.drill();
    const rs = v.drill?.reflex?.state ?? '';
    if (rs === 'go' && p.reflex !== 'go') sfx.go();
    p.reflex = rs;
    p.phase = v.phase;
    p.drill = v.drillIndex;
  };

  const loop = useCallback(() => {
    const s = sessionRef.current;
    const c = canvasRef.current;
    if (!s || !c) return;
    const now = vnow();
    s.update(now);
    if (s.phase === 'done') {
      void finishRun(s);
      return;
    }
    if (performance.now() - lastRealInputRef.current > IDLE_ABORT_PLAY / paramsRef.current.speed) {
      backToAttract();
      return;
    }
    const v = s.view(now);
    playSounds(v);
    const fx = fxRef.current!;
    fx.update(v, now);
    const ctx = c.getContext('2d');
    if (ctx) drawSession(ctx, vpRef.current, v, now, fontFamily, fx);
    rafRef.current = requestAnimationFrame(loop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishRun, backToAttract, fontFamily]);

  const startRun = useCallback(() => {
    if (performance.now() - screenSinceRef.current < ATTRACT_GUARD / paramsRef.current.speed) return;
    stopAttractDemo();
    unlockAudio();
    const s = new Session({ seed: paramsRef.current.seed ?? undefined });
    s.start(vnow());
    sessionRef.current = s;
    fxRef.current?.reset();
    prevRef.current = { phase: '', drill: -1, count: -1, reflex: '' };
    setScreen('playing');
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(loop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop, setScreen, stopAttractDemo]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // idle timers for result / saved screens
  useEffect(() => {
    if (screen !== 'result' && screen !== 'saved') return;
    const id = window.setInterval(() => {
      const sp = paramsRef.current.speed;
      const idle = performance.now() - lastRealInputRef.current;
      if (screenRef.current === 'saved' && performance.now() - screenSinceRef.current > SAVED_MS / sp) backToAttract();
      else if (screenRef.current === 'result' && idle > IDLE_RESULT / sp) backToAttract();
    }, 250);
    return () => window.clearInterval(id);
  }, [screen, backToAttract]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    lastRealInputRef.current = performance.now();
    const s = sessionRef.current;
    if (!s) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p = toVirtual(vpRef.current, e.clientX - rect.left, e.clientY - rect.top);
    if (e.pointerType !== 'mouse') s.pointerMove(p, vnow());
    s.pointerDown(p, vnow());
    // hit / miss sounds and effects come from the effects layer on the next frame
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    lastRealInputRef.current = performance.now();
    const s = sessionRef.current;
    if (!s) return;
    const rect = e.currentTarget.getBoundingClientRect();
    s.pointerMove(toVirtual(vpRef.current, e.clientX - rect.left, e.clientY - rect.top), vnow());
  };

  const touch = () => {
    lastRealInputRef.current = performance.now();
  };

  const addLetter = (ch: string) => {
    touch();
    setTagInput((t) => (t.length < TAG_LEN ? t + ch : t));
  };

  const saveTag = async () => {
    touch();
    if (!run?.id) return;
    const clean = cleanTag(tag);
    await setTag(run.id, clean);
    setRun({ ...run, tag: clean });
    setScreen('saved');
  };

  // test / automation hook (read-only view of the game state)
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__sky = {
      screen: () => screenRef.current,
      speed: () => paramsRef.current.speed,
      runs: () => runCounterRef.current,
      demo: () => {
        const demo = attractDemoRef.current;
        return demo && screenRef.current === 'attract'
          ? { now: demo.now, phase: demo.view.phase, drillIndex: demo.view.drillIndex, drillId: demo.view.drillId }
          : null;
      },
      view: () => {
        const s = sessionRef.current;
        return s ? s.view(vnow()) : null;
      },
      toClient: (x: number, y: number) => {
        const rect = canvasRef.current?.getBoundingClientRect();
        const p = toClient(vpRef.current, x, y);
        return { x: p.x + (rect?.left ?? 0), y: p.y + (rect?.top ?? 0) };
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = run ? STYLES[run.style] : null;

  const goFullscreen = () => {
    setFullscreenPrompt(false);
    window.clearTimeout(fullscreenPromptTimerRef.current);
    try {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {
      // Fullscreen is optional and may be denied by the browser.
    }
  };

  return (
    <div className="kiosk" data-screen={screen}>
      <canvas
        ref={canvasRef}
        className="play-canvas"
        data-testid="play-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        style={{ visibility: screen === 'playing' || screen === 'attract' ? 'visible' : 'hidden', opacity: screen === 'attract' ? 0.55 : 1 }}
      />

      {fullscreenPrompt && (
        <button className="fs-prompt" data-testid="fullscreen-prompt" onClick={goFullscreen}>
          Tap here to go full screen
        </button>
      )}

      {screen === 'attract' && (
        <button className="attract" data-testid="start" onClick={startRun}>
          <div className="attract-inner">
            <p className="eyebrow">{eventName}</p>
            <h1 className="title">
              SKY <span>COMBINE</span>
            </h1>
            <p className="subtitle">The 90-second esports combine. Four drills. One player card.</p>
            <div className="drill-strip">
              {(['reflex', 'flick', 'track', 'call'] as const).map((d, i) => (
                <div key={d} className="drill-chip">
                  <b>{i + 1}</b> {DRILL_TEXT[d].name}
                  <small>{DRILL_TEXT[d].skill}</small>
                </div>
              ))}
            </div>
            <p className="cta">CLICK ANYWHERE TO START</p>
            <div className="mini-board">
              <h2>TODAY&apos;S TOP 5</h2>
              {top.length === 0 && <p className="muted">No scores yet. Be the first.</p>}
              <ol>
                {top.map((r, i) => (
                  <li key={r.id}>
                    <span className="rank">{i + 1}</span>
                    <span className="tag">{r.tag}</span>
                    <span className="style">{STYLES[r.style].name}</span>
                    <span className="score">{r.total}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <p className="disclaimer">Fan-made project. Not affiliated with or endorsed by Cloud9 or JetBrains.</p>
        </button>
      )}

      {(screen === 'result' || screen === 'saved') && run && style && (
        <div className="result" data-testid="result" onPointerDown={touch}>
          <section className="card">
            <p className="eyebrow">YOUR PLAYER CARD</p>
            <div className="card-top">
              <ScoreReveal
                total={run.total}
                tier={run.tier}
                reduced={reducedMotion || prefersReducedMotion()}
                onTick={sfx.count}
                onReveal={sfx.reveal}
              />
              <Radar scores={run.scores} size={300} />
            </div>
            <div className="style-box">
              <span className="style-name" data-testid="style">
                {style.name}
              </span>
              <span className="style-line">{style.line}</span>
            </div>
            <ul className="drill-rows">
              {(['reflex', 'flick', 'track', 'call'] as const).map((d, i) => (
                <li key={d} style={{ animationDelay: `${200 + i * 110}ms` }}>
                  <span>{DRILL_TEXT[d].name}</span>
                  <span className="muted">{run.headlines[d]}</span>
                  <b>{run.scores[d]}</b>
                </li>
              ))}
            </ul>
            {stand && (
              <p className="standing" data-testid="standing">
                #{stand.rank} of {stand.count} today
                {stand.count > 1 ? ` · better than ${stand.pct}% of today's players` : ' · first score of the day'}
              </p>
            )}
            {chase && (
              <p className="chase" data-testid="chase">
                {chase}
              </p>
            )}
            {newRecords.length > 0 && (
              <p className="new-record" data-testid="new-record">
                New record today: {newRecords.map((drill) => RECORD_TEXT[drill].phrase).join(', ')}
              </p>
            )}
          </section>

          {screen === 'result' ? (
            <section className="tagpad">
              <p className="eyebrow">ENTER YOUR TAG</p>
              <div className="slots" data-testid="tag-slots">
                {Array.from({ length: TAG_LEN }).map((_, i) => (
                  <span key={i} className={i === tag.length ? 'slot active' : 'slot'}>
                    {tag[i] ?? ''}
                  </span>
                ))}
              </div>
              <div className="letters">
                {TAG_ALPHABET.map((ch) => (
                  <button key={ch} onClick={() => addLetter(ch)} data-letter={ch}>
                    {ch}
                  </button>
                ))}
              </div>
              <div className="tag-actions">
                <button className="ghost" onClick={() => (touch(), setTagInput((t) => t.slice(0, -1)))}>
                  DELETE
                </button>
                <button className="primary" data-testid="save-tag" onClick={saveTag} disabled={tag.length === 0}>
                  SAVE
                </button>
              </div>
              <button className="link" data-testid="skip" onClick={backToAttract}>
                Skip (saves as ???)
              </button>
            </section>
          ) : (
            <section className="tagpad saved" data-testid="saved">
              <p className="eyebrow">SAVED</p>
              <div className="saved-tag">{run.tag}</div>
              <p>{stand ? `#${stand.rank} on today's board` : 'On the board'}</p>
              <p className="muted">Next player in a few seconds…</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
