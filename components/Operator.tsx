'use client';

import { useCallback, useEffect, useState } from 'react';
import { listen, notify } from '@/lib/channel';
import { STYLES } from '@/lib/engine/scoring';
import { clearDay, countRuns, exportCsv, getSetting, localDay, runsForDay, setHidden, setSetting, type RunRecord } from '@/lib/store/db';
import { BASE } from '@/lib/base';

const DEFAULT_PIN = '0000';

async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`sky-combine:${pin}`);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261; // FNV-1a fallback for non-secure contexts
  for (const b of data) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h.toString(16);
}

export default function Operator() {
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [rows, setRows] = useState<RunRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [eventName, setEventName] = useState('');
  const [sound, setSound] = useState(true);
  const [newPin, setNewPin] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setRows(await runsForDay(localDay()));
    setTotal(await countRuns());
    setEventName(await getSetting('eventName', 'Cloud9 Booth'));
    setSound(await getSetting('sound', true));
    setIsDefault((await getSetting<string | null>('pinHash', null)) === null);
  }, []);

  useEffect(() => {
    void load();
    return listen(() => void load());
  }, [load]);

  const tryUnlock = async () => {
    const stored = await getSetting<string | null>('pinHash', null);
    const ok = stored === null ? pin === DEFAULT_PIN : (await hashPin(pin)) === stored;
    if (ok) {
      setUnlocked(true);
      setErr('');
    } else setErr('Wrong PIN');
    setPin('');
  };

  if (!unlocked) {
    return (
      <main className="operator">
        <h1>Operator</h1>
        <p className="muted">Enter the booth PIN. {isDefault && 'Default PIN is 0000. Change it after you unlock.'}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void tryUnlock();
          }}
        >
          <input data-testid="pin" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
          <button className="primary">Unlock</button>
        </form>
        {err && <p className="error">{err}</p>}
      </main>
    );
  }

  const visible = rows.filter((r) => !r.hidden);
  const avg = visible.length ? Math.round(visible.reduce((s, r) => s + r.total, 0) / visible.length) : 0;
  const avgDur = rows.length ? Math.round(rows.reduce((s, r) => s + r.durationMs, 0) / rows.length / 1000) : 0;

  const download = async () => {
    const csv = await exportCsv();
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sky-combine-${localDay()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="operator" data-testid="operator">
      <h1>Operator</h1>
      {isDefault && <p className="error">You are still on the default PIN. Set a new one below.</p>}
      <section className="op-stats">
        <div>
          <b>{rows.length}</b>
          <span>runs today</span>
        </div>
        <div>
          <b>{avg}</b>
          <span>average score</span>
        </div>
        <div>
          <b>{avgDur}s</b>
          <span>average run length</span>
        </div>
        <div>
          <b>{total}</b>
          <span>runs stored</span>
        </div>
      </section>

      <section className="op-grid">
        <label>
          Event name
          <input value={eventName} onChange={(e) => setEventName(e.target.value)} />
        </label>
        <button onClick={async () => (await setSetting('eventName', eventName.trim() || 'Cloud9 Booth'), setMsg('Event name saved'))}>Save name</button>

        <label className="row">
          <input
            type="checkbox"
            checked={sound}
            onChange={async (e) => {
              setSound(e.target.checked);
              await setSetting('sound', e.target.checked);
            }}
          />
          Sound effects
        </label>

        <label>
          New PIN
          <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} />
        </label>
        <button
          onClick={async () => {
            if (newPin.length < 4) return setMsg('PIN needs at least 4 digits');
            await setSetting('pinHash', await hashPin(newPin));
            setNewPin('');
            setMsg('PIN changed');
          }}
        >
          Change PIN
        </button>
      </section>

      <section className="op-actions">
        <button onClick={() => window.open(`${BASE}/board/`, 'sky-board', 'popup,width=1280,height=720')}>Open leaderboard window</button>
        <button onClick={() => notify({ type: 'fullscreen-request' })}>Kiosk full screen</button>
        <button onClick={download}>Export all runs (CSV)</button>
        {!confirmClear ? (
          <button className="danger" onClick={() => setConfirmClear(true)}>
            Clear today&apos;s board
          </button>
        ) : (
          <button
            className="danger"
            onClick={async () => {
              await clearDay(localDay());
              setConfirmClear(false);
              setMsg("Today's runs deleted");
            }}
          >
            Tap again to delete {rows.length} runs
          </button>
        )}
      </section>
      {msg && <p className="ok">{msg}</p>}

      <h2>Today&apos;s runs</h2>
      <table className="op-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Tag</th>
            <th>Score</th>
            <th>Style</th>
            <th>R / F / T / C</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.hidden ? 'hidden-row' : ''}>
              <td>{new Date(r.createdAt).toLocaleTimeString()}</td>
              <td>{r.tag}</td>
              <td>{r.total}</td>
              <td>{STYLES[r.style].name}</td>
              <td>
                {r.scores.reflex} / {r.scores.flick} / {r.scores.track} / {r.scores.call}
              </td>
              <td>
                <button className="ghost" onClick={() => r.id && setHidden(r.id, !r.hidden)}>
                  {r.hidden ? 'Show' : 'Hide'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
