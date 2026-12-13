# Junie plan, Task 2

Copied verbatim from the Junie session state (session-261213-120151-sc5y, 2026-12-13) after Junie's create_plan step. The prompt that produced it is in AI_SHOWCASE.md.

## Goal
Show a deterministic, muted four-drill preview behind the attract screen without changing real runs or booth persistence.

## Touch points
- `lib/attract-demo.ts` and `lib/attract-demo.test.ts`: isolated seeded Session, virtual-clock ghost pointer, looping and deterministic behavior tests.
- `components/Kiosk.tsx`: render demo on the existing canvas with an independent animation lifecycle; cancel synchronously on start, pause while hidden, render one static frame for reduced motion; expose read-only demo state for booth tests.
- `app/globals.css`: allow the dimmed canvas to show behind readable attract content and respect reduced motion.
- `e2e/loop.spec.ts`: check the preview progresses without recording runs and the first click starts a clean countdown; cover motion and visibility lifecycle where feasible.

## Approach
- Reuse `Session` and `drawSession`; feed the ghost deterministic, fixed virtual time steps and valid drill-specific pointer actions, then reset the seeded session at the end of each cycle.
- Keep demo state separate from `sessionRef`, `playSounds`, `finishRun`, IndexedDB and messaging. Preserve the existing player-start and reset guard behavior.
- Use the existing canvas and viewport; handle resize, visibility and preference changes with effect cleanup and immediate cancellation on accepted starts.

## Tests
- Add Vitest coverage for deterministic progression, all four drills, looping and ghost actions.
- Extend Playwright booth coverage for demo progression, no run saves and fresh first-click state; test reduced-motion and hidden-page lifecycle as practical.
- Run `npm test`, `npm run build`, and `npm run e2e` as required by the project guidelines.

## Corner cases & risks
- Avoid advancing the demo while hidden or catching up after visibility changes; avoid a stale demo frame overwriting a real run.
- Static reduced-motion frame must remain visible after resize and preference changes, without scheduling animation.
