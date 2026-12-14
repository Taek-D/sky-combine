import { test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { installBot } from './bot';
import { playOneRun } from './helpers';

/**
 * Game-feel screenshots: the same moments of a run (one per drill, the drill-to-drill
 * transition and the player card), so two builds can be compared side by side.
 *
 *   FEEL=1 FEEL_URL=http://localhost:4174 FEEL_OUT=../shots/feel-after npx playwright test e2e/feel-capture.spec.ts
 *
 * FEEL_VIDEO=1 also records the kiosk at 1x speed (Playwright video, no OS cursor, so a
 * small cursor ring is drawn by an injected overlay, the same one the demo recording uses).
 */
test.skip(!process.env.FEEL, 'set FEEL=1 to capture game-feel screenshots');
test.setTimeout(10 * 60_000);

const BASE = process.env.FEEL_URL || 'http://localhost:4174';
const OUT = path.resolve(process.env.FEEL_OUT || '../shots/feel');

function cursorOverlay() {
  const add = () => {
    const c = document.createElement('div');
    c.style.cssText =
      'position:fixed;left:0;top:0;width:30px;height:30px;margin:-15px 0 0 -15px;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.5);pointer-events:none;z-index:99999;transition:transform .08s;';
    document.body.appendChild(c);
    const move = (e: PointerEvent) => {
      c.style.left = `${e.clientX}px`;
      c.style.top = `${e.clientY}px`;
    };
    document.addEventListener('pointermove', move, true);
    document.addEventListener(
      'pointerdown',
      (e) => {
        move(e);
        c.style.transform = 'scale(.6)';
        setTimeout(() => (c.style.transform = ''), 90);
      },
      true,
    );
  };
  if (document.body) add();
  else document.addEventListener('DOMContentLoaded', add);
}

test('capture game-feel moments', async ({ browser }) => {
  await mkdir(OUT, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    ...(process.env.FEEL_VIDEO ? { recordVideo: { dir: OUT, size: { width: 1600, height: 900 } } } : {}),
  });
  // earlier players (same browser storage) so the card has someone to chase
  const setup = await ctx.newPage();
  await setup.addInitScript(installBot);
  await setup.goto(`${BASE}/?speed=8`);
  await setup.waitForFunction(() => !!(window as any).__bot);
  for (const [tag, skill] of [['ACE', 0.97], ['KAI', 0.75], ['JIN', 0.55]] as [string, number][])
    await playOneRun(setup, { tag, skill, human: true });
  await setup.close();

  const page = await ctx.newPage();
  await page.addInitScript(installBot);
  if (process.env.FEEL_VIDEO) await page.addInitScript(cursorOverlay);
  await page.goto(`${BASE}/?seed=77`);
  await page.waitForFunction(() => !!(window as any).__bot);
  await page.mouse.move(700, 700);
  await page.waitForTimeout(1000);
  const t0 = Date.now();
  const marks: Record<string, number> = {};
  await page.evaluate(() => (window as any).__bot.play({ skill: 0.85, skipTag: true, human: true }));

  const shot = async (name: string) => {
    marks[name] = (Date.now() - t0) / 1000;
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  };
  const waitFor = (fn: string) => page.waitForFunction(fn, null, { timeout: 120_000, polling: 'raf' });

  // 1 Reflex: just after the second reaction click
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.drillId === 'reflex' && v.drill && v.drill.reflex.trials.length >= 2 && v.drill.reflex.state === 'show'; })()`);
  await page.waitForTimeout(120);
  await shot('1-reflex');
  // 2 Flick: just after the 8th hit
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.drillId === 'flick' && v.drill && Number(v.drill.hud.value) >= 8; })()`);
  await page.waitForTimeout(110);
  await shot('2-flick');
  // 3 transition into Track
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.phase === 'intro' && v.drillId === 'track' && v.phaseLeftMs < 1500; })()`);
  await shot('3-intro');
  // 4 Track: mid-drill, on target
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.phase === 'drill' && v.drillId === 'track' && v.phaseLeftMs < 9000 && v.drill.targets[0] && v.drill.targets[0].locked; })()`);
  await shot('4-track');
  // 5 Call: just after a click on a blue circle, second half of the drill
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.phase === 'drill' && v.drillId === 'call' && v.phaseLeftMs < 9000; })()`);
  await waitFor(`(() => { const v = window.__sky.view(); return v && v.drill && v.drill.flashes.some((f) => f.kind === 'hit'); })()`);
  await page.waitForTimeout(110);
  await shot('5-call');
  // 6 player card
  await page.getByTestId('result').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(500);
  await shot('6-card-early');
  await page.waitForTimeout(2500);
  await shot('7-card');
  console.log(JSON.stringify({ marks, video: process.env.FEEL_VIDEO ? await page.video()?.path() : null }));
  await ctx.close();
});
