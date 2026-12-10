import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { installBot } from './bot';
import { playOneRun } from './helpers';

/**
 * Booth soak test: one kiosk window and one leaderboard window, many players in a row.
 * Checks that memory, DOM size and event listeners stay flat and frames stay smooth.
 *
 *   SOAK_RUNS=500 SOAK_SPEED=10 npx playwright test e2e/soak.spec.ts
 *
 * Writes reports/soak-report.md and reports/soak-report.json.
 */
const RUNS = Number(process.env.SOAK_RUNS || 60);
const SPEED = Number(process.env.SOAK_SPEED || 10);
const SAMPLE_EVERY = Math.max(1, Math.floor(RUNS / 20));

interface Sample {
  run: number;
  heapMB: number;
  nodes: number;
  listeners: number;
  boardHeapMB: number;
  frameP95: number;
  frameMax: number;
  elapsedS: number;
}

function p95(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

test(`soak: ${RUNS} players back to back`, async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'uses Chrome DevTools Protocol for memory counters');
  test.setTimeout(RUNS * 30_000 + 120_000);

  await page.addInitScript(installBot);
  await page.goto(`/?speed=${SPEED}&seed=2026`);
  await page.waitForFunction(() => !!(window as any).__bot);
  const board = await context.newPage();
  await board.goto('/board/');

  const cdp = await context.newCDPSession(page);
  const cdpBoard = await context.newCDPSession(board);
  await cdp.send('HeapProfiler.enable');
  await cdpBoard.send('HeapProfiler.enable');

  const measure = async (run: number, t0: number): Promise<Sample> => {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdpBoard.send('HeapProfiler.collectGarbage');
    const heap = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
    const boardHeap = (await cdpBoard.send('Runtime.getHeapUsage')) as { usedSize: number };
    const dom = (await cdp.send('Memory.getDOMCounters')) as { nodes: number; jsEventListeners: number };
    const frames: number[] = await page.evaluate(() => (window as any).__bot.frames());
    return {
      run,
      heapMB: +(heap.usedSize / 1048576).toFixed(2),
      nodes: dom.nodes,
      listeners: dom.jsEventListeners,
      boardHeapMB: +(boardHeap.usedSize / 1048576).toFixed(2),
      frameP95: +p95(frames).toFixed(1),
      frameMax: +Math.max(0, ...frames).toFixed(1),
      elapsedS: Math.round((Date.now() - t0) / 1000),
    };
  };

  const t0 = Date.now();
  const samples: Sample[] = [await measure(0, t0)];
  const tags = ['ACE', 'KAI', 'JIN', 'MAX', 'ZOE', 'LEO', 'SKY', 'C9F', 'AIR', 'JUN'];
  for (let i = 1; i <= RUNS; i++) {
    const skill = 0.3 + ((i * 37) % 70) / 100; // 0.30 .. 0.99, varied but repeatable
    await playOneRun(page, { skill, tag: tags[i % tags.length], skipTag: i % 7 === 0 });
    if (i % SAMPLE_EVERY === 0 || i === RUNS) {
      const s = await measure(i, t0);
      samples.push(s);
      console.log(`run ${i}: heap ${s.heapMB} MB, nodes ${s.nodes}, listeners ${s.listeners}, frame p95 ${s.frameP95} ms`);
      await writeReport(samples, i, 'in progress'); // keep partial results if the run is interrupted
    }
  }

  // the board saw every run
  await expect(board.getByTestId('count-today')).toHaveText(String(RUNS), { timeout: 20_000 });
  const finalScreen = await page.evaluate(() => (window as any).__sky.screen());
  const r = await writeReport(samples, RUNS, finalScreen);
  expect(finalScreen).toBe('attract');
  expect(r.heapGrowthMB).toBeLessThan(8);
  expect(r.listenerGrowth).toBeLessThan(50);
  expect(r.nodeGrowth).toBeLessThan(500);
});

async function writeReport(samples: Sample[], done: number, finalScreen: string) {
  const warm = samples[Math.min(2, samples.length - 1)];
  const last = samples[samples.length - 1];
  const heapGrowthMB = +(last.heapMB - warm.heapMB).toFixed(2);
  const nodeGrowth = last.nodes - warm.nodes;
  const listenerGrowth = last.listeners - warm.listeners;
  const worstFrameP95ms = Math.max(...samples.map((s) => s.frameP95));
  const complete = done === RUNS && finalScreen !== 'in progress';
  const report = {
    date: new Date().toISOString(),
    planned: RUNS,
    runs: done,
    complete,
    speed: SPEED,
    note: `Each run is the full 4-drill session played at ${SPEED}x speed by an in-page bot that sends real pointer events to the canvas. A leaderboard window stays open the whole time.`,
    heapGrowthMB,
    nodeGrowth,
    listenerGrowth,
    worstFrameP95ms,
    finalScreen,
    samples,
  };
  const dir = path.resolve('reports');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'soak-report.json'), JSON.stringify(report, null, 2));
  const rows = samples
    .map((s) => `| ${s.run} | ${s.heapMB} | ${s.boardHeapMB} | ${s.nodes} | ${s.listeners} | ${s.frameP95} | ${s.frameMax} | ${s.elapsedS} |`)
    .join('\n');
  await writeFile(
    path.join(dir, 'soak-report.md'),
    `# Soak test report\n\n${report.note}\n\n- Date: ${report.date}\n- Runs completed: ${done} of ${RUNS} planned${complete ? '' : ' (in progress or interrupted)'} at ${SPEED}x speed\n- Kiosk JS heap growth after warm-up: ${heapGrowthMB} MB\n- DOM node growth: ${nodeGrowth}\n- Event listener growth: ${listenerGrowth}\n- Worst frame-time p95: ${worstFrameP95ms} ms\n- Kiosk back on attract screen at the end: ${complete ? (finalScreen === 'attract' ? 'yes' : 'no') : 'n/a'}\n\n| run | kiosk heap MB | board heap MB | DOM nodes | JS listeners | frame p95 ms | frame max ms | elapsed s |\n|---|---|---|---|---|---|---|---|\n${rows}\n`,
  );
  return report;
}