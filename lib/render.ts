import { ARENA } from './engine/drills';
import { DRILL_ORDER, VH, VW, type DrillId, type SessionView, type Target } from './engine/types';

import { reflexGrade } from './feel';
import type { Fx } from './fx';
import { C } from './palette';
export { C };

const GRADE_FILL = { amber: C.amber, green: C.green, sky: C.sky, white: C.white, dim: C.dim } as const;

export const DRILL_TEXT: Record<DrillId, { name: string; how: string; skill: string }> = {
  reflex: { name: 'REFLEX', how: 'Click the moment the panel turns blue.', skill: 'Reaction time' },
  flick: { name: 'FLICK', how: 'Click each target as fast as you can.', skill: 'Aim speed and accuracy' },
  track: { name: 'TRACK', how: 'Keep your cursor on the moving target. No clicking.', skill: 'Tracking' },
  call: { name: 'CALL', how: 'Click BLUE circles. Leave RED squares alone.', skill: 'Decision making' },
};

export interface Viewport {
  scale: number;
  ox: number;
  oy: number;
  dpr: number;
}

export function fitViewport(cssW: number, cssH: number, dpr: number): Viewport {
  const scale = Math.min(cssW / VW, cssH / VH);
  return { scale, ox: (cssW - VW * scale) / 2, oy: (cssH - VH * scale) / 2, dpr };
}

export function toVirtual(vp: Viewport, clientX: number, clientY: number) {
  return { x: (clientX - vp.ox) / vp.scale, y: (clientY - vp.oy) / vp.scale };
}

export function toClient(vp: Viewport, x: number, y: number) {
  return { x: x * vp.scale + vp.ox, y: y * vp.scale + vp.oy };
}

function font(px: number, family: string, weight = 700) {
  return `${weight} ${px}px ${family}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function background(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, VW, VH);
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= VW; x += 80) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, VH);
  }
  for (let y = 0; y <= VH; y += 80) {
    ctx.moveTo(0, y);
    ctx.lineTo(VW, y);
  }
  ctx.stroke();
}

function scoreHud(ctx: CanvasRenderingContext2D, v: SessionView, now: number, fam: string, fx?: Fx) {
  if (v.phase === 'countdown') return;
  const x = 835;
  const value = Math.round(fx ? fx.shown : v.live);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.dim;
  ctx.font = font(14, fam, 700);
  ctx.fillText('SCORE', x, 42);
  const bump = fx && !fx.reducedMotion ? Math.max(0, 1 - (now - fx.bumpAt) / 160) : 0;
  ctx.save();
  ctx.translate(x, 76);
  ctx.scale(1 + bump * 0.12, 1 + bump * 0.12);
  ctx.fillStyle = bump > 0 ? C.green : C.white;
  ctx.font = font(36, fam);
  ctx.fillText(String(value), 0, 0);
  ctx.restore();
  // streak badge (Flick, Call)
  const streak = v.phase === 'drill' ? (v.drill?.streak ?? 0) : 0;
  if (streak >= 2) {
    const hot = streak >= 5;
    const sb = fx && !fx.reducedMotion ? Math.max(0, 1 - (now - fx.streakBumpAt) / 180) : 0;
    ctx.save();
    ctx.translate(x, 112);
    ctx.scale(1 + sb * 0.2, 1 + sb * 0.2);
    roundRect(ctx, -78, -16, 156, 32, 16);
    ctx.fillStyle = hot ? 'rgba(255,201,74,0.18)' : 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.fillStyle = hot ? C.amber : C.white;
    ctx.font = font(18, fam);
    ctx.textBaseline = 'middle';
    ctx.fillText(`STREAK x${streak}`, 0, 1);
    ctx.restore();
  }
}

function hud(ctx: CanvasRenderingContext2D, v: SessionView, fam: string) {
  // step pills
  DRILL_ORDER.forEach((d, i) => {
    const x = 120 + i * 150;
    const active = i === v.drillIndex && v.phase !== 'countdown';
    const doneStep = i < v.drillIndex;
    roundRect(ctx, x, 40, 136, 44, 22);
    ctx.fillStyle = active ? C.sky : doneStep ? 'rgba(56,182,255,0.25)' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.fillStyle = active ? C.bg : doneStep ? C.white : C.dim;
    ctx.font = font(20, fam);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${i + 1} ${DRILL_TEXT[d].name}`, x + 68, 63);
  });
  // timer bar
  if (v.phase === 'drill') {
    const w = 520;
    const x = VW - 120 - w;
    const pct = v.phaseTotalMs ? v.phaseLeftMs / v.phaseTotalMs : 0;
    roundRect(ctx, x, 56, w, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    roundRect(ctx, x, 56, Math.max(12, w * pct), 12, 6);
    ctx.fillStyle = pct < 0.2 ? C.amber : C.sky;
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.dim;
    ctx.font = font(18, fam, 600);
    ctx.fillText(`${(v.phaseLeftMs / 1000).toFixed(1)}s`, VW - 120, 44);
    if (v.drill) {
      ctx.textAlign = 'left';
      ctx.fillText(v.drill.hud.label, x, 44);
      const lw = ctx.measureText(v.drill.hud.label).width;
      ctx.fillStyle = C.white;
      ctx.font = font(28, fam);
      ctx.fillText(v.drill.hud.value, x + lw + 12, 46);
    }
  }
}

