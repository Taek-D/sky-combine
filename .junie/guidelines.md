# Project guidelines for Junie

(Written in Phase 0, before the first Junie session, so the agent starts with the project rules.)

## What this project is
Sky Combine: an 84-second, mouse-only skill test for an esports event booth. Kiosk at `/`, second-monitor leaderboard at `/board/`, staff page at `/operator/`. Must work offline after the first load.

## Rules
- Keep `lib/engine/` free of DOM and React code. Time is always passed in as a number (virtual clock).
- Every engine change needs a Vitest test in `lib/engine/*.test.ts`.
- Booth behaviour (reset, idle timeout, board updates, offline) is covered by `e2e/loop.spec.ts`. Run it after UI changes.
- No network calls at runtime. No third-party game names, art or sounds. No Riot Games content.
- Graphics are drawn in code; sounds are synthesized in `lib/sound.ts`.
- English UI text, short and plain.

## Commands
- `npm test` unit tests
- `npm run build` static export + service worker
- `npm run e2e` Playwright booth tests (serves `out/` on port 4174)
- `SOAK_RUNS=100 npm run soak` long run
