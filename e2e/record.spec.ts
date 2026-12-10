import { test, type Page } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { installBot } from './bot';
import { playOneRun } from './helpers';

/**
 * Records the raw footage for the demo video (RECORD=1). Real build, normal speed (1x) for
 * everything shown in the video. A small cursor overlay is injected here only, because
 * recorded video does not show the OS cursor.
 */
test.skip(!process.env.RECORD, 'set RECORD=1 to record demo footage');
test.setTimeout(15 * 60_000);

const OUT = path.resolve(process.env.RECORD_DIR || '../video/raw');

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

test('record demo footage', async ({ browser }) => {
  await mkdir(OUT, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    recordVideo: { dir: OUT, size: { width: 1600, height: 900 } },
  });
  const marks: Record<string, number> = {};

  // 1) fill the board with earlier players (fast, not used in the video)
  const setup = await ctx.newPage();
  await setup.addInitScript(installBot);
  await setup.goto('/?speed=4');
  await setup.waitForFunction(() => !!(window as any).__bot);
  for (const [tag, skill] of [['ACE', 0.9], ['KAI', 0.75], ['JIN', 0.55], ['MAX', 0.65], ['ZOE', 0.45], ['LEO', 0.8]] as [string, number][])
    await playOneRun(setup, { tag, skill, human: true });
  await setup.close();

  // 2) board (second monitor) and kiosk, both recorded from creation
  const board = await ctx.newPage();
  const tBoard = Date.now();
  await board.goto('/board/');
  const kiosk = await ctx.newPage();
  const tKiosk = Date.now();
  await kiosk.addInitScript(installBot);
  await kiosk.addInitScript(cursorOverlay);
  await kiosk.goto('/');
  await kiosk.waitForFunction(() => !!(window as any).__bot);
  marks.boardOffset = (tKiosk - tBoard) / 1000; // board video time = kiosk time + boardOffset
  const at = () => (Date.now() - tKiosk) / 1000;

  await kiosk.mouse.move(700, 700);
  await kiosk.waitForTimeout(2500);
  marks.start = at();
  await kiosk.evaluate(() => (window as any).__bot.play({ skill: 0.85, skipTag: true, human: true }));

  // log phase changes
  let last = '';
  while (true) {
    const s = await kiosk.evaluate(() => {
      const k = (window as any).__sky;
      const v = k.view();
      return k.screen() === 'playing' && v ? `${v.phase}:${v.drillId}` : k.screen();
    });
    if (s !== last) {
      marks[s] = at();
      last = s;
    }
    if (s === 'result') break;
    await kiosk.waitForTimeout(40);
  }
  await kiosk.waitForTimeout(2500);
  for (const ch of ['C', '9', 'F']) {
    const box = await kiosk.locator(`[data-letter="${ch}"]`).boundingBox();
    await kiosk.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2, { steps: 12 });
    await kiosk.mouse.down();
    await kiosk.mouse.up();
    await kiosk.waitForTimeout(500);
  }
  const save = await kiosk.getByTestId('save-tag').boundingBox();
  await kiosk.mouse.move(save!.x + save!.width / 2, save!.y + save!.height / 2, { steps: 12 });
  marks.save = at();
  await kiosk.mouse.down();
  await kiosk.mouse.up();
  await kiosk.waitForFunction(() => (window as any).__sky.screen() === 'attract', null, { timeout: 15_000 });
  marks.backToAttract = at();
  await kiosk.waitForTimeout(1500);

  // 3) operator page
  const op = await ctx.newPage();
  const tOp = Date.now();
  await op.goto('/operator/');
  await op.waitForTimeout(800);
  await op.getByTestId('pin').pressSequentially('0000', { delay: 150 });
  await op.getByRole('button', { name: 'Unlock' }).click();
  await op.waitForTimeout(2500);
  marks.opHide = (Date.now() - tOp) / 1000;
  marks.opHideBoard = (Date.now() - tBoard) / 1000;
  await op.locator('tr', { hasText: 'ZOE' }).getByRole('button', { name: 'Hide' }).click();
  await op.waitForTimeout(3500);
  await op.close();

  // 4) offline: cut the network, reload both screens, keep playing
  await ctx.setOffline(true);
  marks.offline = at();
  marks.offlineBoard = (Date.now() - tBoard) / 1000;
  await Promise.all([kiosk.reload(), board.reload()]);
  await kiosk.waitForFunction(() => !!(window as any).__bot);
  await kiosk.waitForTimeout(2500);
  marks.offlinePlay = at();
  await kiosk.evaluate(() => (window as any).__bot.play({ skill: 0.85, skipTag: true, human: true }));
  await kiosk.waitForTimeout(9000);
  await ctx.setOffline(false);

  const files = {
    kiosk: await kiosk.video()!.path(),
    board: await board.video()!.path(),
  };
  const opVideo = op.video()?.path();
  await ctx.close();
  await writeFile(path.join(OUT, 'marks.json'), JSON.stringify({ marks, files, op: await opVideo }, null, 2));
});