function centerText(ctx: CanvasRenderingContext2D, text: string, y: number, px: number, color: string, fam: string, weight = 700) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.font = font(px, fam, weight);
  ctx.fillText(text, VW / 2, y);
}

/** Track only: glow while on target, and a ring that fills over 1.5 s of unbroken lock. */
function drawLock(ctx: CanvasRenderingContext2D, t: Target, lockMs: number, now: number, still: boolean) {
  if (!t.locked) return;
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 90);
  ctx.fillStyle = `rgba(59,232,166,${0.12 + 0.1 * pulse})`;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r + 26, 0, Math.PI * 2);
  ctx.fill();
  const k = Math.min(1, lockMs / 1500);
  ctx.strokeStyle = 'rgba(59,232,166,0.25)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r + 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = k >= 1 ? C.white : C.green;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
  ctx.stroke();
}

function drawTarget(ctx: CanvasRenderingContext2D, t: Target, now: number) {
  if (t.kind === 'hold') {
    const s = t.r * 1.7;
    roundRect(ctx, t.x - s / 2, t.y - s / 2, s, s, 10);
    ctx.fillStyle = C.red;
    ctx.fill();
    ctx.strokeStyle = C.white;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(t.x - 14, t.y - 14);
    ctx.lineTo(t.x + 14, t.y + 14);
    ctx.moveTo(t.x + 14, t.y - 14);
    ctx.lineTo(t.x - 14, t.y + 14);
    ctx.stroke();
  } else {
    const color = t.kind === 'track' ? (t.locked ? C.green : C.sky) : C.sky;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.bg;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (t.ttl) {
    const left = 1 - (now - t.bornAt) / t.ttl;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, left));
    ctx.stroke();
  }
}

function drawReflex(ctx: CanvasRenderingContext2D, v: SessionView, fam: string) {
  const r = v.drill?.reflex;
  if (!r) return;
  const x = ARENA.left + 140;
  const y = ARENA.top + 40;
  const w = ARENA.right - ARENA.left - 280;
  const h = ARENA.bottom - ARENA.top - 160;
  const fill = r.state === 'go' ? C.sky : r.state === 'early' ? C.red : r.state === 'show' ? C.skyDeep : C.panel;
  roundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = fill;
  ctx.fill();
  const cy = y + h / 2;
  if (r.state === 'wait') centerText(ctx, 'WAIT FOR BLUE', cy, 72, C.dim, fam);
  if (r.state === 'go') centerText(ctx, 'CLICK!', cy, 140, C.bg, fam);
  if (r.state === 'early') centerText(ctx, 'TOO EARLY', cy, 96, C.white, fam);
  if (r.state === 'lapse') centerText(ctx, 'TOO SLOW', cy, 96, C.amber, fam);
  if (r.state === 'show' && r.lastMs !== null) {
    const g = reflexGrade(r.lastMs);
    centerText(ctx, `${r.lastMs} ms`, cy - 40, 120, C.white, fam);
    ctx.font = font(44, fam);
    const gw = ctx.measureText(g.word).width + 56;
    roundRect(ctx, VW / 2 - gw / 2, cy + 46, gw, 64, 32);
    ctx.fillStyle = 'rgba(6,12,24,0.82)';
    ctx.fill();
    centerText(ctx, g.word, cy + 79, 44, GRADE_FILL[g.color], fam);
  }
  // trial chips
  ctx.font = font(22, fam, 600);
  ctx.textAlign = 'center';
  r.trials.slice(-8).forEach((ms, i) => {
    const cx = VW / 2 - 7 * 60 + i * 120;
    roundRect(ctx, cx - 52, y + h + 34, 104, 40, 20);
    ctx.fillStyle = ms <= 250 ? 'rgba(59,232,166,0.2)' : 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.fillStyle = C.white;
    ctx.fillText(`${ms}`, cx, y + h + 55);
  });
}

