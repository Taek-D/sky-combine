import { expect, test } from '@playwright/test';
import { openKiosk } from './helpers';

test('touch tap starts the game, hits Flick, and finger drag tracks the target', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1600, height: 900 } });
  try {
    const page = await context.newPage();
    await openKiosk(page, 1, 43);
    await page.getByTestId('start').tap();
    const started = await page.evaluate(() => (window as any).__sky.view());
    expect(started.phase).toBe('countdown');
    expect(started.drillIndex).toBe(0);

    await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="play-canvas"]') as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      (window as any).__touchKeepAlive = window.setInterval(() => {
        canvas.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true,
          clientX: rect.left + 8,
          clientY: rect.top + 8,
          pointerType: 'mouse',
          isPrimary: true,
        }));
      }, 1000);
    });
    await page.waitForFunction(() => {
      const view = (window as any).__sky.view();
      return view?.phase === 'drill' && view.drillId === 'flick' && view.drill?.targets.length;
    }, null, { timeout: 30000 });

    const flickTarget = await page.evaluate(() => {
      const target = (window as any).__sky.view().drill.targets[0];
      return (window as any).__sky.toClient(target.x, target.y);
    });
    await page.touchscreen.tap(flickTarget.x, flickTarget.y);
    await expect.poll(() => page.evaluate(() => (window as any).__sky.view().drill.hud.value)).toBe('1');

    await page.waitForFunction(() => {
      const view = (window as any).__sky.view();
      return view?.phase === 'drill' && view.drillId === 'track' && view.drill?.targets.length;
    }, null, { timeout: 30000 });
    await page.evaluate(() => window.clearInterval((window as any).__touchKeepAlive));

    const cdp = await context.newCDPSession(page);
    const targetAt = () => page.evaluate(() => {
      const target = (window as any).__sky.view().drill.targets[0];
      return (window as any).__sky.toClient(target.x, target.y);
    });
    const start = await targetAt();
    const touchPoint = (point: { x: number; y: number }) => ({ x: point.x, y: point.y, id: 1, radiusX: 2, radiusY: 2, force: 1 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(start)] });

    let sawLocked = false;
    let bestOnTarget = 0;
    for (let i = 0; i < 80; i++) {
      const point = await targetAt();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(point)] });
      await page.waitForTimeout(20);
      const track = await page.evaluate(() => (window as any).__sky.view().drill);
      sawLocked ||= track.targets[0].locked;
      bestOnTarget = Math.max(bestOnTarget, Number.parseInt(track.hud.value, 10));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(sawLocked).toBe(true);
    expect(bestOnTarget).toBeGreaterThanOrEqual(70);
    const viewport = await page.evaluate(() => ({ scrollY, scale: window.visualViewport?.scale }));
    expect(viewport).toEqual({ scrollY: 0, scale: 1 });
    await cdp.detach();
  } finally {
    await context.close();
  }
});

test('long-press on the kiosk prevents the context menu', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1600, height: 900 } });
  try {
    const page = await context.newPage();
    await openKiosk(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 40, y: 40, id: 1, radiusX: 2, radiusY: 2, force: 1 }],
    });
    await page.waitForTimeout(800);
    const contextMenu = await page.evaluate(() => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      const allowed = document.querySelector('.kiosk')!.dispatchEvent(event);
      return { defaultPrevented: event.defaultPrevented, allowed };
    });
    expect(contextMenu).toEqual({ defaultPrevented: true, allowed: false });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } finally {
    await context.close();
  }
});