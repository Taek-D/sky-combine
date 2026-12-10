import { expect, test } from '@playwright/test';
import { installBot } from './bot';
import { playOneRun } from './helpers';

// Checks a GitHub Pages style build served under a sub path.
// Run: BASE_PATH=/sky-combine next build, then serve it with BASE_PATH set, then
// PAGES_URL=http://localhost:4180/sky-combine playwright test e2e/pages.spec.ts
const URL_ = process.env.PAGES_URL;
test.skip(!URL_, 'manual: set PAGES_URL');

test('works under a sub path, online and offline', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const kiosk = await ctx.newPage();
  const errors: string[] = [];
  kiosk.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await kiosk.addInitScript(installBot);
  await kiosk.goto(`${URL_}/?speed=8`);
  await kiosk.waitForFunction(() => !!(window as any).__bot);
  const board = await ctx.newPage();
  await board.goto(`${URL_}/board/`);
  await playOneRun(kiosk, { tag: 'GHP', skill: 0.8 });
  await expect(board.getByText('GHP').first()).toBeVisible({ timeout: 10_000 });
  // service worker controls the page under the sub path
  await kiosk.reload();
  await kiosk.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
  const scope = await kiosk.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
  expect(scope).toContain('/sky-combine/');
  await ctx.setOffline(true);
  await Promise.all([kiosk.reload(), board.reload()]);
  await kiosk.waitForFunction(() => !!(window as any).__bot);
  await playOneRun(kiosk, { tag: 'OFF', skill: 0.8 });
  await expect(board.getByText('OFF').first()).toBeVisible({ timeout: 10_000 });
  await ctx.setOffline(false);
  expect(errors).toEqual([]);
  await ctx.close();
});