function drawFlashes(ctx: CanvasRenderingContext2D, v: SessionView, now: number) {
  for (const f of v.drill?.flashes ?? []) {
    const age = (now - f.at) / 450;
    if (age > 1) continue;
    const color = f.kind === 'hit' ? C.green : f.kind === 'reject' ? C.dim : C.red;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - age;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 20 + age * 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Draws the whole play screen for one frame, in virtual 1600x900 coordinates. */
export function drawSession(ctx: CanvasRenderingContext2D, vp: Viewport, v: SessionView, now: number, fam: string, fx?: Fx) {
  const { dpr, scale, ox, oy } = vp;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#03060d';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  background(ctx);
  hud(ctx, v, fam);
  scoreHud(ctx, v, now, fam, fx);

  if (v.phase === 'countdown') {
    const n = Math.ceil(v.phaseLeftMs / 1000);
    centerText(ctx, 'GET READY', VH / 2 - 150, 48, C.dim, fam);
    centerText(ctx, String(Math.max(1, n)), VH / 2 + 10, 240, C.sky, fam);
    centerText(ctx, 'Four drills. Under 90 seconds. Mouse or touch.', VH / 2 + 190, 32, C.white, fam, 500);
    return;
  }
  if (v.phase === 'intro') {
    const t = DRILL_TEXT[v.drillId];
    centerText(ctx, `DRILL ${v.drillIndex + 1} OF 4  ·  ${t.skill.toUpperCase()}`, VH / 2 - 150, 32, C.dim, fam, 600);
    centerText(ctx, t.name, VH / 2 - 40, 150, C.sky, fam);
    centerText(ctx, t.how, VH / 2 + 110, 44, C.white, fam, 600);
    const pct = 1 - v.phaseLeftMs / v.phaseTotalMs;
    roundRect(ctx, VW / 2 - 200, VH / 2 + 200, 400, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fill();
    roundRect(ctx, VW / 2 - 200, VH / 2 + 200, Math.max(10, 400 * pct), 10, 5);
    ctx.fillStyle = C.sky;
    ctx.fill();
    fx?.drawBanner(ctx, v, now, fam);
    if (v.drillId === 'call') {
      drawTarget(ctx, { id: -1, kind: 'go', x: VW / 2 - 220, y: VH / 2 + 300, r: 34, bornAt: 0 }, 0);
      drawTarget(ctx, { id: -2, kind: 'hold', x: VW / 2 + 220, y: VH / 2 + 300, r: 34, bornAt: 0 }, 0);
      ctx.font = font(26, fam, 600);
      ctx.fillStyle = C.white;
      ctx.textAlign = 'left';
      ctx.fillText('CLICK', VW / 2 - 165, VH / 2 + 300);
      ctx.fillText('HOLD', VW / 2 + 275, VH / 2 + 300);
    }
    return;
  }
  if (v.phase === 'drill' && v.drill) {
    const sh = fx ? fx.shake(now) : null;
    if (sh && (sh.x || sh.y)) ctx.translate(sh.x, sh.y);
    // arena frame + faint drill name so a passer-by can tell what is going on
    roundRect(ctx, ARENA.left - 20, ARENA.top - 20, ARENA.right - ARENA.left + 40, ARENA.bottom - ARENA.top + 40, 28);
    ctx.strokeStyle = 'rgba(120,170,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (v.drillId !== 'reflex') centerText(ctx, DRILL_TEXT[v.drillId].name, VH / 2, 260, 'rgba(120,170,255,0.045)', fam);
    if (v.drillId === 'reflex') drawReflex(ctx, v, fam);
    else
      for (const t of v.drill.targets) {
        if (t.kind === 'track') drawLock(ctx, t, v.drill.lockMs ?? 0, now, !!fx?.reducedMotion);
        drawTarget(ctx, t, now);
      }
    drawFlashes(ctx, v, now);
    fx?.draw(ctx, now, fam);
  }
}
