import { expect, test } from '@playwright/test';
import { SPEED, openKiosk, playOneRun, screen } from './helpers';
import { installBot } from './bot';

function installWakeLockMock() {
  const state = { requests: [] as string[], sentinels: [] as Array<{ released: boolean; release: () => Promise<void> }> };
  Object.defineProperty(window, '__wakeState', { configurable: true, value: state });
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async (type: string) => {
        state.requests.push(type);
        const sentinel = { released: false, release: async () => { sentinel.released = true; } };
        state.sentinels.push(sentinel);
        return sentinel;
      },
    },
  });
}

test.describe('booth loop', () => {
  test('start -> four drills -> player card -> tag -> back to attract, board updates live', async ({ page, context }) => {
    const board = await context.newPage();
    await board.goto('/board/');
    await expect(board.getByTestId('count-today')).toHaveText('0');

    await openKiosk(page, SPEED, 11);
    // real mouse click on the attract screen
    await page.mouse.click(800, 600);
    await expect.poll(() => screen(page)).toBe('playing');
    await expect(board.getByTestId('live-status')).toContainText('PLAYER ON THE CLOCK');

    await page.evaluate(() => (window as any).__bot.play({ skill: 0.8, startClick: false, skipTag: true }));
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 60_000 });
    const total = Number(await page.getByTestId('total').textContent());
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(4000);
    await expect(page.getByTestId('style')).not.toBeEmpty();
    await expect(page.getByTestId('standing')).toContainText('#1 of 1 today');

    // tag entry with the real mouse
    for (const ch of ['S', 'K', 'Y']) await page.locator(`[data-letter="${ch}"]`).click();
    await expect(page.getByTestId('tag-slots')).toHaveText('SKY');
    await page.getByTestId('save-tag').click();
    await expect(page.getByTestId('saved')).toContainText('SKY');

    await expect.poll(() => screen(page), { timeout: 10_000 }).toBe('attract');
    await expect(page.locator('.mini-board')).toContainText('SKY');
    await expect(board.getByTestId('board-list')).toContainText('SKY');
    await expect(board.getByTestId('count-today')).toHaveText('1');
  });

  test("today's best card shows records after two runs", async ({ page, context }) => {
    const board = await context.newPage();
    await board.goto('/board/');
    await openKiosk(page, SPEED, 31);

    await page.evaluate(() => (window as any).__bot.play({ skill: 0.9, skipTag: true }));
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('new-record')).toContainText('New record today:');
    for (const ch of ['A', 'A', 'A']) await page.locator(`[data-letter="${ch}"]`).click();
    await page.getByTestId('save-tag').click();
    await expect(page.getByTestId('saved')).toContainText('AAA');
    await expect.poll(() => screen(page), { timeout: 10_000 }).toBe('attract');

    await playOneRun(page, { skill: 0.2, tag: 'BBB' });
    const records = board.getByTestId('today-best');
    await expect(records).toContainText("TODAY'S BEST");
    const rows = records.getByTestId('today-best-list').locator('li');
    await expect(rows).toHaveCount(4);
    const tags = await rows.locator('.best-tag').allTextContents();
    const values = await rows.locator('.best-value').allTextContents();
    expect(tags).toHaveLength(4);
    expect(tags.every((tag) => tag === 'AAA' || tag === 'BBB')).toBe(true);
    expect(tags).toContain('AAA');
    expect(values).toHaveLength(4);
    expect(values.every((value) => value !== '—')).toBe(true);
  });

  test('kiosk and board block browser gestures, keep the screen awake, and leave operator defaults alone', async ({ page, context }) => {
    await page.addInitScript(installWakeLockMock);
    await openKiosk(page);
    await page.waitForFunction(() => (window as any).__wakeState?.requests.length === 1);

    const kioskEvents = await page.evaluate(() => {
      const target = document.querySelector('.kiosk')!;
      return ['contextmenu', 'selectstart', 'dragstart'].map((type) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      });
    });
    expect(kioskEvents).toEqual([true, true, true]);

    await page.evaluate(() => {
      const state = (window as any).__wakeState;
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      state.sentinels[0].released = true;
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => (window as any).__wakeState.requests.length === 2);

    const board = await context.newPage();
    await board.addInitScript(installWakeLockMock);
    await board.goto('/board/');
    await board.getByTestId('board').waitFor();
    await board.waitForFunction(() => (window as any).__wakeState?.requests.length === 1);
    const boardEvents = await board.evaluate(() => {
      const target = document.querySelector('.board')!;
      return ['contextmenu', 'selectstart', 'dragstart'].map((type) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      });
    });
    expect(boardEvents).toEqual([true, true, true]);

    const operator = await context.newPage();
    await operator.goto('/operator/');
    await operator.getByTestId('pin').fill('0000');
    await operator.getByRole('button', { name: 'Unlock' }).click();
    const operatorEvents = await operator.evaluate(() => {
      const target = document.querySelector('.operator')!;
      return ['contextmenu', 'selectstart', 'dragstart'].map((type) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      });
    });
    expect(operatorEvents).toEqual([false, false, false]);
  });

  test('operator can ask the kiosk to show the full-screen prompt', async ({ page, context }) => {
    await openKiosk(page);
    await expect(page.getByTestId('fullscreen-prompt')).toHaveCount(0);

    const operator = await context.newPage();
    await operator.goto('/operator/');
    await operator.getByTestId('pin').fill('0000');
    await operator.getByRole('button', { name: 'Unlock' }).click();
    await operator.getByRole('button', { name: 'Kiosk full screen' }).click();

    const prompt = page.getByTestId('fullscreen-prompt');
    await expect(prompt).toBeVisible();
    await prompt.click();
    await expect(prompt).toHaveCount(0);
    expect(await screen(page)).toBe('attract');
  });

  test('attract demo runs and the first click starts a clean run', async ({ page }) => {
    await openKiosk(page, SPEED, 19);
    await page.waitForFunction(() => {
      const demo = (window as any).__sky.demo();
      return demo?.phase === 'drill';
    }, null, { timeout: 5000 });

    const phases = await page.evaluate(() => new Promise<string[]>((resolve) => {
      const sampled: string[] = [];
      const sample = () => {
        sampled.push((window as any).__sky.demo()?.phase ?? 'missing');
        if (sampled.length === 60) resolve(sampled);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    expect([...new Set(phases)]).toEqual(['drill']);

    const demo = await page.evaluate(() => (window as any).__sky.demo());
    expect(await screen(page)).toBe('attract');
    expect(demo.drillIndex).toBe(0);
    expect(demo.now).toBeGreaterThan(0);

    await page.getByTestId('start').click();
    const view = await page.evaluate(() => (window as any).__sky.view());
    expect(view.phase).toBe('countdown');
    expect(view.drillIndex).toBe(0);
    expect(view.drill).toBeNull();
    expect(await page.evaluate(() => (window as any).__sky.runs())).toBe(0);
    expect(await page.evaluate(() => (window as any).__sky.demo())).toBeNull();
  });

  test('reduced motion keeps the attract preview on one static frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openKiosk(page, SPEED, 23);
    await page.waitForFunction(() => !!(window as any).__sky.demo());
    const initial = await page.evaluate(() => (window as any).__sky.demo());
    expect(initial.phase).toBe('drill');

    await page.waitForTimeout(150);
    expect(await page.evaluate(() => (window as any).__sky.demo())).toEqual(initial);
  });

  test('attract preview pauses while hidden and resumes without catching up', async ({ page }) => {
    await openKiosk(page, SPEED, 29);
    await page.waitForFunction(() => (window as any).__sky.demo()?.now > 0);
    const before = await page.evaluate(() => (window as any).__sky.demo());

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as any).__sky.demo())).toEqual(before);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction((now) => (window as any).__sky.demo()?.now > now, before.now);
    const resumed = await page.evaluate(() => (window as any).__sky.demo());
    expect(resumed.now - before.now).toBeLessThan(2000);
  });

  test('second player ranks against the first one', async ({ page }) => {
    await openKiosk(page, SPEED, 5);
    await playOneRun(page, { skill: 0.9, tag: 'AAA' });
    await playOneRun(page, { skill: 0.2, tag: 'BBB' });
    const rows = page.locator('.mini-board li');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('AAA');
  });

  test('player card counts up, then reveals the tier and a number to chase', async ({ page }) => {
    await openKiosk(page, SPEED, 41);
    await playOneRun(page, { skill: 0.95, tag: 'TOP' });
    await page.waitForTimeout(500);
    await page.evaluate(() => (window as any).__bot.play({ skill: 0.3, skipTag: true }));
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 60_000 });
    const final = Number(await page.getByTestId('total').textContent());
    const shownAtStart = Number(await page.locator('.total').textContent());
    expect(shownAtStart).toBeLessThan(final);
    await expect(page.locator('.total')).toHaveText(String(final), { timeout: 5000 });
    await expect(page.getByTestId('tier')).toHaveClass(/revealed/);
    await expect(page.getByTestId('chase')).toContainText('to take #1 today');
  });

  test('with reduced motion the card shows the final total at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openKiosk(page, SPEED, 43);
    await page.evaluate(() => (window as any).__bot.play({ skill: 0.8, skipTag: true }));
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 60_000 });
    const final = await page.getByTestId('total').textContent();
    expect(await page.locator('.total').textContent()).toBe(final);
    await expect(page.getByTestId('tier')).toHaveClass(/revealed/);
  });

  test('a walked-away run resets to attract and saves nothing', async ({ page }) => {
    await openKiosk(page, SPEED);
    await page.getByTestId('start').click();
    await expect.poll(() => screen(page)).toBe('playing');
    // no input at all: idle limit is 20 s real, divided by speed
    await expect.poll(() => screen(page), { timeout: 20_000 }).toBe('attract');
    await expect(page.locator('.mini-board')).toContainText('No scores yet');
  });

  test('a player who leaves the result screen is saved as ???', async ({ page }) => {
    await openKiosk(page, SPEED);
    await page.evaluate(() => (window as any).__bot.play({ skill: 0.6, skipTag: true }));
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => screen(page), { timeout: 20_000 }).toBe('attract');
    await expect(page.locator('.mini-board')).toContainText('???');
  });

  test('state is clean between players (no leftover targets or input)', async ({ page }) => {
    await openKiosk(page, SPEED);
    await playOneRun(page, { skill: 0.7, tag: 'ONE' });
    expect(await page.evaluate(() => (window as any).__sky.view())).toBeNull();
    await page.waitForTimeout(200); // stray-click guard after a reset
    await page.getByTestId('start').click();
    const v = await page.evaluate(() => (window as any).__sky.view());
    expect(v.phase).toBe('countdown');
    expect(v.drillIndex).toBe(0);
    expect(v.drill).toBeNull();
  });
});

