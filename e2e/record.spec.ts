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


/**
 * Logs every sound the game makes (oscillators, gains, their automation and wiring, with wall-clock
 * times) so the exact same sounds can be re-rendered offline for the video soundtrack.
 * Recorded video has no audio track, and the game's sounds are synthesized, so this is lossless.
 */
function audioLog() {
  const log: any[] = ((window as any).__sfxLog = []);
  const P = AudioContext.prototype as any;
  let nid = 0;
  let ctx: AudioContext | null = null;
  const ids = new WeakMap<object, number>();
  const owner = new WeakMap<object, [number, string]>();
  const wall = (t: number) => (ctx ? Date.now() + (t - ctx.currentTime) * 1000 : Date.now());
  const cOsc = P.createOscillator;
  const cGain = P.createGain;
  P.createOscillator = function (this: AudioContext) {
    ctx = this;
    const o = cOsc.call(this);
    const id = ++nid;
    ids.set(o, id);
    owner.set(o.frequency, [id, 'f']);
    log.push({ k: 'osc', id });
    return o;
  };
  P.createGain = function (this: AudioContext) {
    ctx = this;
    const g = cGain.call(this);
    const id = ++nid;
    ids.set(g, id);
    owner.set(g.gain, [id, 'g']);
    log.push({ k: 'gain', id });
    return g;
  };
  const AP = AudioParam.prototype as any;
  for (const m of ['setValueAtTime', 'exponentialRampToValueAtTime', 'linearRampToValueAtTime']) {
    const orig = AP[m];
    AP[m] = function (this: AudioParam, v: number, t: number) {
      const o = owner.get(this);
      if (o) log.push({ k: m, id: o[0], p: o[1], v, w: wall(t) });
      return orig.call(this, v, t);
    };
  }
  const conn = AudioNode.prototype.connect as any;
  (AudioNode.prototype as any).connect = function (this: AudioNode, dst: any, ...rest: any[]) {
    const a = ids.get(this);
    if (a) log.push({ k: 'con', a, b: dst instanceof AudioDestinationNode ? 0 : ids.get(dst) ?? -1 });
    return conn.call(this, dst, ...rest);
  };
  const OP = OscillatorNode.prototype as any;
  const ost = OP.start;
  const osp = OP.stop;
  OP.start = function (this: OscillatorNode, t = 0) {
    log.push({ k: 'start', id: ids.get(this), type: this.type, w: wall(t || (ctx ? ctx.currentTime : 0)) });
    return ost.call(this, t);
  };
  OP.stop = function (this: OscillatorNode, t = 0) {
    log.push({ k: 'stop', id: ids.get(this), w: wall(t || (ctx ? ctx.currentTime : 0)) });
    return osp.call(this, t);
  };
}

/** Takes the page's sound log; times become seconds of kiosk video time. Prefixes ids so logs can be merged. */
async function takeLog(page: Page, t0: number, prefix: string): Promise<any[]> {
  const log: any[] = await page.evaluate(() => (window as any).__sfxLog || []);
  return log.map((e) => ({
    ...e,
    id: e.id === undefined ? undefined : `${prefix}${e.id}`,
    a: e.a === undefined ? undefined : `${prefix}${e.a}`,
    b: e.b === undefined ? undefined : e.b === 0 ? 0 : `${prefix}${e.b}`,
    s: e.w === undefined ? undefined : (e.w - t0) / 1000,
  }));
}

/** Re-renders a merged sound log with OfflineAudioContext and writes a 48 kHz stereo WAV. */
async function renderLog(page: Page, log: any[], seconds: number, file: string) {
  const b64: string = await page.evaluate(
    async ({ log, seconds }) => {
      const sr = 48000;
      const oc = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
      const nodes = new Map<string, any>();
      for (const e of log) {
        if (e.k === 'osc') nodes.set(e.id, oc.createOscillator());
        else if (e.k === 'gain') nodes.set(e.id, oc.createGain());
      }
      const t = (s: number) => Math.max(0, s);
      for (const e of log) {
        const n = nodes.get(e.id);
        if (e.k === 'con') {
          const a = nodes.get(e.a);
          const b = e.b === 0 ? oc.destination : nodes.get(e.b);
          if (a && b) a.connect(b);
        } else if (e.k === 'setValueAtTime' || e.k === 'exponentialRampToValueAtTime' || e.k === 'linearRampToValueAtTime') {
          if (!n) continue;
          const p = e.p === 'f' ? n.frequency : n.gain;
          p[e.k](e.v, t(e.s));
        } else if (e.k === 'start' && n) {
          n.type = e.type;
          n.start(t(e.s));
        } else if (e.k === 'stop' && n) {
          n.stop(t(e.s));
        }
      }
      const buf = await oc.startRendering();
      const ch = [buf.getChannelData(0), buf.getChannelData(1)];
      const len = buf.length;
      const out = new DataView(new ArrayBuffer(44 + len * 4));
      const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); out.setUint32(4, 36 + len * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
      out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
      out.setUint32(24, sr, true); out.setUint32(28, sr * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
      w(36, 'data'); out.setUint32(40, len * 4, true);
      for (let i = 0; i < len; i++)
        for (let c = 0; c < 2; c++) out.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, ch[c][i])) * 32767, true);
      const blob = new Blob([out.buffer], { type: 'audio/wav' });
      const url: string = await new Promise((done) => {
        const fr = new FileReader();
        fr.onload = () => done(fr.result as string);
        fr.readAsDataURL(blob);
      });
      return url.slice(url.indexOf(',') + 1);
    },
    { log, seconds },
  );
  await writeFile(path.join(OUT, file), Buffer.from(b64, 'base64'));
}

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } });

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
  await kiosk.addInitScript(audioLog);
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

  const sounds = await takeLog(kiosk, tKiosk, 'a');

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
  sounds.push(...(await takeLog(kiosk, tKiosk, 'b')));
  const kioskSeconds = at() + 2;
  await ctx.setOffline(false);

  const files = {
    kiosk: await kiosk.video()!.path(),
    board: await board.video()!.path(),
  };
  const opVideo = op.video()?.path();
  const renderPage = await ctx.newPage();
  await renderLog(renderPage, sounds, kioskSeconds, 'kiosk-sound.wav');
  await writeFile(path.join(OUT, 'kiosk-sound-log.json'), JSON.stringify(sounds));
  await ctx.close();
  await writeFile(path.join(OUT, 'marks.json'), JSON.stringify({ marks, files, op: await opVideo, sound: 'kiosk-sound.wav (starts at kiosk video time 0)' }, null, 2));
});
