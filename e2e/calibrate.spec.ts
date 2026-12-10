import { test } from '@playwright/test';
import { installBot } from './bot';

test.skip(!process.env.CALIBRATE, 'manual: CALIBRATE=1');
test.setTimeout(240_000);

test('human-mode scores', async ({ browser }) => {
  const runs = await Promise.all(
    [0, 1].map(async () => {
      const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      const p = await ctx.newPage();
      await p.addInitScript(installBot);
      await p.goto('/');
      await p.waitForFunction(() => !!(window as any).__bot);
      await p.evaluate(() => (window as any).__bot.play({ human: true, skipTag: true }));
      await p.waitForFunction(() => (window as any).__sky.screen() === 'result', null, { timeout: 200_000, polling: 500 });
      const txt = await p.locator('body').innerText();
      await ctx.close();
      return txt.split('\n').filter((l) => /REFLEX|FLICK|TRACK|CALL|ms|hits|target|calls|^\d{3,4}$/.test(l)).slice(0, 24).join(' | ');
    }),
  );
  for (const r of runs) console.log('RUN:', r);
});