test('works with no network after the first load (service worker + IndexedDB)', async ({ page, context }) => {
  await page.addInitScript(installBot);
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  // warm the board route into the cache too
  const board = await context.newPage();
  await board.goto('/board/');

  await context.setOffline(true);
  await page.goto(`/?speed=${SPEED}`);
  await board.reload();
  await expect(board.getByTestId('board')).toBeVisible();
  await page.waitForFunction(() => !!(window as any).__bot);
  await page.evaluate(() => (window as any).__bot.play({ skill: 0.7, tag: 'OFF' }));
  await expect.poll(() => page.evaluate(() => (window as any).__sky.runs()), { timeout: 60_000 }).toBe(1);
  await expect(board.getByTestId('board-list')).toContainText('OFF', { timeout: 20_000 });
  await context.setOffline(false);
});

test('operator can unlock, hide a run and clear the day', async ({ page, context }) => {
  await openKiosk(page, SPEED);
  await playOneRun(page, { skill: 0.7, tag: 'HID' });
  const op = await context.newPage();
  await op.goto('/operator/');
  await op.getByTestId('pin').fill('1234');
  await op.getByRole('button', { name: 'Unlock' }).click();
  await expect(op.getByText('Wrong PIN')).toBeVisible();
  await op.getByTestId('pin').fill('0000');
  await op.getByRole('button', { name: 'Unlock' }).click();
  await expect(op.getByTestId('operator')).toContainText('HID');
  await op.getByRole('button', { name: 'Hide' }).click();
  await expect(page.locator('.mini-board')).toContainText('No scores yet');
  await op.getByRole('button', { name: /Clear today/ }).click();
  await op.getByRole('button', { name: /Tap again/ }).click();
  await expect(op.getByText("Today's runs deleted")).toBeVisible();
});
