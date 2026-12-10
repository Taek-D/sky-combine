import type { Page } from '@playwright/test';
import { installBot } from './bot';

export const SPEED = 8;

export async function openKiosk(page: Page, speed = SPEED, seed?: number) {
  await page.addInitScript(installBot);
  await page.goto(`/?speed=${speed}${seed !== undefined ? `&seed=${seed}` : ''}`);
  await page.waitForFunction(() => !!(window as any).__sky && !!(window as any).__bot);
  await page.getByTestId('start').waitFor();
}

export async function screen(page: Page) {
  return page.evaluate(() => (window as any).__sky.screen() as string);
}

export async function runs(page: Page) {
  return page.evaluate(() => (window as any).__sky.runs() as number);
}

/** Bot plays one full run; resolves once the kiosk is back on the attract screen. */
export async function playOneRun(page: Page, opts: { skill?: number; tag?: string; skipTag?: boolean; human?: boolean } = {}) {
  const before = await runs(page);
  // wait out the short guard that ignores stray clicks right after a reset
  await page.waitForTimeout(500);
  await page.evaluate((o) => (window as any).__bot.play(o), opts);
  await page.waitForFunction((n) => (window as any).__sky.runs() > n, before, { timeout: 60_000 });
  await page.waitForFunction(() => (window as any).__sky.screen() === 'attract', null, { timeout: 60_000 });
}
