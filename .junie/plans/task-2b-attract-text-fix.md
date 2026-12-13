# Junie plan, Task 2 follow-up

Copied verbatim from the Junie session state (session-261213-120151-sc5y, 2026-12-13) after Junie's create_plan step. The prompt that produced it is in AI_SHOWCASE.md.

## Goal
The attract preview only ever shows drill phases (no GET READY/countdown/intro text behind the title). Real runs look the same as before, except the countdown line now says "Mouse or touch."

## Touch points
- lib/attract-demo.ts: createSession uses `new Session({ seed, countdownMs: 0, introMs: 0 })`, then `start(0)` and `update(0)`, so the session is already in drill 1 at t=0. Between drills, zero-length intros are skipped inside Session.update's advance loop. Export ATTRACT_DEMO_LENGTH_MS = DRILL_ORDER.length * DEFAULT_CONFIG.drillMs. The engine stays unchanged.
- components/Kiosk.tsx: remove the reduced-motion pre-tick to firstDrillAt (demo starts in drill now) and drop the unused DEFAULT_CONFIG import. Static frame = first drill start, same as before.
- lib/render.ts:223: "Mouse only." -> "Mouse or touch." No drawSession option needed.

## Tests
- lib/attract-demo.test.ts: initial view is phase drill / drillIndex 0; over a full cycle (ATTRACT_DEMO_LENGTH_MS / 16 frames) every frame is phase 'drill' (never countdown/intro); all four drills plus ghost actions still happen; after the full cycle it loops back to drill 0 (phase drill). The determinism test is kept.
- e2e/loop.spec.ts attract test: sample demo phase across rAF frames for ~1s right after load and assert that all samples are 'drill'; the first click still gives a countdown with drillIndex 0. The reduced-motion test is unchanged (expects drill).
- Run npm test, npm run typecheck, npm run build, npx playwright test --grep "attract", then take one screenshot of the built attract screen (serve out/ via scripts/serve.mjs, Playwright screenshot into the scratch dir) and inspect it.

## Corner cases & risks
- Zero-length phases: Session.update loops advances (guard 12) and needs only 2 per boundary. view() for a 0-length phase is never shown because update(0) runs in createSession and after each reset.
- Track/flick ghost logic is unaffected; the drill timer bar still shows.
