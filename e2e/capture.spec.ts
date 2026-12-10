import { test } from '@playwright/test';
import { installBot } from './bot';
import { playOneRun } from './helpers';

// Screenshots for the README / Devpost gallery. Run with CAPTURE=1.
test.skip(!process.env.CAPTURE, 'set CAPTURE=1 to take screenshots');
test.setTimeout(600_000);

const OUT = process.env.CAPTURE_DIR || '../shots';

test('capture screens', async ({ page, context }) => {
  await page.addInitScript(installBot);
  // fill the board with a few players
  await page.goto('/?speed=8');
  await page.waitForFunction(() => !!(window as any).__bot);
  const players: [string, number][] = [['ACE', 0.95], ['KAI', 0.8], ['JIN', 0.6], ['MAX', 0.7], ['ZOE', 0.45], ['LEO', 0.85]];
  for (const [tag, skill] of players) await playOneRun(page, { tag, skill, human: true });

  const board = await context.newPage();
  await board.setViewportSize({ width: 1600, height: 900 });
  await board.goto('/board/');
  await page.goto('/?speed=1.5');
  await page.waitForFunction(() => !!(window as any).__bot);
  await page.screenshot({ path: `${OUT}/01-attract.png` });

  await page.evaluate(() => (window as any).__bot.play({ skill: 0.85, skipTag: true, human: true }));
  const shotAt = async (phase: string, drill: string, name: string, delay: number) => {
    await page.waitForFunction(([p, d]) => { const v = (window as any).__sky.view(); return v && v.phase === p && v.drillId === d; }, [phase, drill], { timeout: 120_000 });
    await page.waitForTimeout(delay);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  };
  await shotAt('countdown', 'reflex', '02-countdown', 300);
  await shotAt('intro', 'reflex', '03-intro-reflex', 600);
  await page.waitForFunction(() => (window as any).__sky.view()?.drill?.reflex?.state === 'go', null, { timeout: 60_000 });
  await page.screenshot({ path: `${OUT}/04-reflex-go.png` });
  await board.screenshot({ path: `${OUT}/09-board-live.png` });
  await shotAt('drill', 'flick', '05-flick', 3000);
  await shotAt('drill', 'track', '06-track', 3000);
  await shotAt('intro', 'call', '07-intro-call', 700);
  await shotAt('drill', 'call', '08-call', 3500);
  await page.getByTestId('result').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(400);
  for (const ch of ['C', '9']) await page.locator(`[data-letter="${ch}"]`).click();
  await page.screenshot({ path: `${OUT}/10-result.png` });
  await page.locator('[data-letter="F"]').click();
  await page.getByTestId('save-tag').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/11-saved.png` });
  await board.waitForTimeout(1500);
  await board.screenshot({ path: `${OUT}/12-board.png` });
  const op = await context.newPage();
  await op.setViewportSize({ width: 1280, height: 900 });
  await op.goto('/operator/');
  await op.getByTestId('pin').fill('0000');
  await op.getByRole('button', { name: 'Unlock' }).click();
  await op.waitForTimeout(500);
  await op.screenshot({ path: `${OUT}/13-operator.png` });
});
