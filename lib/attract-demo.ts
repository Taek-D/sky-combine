import { DEFAULT_CONFIG, Session } from './engine/session';
import { DRILL_ORDER, VH, VW, type SessionView, type Vec } from './engine/types';

export const ATTRACT_DEMO_SEED = 0x534b5943;
export const ATTRACT_DEMO_LENGTH_MS = DRILL_ORDER.length * DEFAULT_CONFIG.drillMs;

export class AttractDemo {
  private session: Session;
  private elapsedMs = 0;
  private pointer: Vec = { x: VW / 2, y: VH / 2 };
  private nextClickAt = 0;
  private reflexGoAt: number | null = null;

  constructor(private readonly seed = ATTRACT_DEMO_SEED) {
    this.session = this.createSession();
  }

  get now() {
    return this.elapsedMs;
  }

  get view(): SessionView {
    return this.session.view(this.elapsedMs);
  }

  tick(deltaMs: number): SessionView {
    if (this.session.isDone()) this.reset();

    this.elapsedMs += Math.max(0, Math.min(Number.isFinite(deltaMs) ? deltaMs : 0, 250));
    this.session.update(this.elapsedMs);
    if (this.session.isDone()) {
      this.reset();
      return this.view;
    }

    this.scriptGhost(this.session.view(this.elapsedMs));
    return this.view;
  }

  private createSession() {
    const session = new Session({ seed: this.seed, countdownMs: 0, introMs: 0 });
    session.start(0);
    session.update(0);
    return session;
  }

  private reset() {
    this.session = this.createSession();
    this.elapsedMs = 0;
    this.pointer = { x: VW / 2, y: VH / 2 };
    this.nextClickAt = 0;
    this.reflexGoAt = null;
  }

  private scriptGhost(view: SessionView) {
    const now = this.elapsedMs;
    const drill = view.drill;

    if (view.phase === 'drill' && drill) {
      if (view.drillId === 'reflex') {
        if (drill.reflex?.state === 'go') {
          this.reflexGoAt ??= now;
          if (now - this.reflexGoAt >= 180) {
            this.session.pointerDown(this.pointer, now);
            this.reflexGoAt = null;
          }
        } else {
          this.reflexGoAt = null;
        }
      } else if (view.drillId === 'flick') {
        const target = drill.targets[0];
        if (target) {
          this.pointer = { x: target.x, y: target.y };
          if (now >= this.nextClickAt) {
            this.session.pointerDown(this.pointer, now);
            this.nextClickAt = now + 360;
          }
        }
      } else if (view.drillId === 'track') {
        const target = drill.targets[0];
        if (target) this.pointer = { x: target.x, y: target.y };
      } else {
        const target = drill.targets[drill.targets.length - 1];
        if (target) {
          this.pointer = { x: target.x, y: target.y };
          if (target.kind === 'go' && now >= this.nextClickAt) {
            this.session.pointerDown(this.pointer, now);
            this.nextClickAt = now + 180;
          }
        }
      }
    } else {
      this.reflexGoAt = null;
    }

    this.session.pointerMove(this.pointer, now);
  }
}