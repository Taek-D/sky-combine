'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@/lib/channel';
import { STYLES } from '@/lib/engine/scoring';
import { DRILL_ORDER, type DrillId } from '@/lib/engine/types';
import { RECORD_TEXT, todaysBest, type DayRecord } from '@/lib/records';
import { useBoothScreen } from '@/lib/booth';
import { getSetting, latestRun, localDay, topAllTime, topForDay, visibleRunsForDay, type RunRecord } from '@/lib/store/db';

/** Second-monitor leaderboard. Updates live from the game window, no network. */
export default function Board() {
  useBoothScreen();
  const [top, setTop] = useState<RunRecord[]>([]);
  const [todayRecords, setTodayRecords] = useState<Partial<Record<DrillId, DayRecord>>>({});
  const [best, setBest] = useState<RunRecord | null>(null);
  const [last, setLast] = useState<RunRecord | null>(null);
  const [count, setCount] = useState(0);
  const [eventName, setEventName] = useState('Cloud9 Booth');
  const [live, setLive] = useState<'attract' | 'playing' | 'result'>('attract');
  const [fresh, setFresh] = useState<number | null>(null);
  const [day, setDay] = useState(localDay());
  const freshTimer = useRef<number>(0);

  const refresh = useCallback(async () => {
    const d = localDay();
    setDay(d);
    const [t, b, l, all] = await Promise.all([topForDay(10, d), topAllTime(1), latestRun(), visibleRunsForDay(d)]);
    setTop(t);
    setBest(b[0] ?? null);
    setLast(l ?? null);
    setCount(all.length);
    setTodayRecords(todaysBest(all));
    setEventName(await getSetting('eventName', 'Cloud9 Booth'));
  }, []);

  useEffect(() => {
    void refresh();
    const off = listen((m) => {
      if (m.type === 'fullscreen-request') return;
      if (m.type === 'player-status') {
        setLive(m.status);
        return;
      }
      if (m.type === 'run-saved' || m.type === 'run-updated') {
        setFresh(m.id);
        window.clearTimeout(freshTimer.current);
        freshTimer.current = window.setTimeout(() => setFresh(null), 8000);
      }
      void refresh();
    });
    // fallback refresh (also rolls the board over at midnight)
    const id = window.setInterval(() => void refresh(), 15000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [refresh]);

  return (
    <main className="board" data-testid="board">
      <header className="board-head">
        <div>
          <p className="eyebrow">{eventName}</p>
          <h1 className="title small">
            SKY <span>COMBINE</span>
          </h1>
        </div>
        <div className={`live live-${live}`} data-testid="live-status">
          <i /> {live === 'playing' ? 'PLAYER ON THE CLOCK' : live === 'result' ? 'NEW CARD IN' : 'READY FOR NEXT PLAYER'}
        </div>
      </header>

      <section className="board-main">
        <div className="board-list">
          <h2>TODAY&apos;S TOP 10 <small>{day}</small></h2>
          {top.length === 0 && <p className="muted big">No scores yet today.</p>}
          <ol data-testid="board-list">
            {top.map((r, i) => (
              <li key={r.id} className={r.id === fresh ? 'fresh' : ''}>
                <span className="rank">{i + 1}</span>
                <span className="tag">{r.tag}</span>
                <span className="style">{STYLES[r.style].name}</span>
                <span className="bars">
                  {(['reflex', 'flick', 'track', 'call'] as const).map((d) => (
                    <i key={d} style={{ height: `${Math.max(6, r.scores[d] / 10)}%` }} title={d} />
                  ))}
                </span>
                <span className="score">{r.total}</span>
              </li>
            ))}
          </ol>
        </div>
        <aside className="board-side">
          <div className="side-card">
            <p className="eyebrow">LAST PLAYER</p>
            {last ? (
              <>
                <div className="side-tag">{last.tag}</div>
                <div className="side-score">{last.total}</div>
                <div className="muted">
                  {STYLES[last.style].name} · {last.tier}
                </div>
              </>
            ) : (
              <p className="muted">Waiting…</p>
            )}
          </div>
          <div className="side-card">
            <p className="eyebrow">EVENT BEST</p>
            {best ? (
              <>
                <div className="side-tag">{best.tag}</div>
                <div className="side-score">{best.total}</div>
                <div className="muted">{best.day}</div>
              </>
            ) : (
              <p className="muted">—</p>
            )}
          </div>
          <div className="side-card best-card" data-testid="today-best">
            <p className="eyebrow">TODAY&apos;S BEST</p>
            <ol className="best-list" data-testid="today-best-list">
              {DRILL_ORDER.map((drill) => {
                const record = todayRecords[drill];
                return (
                  <li key={drill}>
                    <span>
                      <small className="best-label">{RECORD_TEXT[drill].label}</small>
                      <strong className="best-tag">{record?.tag ?? '—'}</strong>
                    </span>
                    <b className="best-value">{record?.text ?? '—'}</b>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="side-card">
            <p className="eyebrow">PLAYERS TODAY</p>
            <div className="side-score" data-testid="count-today">
              {count}
            </div>
          </div>
        </aside>
      </section>
      <p className="disclaimer">Runs offline. Scores are stored on this machine only. Fan-made, not affiliated with Cloud9 or JetBrains.</p>
    </main>
  );
}
