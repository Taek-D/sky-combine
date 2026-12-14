# AI-Powered Workflow Story

How AI and JetBrains tools were used to build Sky Combine. Entry for the "Best AI-Powered Workflow Story" bonus prize.

This file is written as the work happens. Each entry says which tool did the work, what was asked, what came back, and what the entrant changed or rejected.

## Phase 0: prototype outside JetBrains (2026-12-10)

Tool: an AI coding agent (Anthropic Claude, in the Aside desktop agent), directed by the entrant. No JetBrains tool was involved in this phase. Commits `951d3c8` to `66f0f39`.

| Step | What was asked | Result | Review notes |
|---|---|---|---|
| Rules check | Read the official rules, submission specifics and forum answers; list what disqualifies an entry | Rules table, category comparison | Chose Category 3: no GRID data licence risk, strengths in web apps |
| Design | A booth game that tests a useful gamer skill and survives a full event day | 4-drill combine, player card, offline second-screen board | Rejected a single aim trainer as too common |
| Engine | Pure TypeScript drills with an injected clock | `lib/engine/`, 21 unit tests | Clock injection is what made the sped-up soak test possible |
| Booth loop | Attract → play → card → tag → reset, idle timeouts | `components/Kiosk.tsx` | First Playwright run found a stray-click guard that swallowed the first click after page load; fixed |
| Test bot | A player bot that sends real pointer events | `e2e/bot.ts` | Bot re-used target IDs across drills and stopped clicking in the last drill; fixed by keying on drill + ID |
| Calibration | Make random clicking worth 0 on the Call drill | Score maps 50% right to 0 | First version gave random clicking about 500 points |

## Phase 1: WebStorm, JetBrains Air and Junie (2026-12-13)

Everything from commit `fd240b2` onward was done in WebStorm 2026.3.1 with JetBrains Air and Junie, on the hackathon's All Products Pack and JetBrains AI Ultimate codes.

Who did what, plainly:

- **Junie** (agent in Air, inside WebStorm) planned and wrote the code and tests for each task, and ran the checks in its own terminal inside the IDE.
- **The Aside agent** (the same Claude-based agent as Phase 0, now operating WebStorm for the entrant) wrote the prompts, answered Junie's permission requests, and reviewed every diff in the WebStorm diff viewer before committing. It did not edit Junie's code in these tasks.
- **The entrant** set the task list and the rules (English UI, no new dependencies, no paid features) and signs off before anything is pushed.

Setup notes: Air's model picker was set to Claude Opus 5.5 under JetBrains AI Ultimate; Junie's session log shows it also used other JetBrains AI models for some steps. `.junie/guidelines.md` (written in Phase 0) gave Junie the project rules. Junie's full plans are saved verbatim in [`.junie/plans/`](.junie/plans/).

How every task ran:

1. Prompt in Air, ending with "show the plan first".
2. Junie's `create_plan` step: goal, files it will touch, approach, tests, corner cases.
3. Junie implements test-first (it picked up a TDD skill installed on the machine), runs `npm test`, `npm run typecheck`, `npm run build`, then the related Playwright specs.
4. Diff review in WebStorm's diff viewer (Air's "code review" view), hunk by hunk.
5. Commit from the project folder, one commit per task.

### Task 2: attract-mode demo (commit `3836d76`, Junie time 51 min 56 s)

Prompt (excerpt; full text in the Junie transcript):

> Task 2 (Sky Combine, JetBrains phase): add an attract-mode demo to the kiosk. When nobody is playing, the attract screen should show a looping, muted preview of the four drills behind the title text ... Drive the preview with a seeded Session and a scripted "ghost" pointer so it is deterministic. Put the ghost logic in a pure module under lib/ (no DOM) ... The preview must never save runs, play sounds, write to IndexedDB, or send BroadcastChannel messages. It must stop immediately when a real player clicks ... stop the loop when the page is hidden, and show a single static frame when prefers-reduced-motion is set ... Please show your plan first, then implement, then run npm test.

Junie's plan: a pure `lib/attract-demo.ts` with a virtual-clock ghost, a separate animation loop in `Kiosk.tsx` that is cancelled synchronously on start, reduced-motion and hidden-page handling, Vitest for the ghost and three new Playwright tests ([full plan](.junie/plans/task-2-attract-demo.md)).

What happened: Junie wrote `lib/attract-demo.test.ts` first, then the module, wired the loop, and got `npm test` 23/23, typecheck, build and `npm run e2e` 10/10. It then asked to run `npx playwright screenshot` to look at the real page, decided the preview was too faint behind the title, raised the canvas opacity from 0.3 to 0.55, lightened the overlay, and re-ran e2e (10/10). Permission requests answered: `npx playwright screenshot` (allowed), removing its own temporary screenshots (allowed).

Diff review (8 hunks in `Kiosk.tsx`, plus new files): **accepted without changes.** Checked that the preview path never reaches `saveRun`, `sfx` or `notify`; that `startRun` stops the preview before creating the real Session; that the `seed` URL parameter is reused so tests stay deterministic. Noted, not changed: the ghost aims perfectly, which is fine because preview runs are never scored or saved.

### Task 3: "Today's best" records (commit `1aec351`, Junie time 32 min 43 s)

Prompt (excerpt):

> Give players a reason to come back. Besides the total-score top 10, the second-monitor board should show today's single best value per skill: fastest Reflex median, most Flick hits, best Track on-target %, best Call accuracy ... Old rows without raw stats must not crash anything ... Put the "pick today's best" logic in a pure function under lib/ with Vitest tests: ties go to the earlier run, hidden runs are excluded, a Reflex median of 0 never wins ... Player card: if this run set one of today's records, show one short line ... Verification: npm test, npm run typecheck, npm run build and only the related Playwright tests with --grep ... Show the plan first.

Junie's plan: store `raw` stats as an optional, non-indexed field (no Dexie schema bump), pure `lib/records.ts` (`recordValue`, `todaysBest`, `recordsHeldBy`), a TODAY'S BEST card on the board, a "New record today" line on the card, one two-run e2e test ([full plan](.junie/plans/task-3-todays-best.md)).

What happened: tests grew 1 → 3 → 5 in `records.test.ts` before the UI was touched; `npm test` 28/28, typecheck, build, and the new e2e test passed. Junie then tightened its own e2e assertion (all four record rows must show a tag and a value) and re-ran it.

Diff review: **accepted without changes.** Checked the Call accuracy formula against the raw counters the Call drill actually records (`hits`, `misses`, `falseAlarms`, `correctRejects`), that old rows without `raw` are skipped, and that the operator's hide flag is respected on both the board and the card.

### Tasks 4 and 5: unattended kiosk and touch screens (commit `1eb361c`, Junie time 29 min 37 s)

Sent as one prompt in two parts because both touch `Kiosk.tsx` and `globals.css`.

Prompt (excerpt):

> Part A, kiosk hardening: block the context menu (right-click and touch long-press) on the kiosk and the board pages ... Screen Wake Lock on the kiosk and the board: request it when the page is visible, re-request after visibilitychange, ignore failures silently ... the operator page gets a "Kiosk full screen" button. Browsers only allow full screen from a user gesture in the same window, so the button sends a BroadcastChannel message and the kiosk shows a small "Tap here to go full screen" overlay for 30 seconds ...
> Part B, touch screens: check what breaks with fingers: page scrolling or zoom while dragging, double-tap zoom, and the Track drill (no hover on touch) ... Add e2e/touch.spec.ts using a Playwright context with hasTouch ...

Junie's plan: an injectable `keepScreenAwake()` in `lib/wake-lock.ts` with unit tests, a `useBoothScreen()` hook used only by kiosk and board, a new `fullscreen-request` channel message, viewport and `touch-action` rules, and one engine-free fix for Track: on a non-mouse `pointerdown`, set the pointer position before the press so a finger that lands on the target counts ([full plan](.junie/plans/task-4-5-kiosk-touch.md)).

What happened: `npm test` 32/32, typecheck, build, `e2e/touch.spec.ts` 2/2, the two new `loop.spec.ts` tests 2/2, `git diff --check` clean. One permission request (a directory listing), allowed.

Diff review (12 files): **accepted without changes**, with four notes recorded rather than fixed:

- The board ignores the new `fullscreen-request` message (correct; it would otherwise trigger a needless refresh).
- `userScalable: false` on the kiosk and board stops accidental pinch zoom at the booth but also blocks zoom for low-vision visitors. Kept for the booth screens only; the operator page still zooms.
- The plan mentioned a short confirmation message on the operator page after pressing "Kiosk full screen"; the code does not show one. Minor, left as is.
- The touch spec keeps the kiosk awake with synthetic mouse moves between drills (the idle timer is 20 s divided by the test speed). The taps and drags that are actually asserted are real touch input.

Not tested: a physical touch monitor. Playwright's touch emulation is the only evidence so far.

### Task 2 follow-up: preview text behind the title (commit `ab18214`, Junie time 21 min 8 s)

Found after Task 7, while capturing new screenshots for the video: when the preview session was in its countdown phase, the canvas drew "GET READY", a big countdown digit and "Four drills. Under 90 seconds. Mouse only." right behind the attract title and the top-5 table. The Task 2 review had checked behaviour (no saves, no sound, clean first click) but not every frame of the preview, so it was missed. "Mouse only" had also become wrong after the touch work.

Prompt (excerpt):

> While the preview Session is in its countdown phase, drawSession draws "GET READY", the big countdown digit and "Four drills. Under 90 seconds. Mouse only." on the canvas. At 0.55 opacity these sit right behind the title ... Keep the preview to the drill phases only ... Real runs must look exactly as they do now. The countdown line says "Mouse only." but the game now supports touch ... take one screenshot of the built attract screen to confirm the text no longer overlaps. Show the plan first.

What happened: Junie first wrote a failing unit test ("starts on the first drill without countdown or intro phases"), found that the overlap came from the demo's session setup rather than from `drawSession`, and fixed it in one place ([plan](.junie/plans/task-2b-attract-text-fix.md)): the preview session now uses zero-length countdown and intro phases, so it starts on drill 0 and only ever shows drills. That also made the old reduced-motion pre-advance in `Kiosk.tsx` unnecessary, so it removed it. `npm test` 33/33, typecheck, build, `--grep "attract"` 5/5, then one screenshot of the built kiosk (it asked for permission to view the image file; allowed).

Diff review (5 files, +32 / -15): **accepted without changes.** Checked that only the preview passes `countdownMs: 0, introMs: 0` and real runs still use the defaults, and that the session loop handles zero-length phases inside one `update()` (it advances through up to 12 phase boundaries per call). Remaining polish, not fixed: during the Reflex part of the preview, the drill's own "WAIT FOR BLUE" text can still show between the drill tiles.

### Task 6: WebStorm debugger and test runner

Done by the Aside agent in WebStorm, no Junie.

- **Debugger**: breakpoint on `Session.update()` (`lib/engine/session.ts:81`, the line that advances the current drill each frame), started with Debug on the Vitest run configuration. Stepping frame by frame showed `now = 80`, `dt = 16` (one 60 fps frame), `phase = "countdown"`, `drillIndex = 0`. This is the same `update()` the kiosk's `requestAnimationFrame` loop calls, so the engine's frame step can be checked without a browser.
- **Vitest in the IDE test runner**: `engine.test.ts` 21/21, then all of `lib/` 32/32 (engine 15 ms, attract-demo 11 ms, wake-lock 5 ms, records 1 ms).
- **Playwright in the IDE test runner**: `e2e/touch.spec.ts` 2/2 in 51.6 s.

### Task 7: 500-run soak test

Run on 2026-12-13 after Tasks 2 to 5 were committed, from the command line against the production build (`SOAK_RUNS=500 SOAK_SPEED=20`, `e2e/soak.spec.ts`, 43.6 minutes). The kiosk window and the leaderboard window stayed open the whole time.

| | Phase 0 (300 runs, 2026-12-10) | After Phase 1 (500 runs, 2026-12-13) |
|---|---|---|
| Runs completed | 300 / 300 | 500 / 500 |
| Kiosk JS heap growth after warm-up | 0.02 MB | 0.21 MB (4.10 MB at run 50, 4.31 MB at run 500) |
| DOM node growth | 0 | 0 (142 nodes) |
| Event listener growth | 0 | 0 (332 at run 50 and at run 500) |
| Frame time p95 after the first load | 16.7 to 16.8 ms | 16.7 to 16.8 ms |
| Kiosk back on attract at the end | yes | yes |

Reading the numbers honestly: the heap now grows about 0.5 KB per saved run, on the kiosk and on the board alike. Both pages load the day's runs (now with raw drill stats) to work out TODAY'S BEST, so a slow rise with the number of saved rows is expected; DOM nodes and listeners did not grow at all. This is our reading of the data, not a heap-snapshot proof. At this rate a 2,000-player day adds under 1 MB. Two samples (runs 375 and 425) show a temporary +0.5 MB that is gone by the next sample, which looks like garbage collection timing. Full table: [`reports/soak-report.md`](reports/soak-report.md). The soak ran before the Task 2 follow-up commit below, which only changes the idle preview.

### Demo video update

The v1 video (2:05) had no JetBrains footage, so a v2 (2:37) was cut: the same game footage, plus a 35-second segment made from the WebStorm screenshots in this log (Junie prompt and result, the new attract preview and TODAY'S BEST board, diff review, Vitest runner, debugger) and an updated tests card (33 unit tests, 15 browser tests, 500-run soak). The local folder path visible in WebStorm is masked in every still. Same TTS voice as v1.

### Final check (2026-12-13, after all commits)

Full suite from the command line: Vitest 33/33, `tsc --noEmit` clean, Playwright `loop.spec.ts` 13/13 and `touch.spec.ts` 2/2.

## Phase 2: game feel, without JetBrains tools (2026-12-14)

### Task 8: hit effects, streaks, live score, drill verdicts, player-card reveal (commit `9fc3e00`)

Tool: the Aside agent (Anthropic Claude), editing files and running the checks from the command line. **WebStorm, Air and Junie were not used for this task.** The plan file [`.junie/plans/task-8-game-feel.md`](.junie/plans/task-8-game-feel.md) copies the layout of Junie's plans so the tasks read the same way, and says at the top that it is not a Junie plan.

Why: the entrant played a full run and wrote down what was missing. The screen was clean but flat: a hit had almost no feedback, the score was invisible until the card, a drill ended without a verdict, and the card just showed a number. Fixed rule for the task: do not touch the score formulas, the drill rules or the 84-second run, because the saved scores, the calibration and the demo video depend on them.

What changed (only how the game answers back):

- Every hit: a burst, an expanding ring and floating text (+30 and the time to hit on Flick, RIGHT on Call). Mistakes: red -15 MISS or WRONG CALL with a short screen shake; TOO LATE when a blue circle times out; GOOD HOLD for a red square left alone.
- Streaks on Flick and Call, shown in the top bar. The hit sound climbs one semitone per hit in a row (up to an octave) and every 5 in a row gets a shout-out and a short arpeggio.
- Reflex: a grade word under each reaction time (LIGHTNING under 200 ms, then SHARP, SOLID, OK, SLOW) with a pitch to match.
- Track: the target glows while you are on it, a ring fills over 1.5 s of unbroken lock, a soft tick sounds for every full second held.
- SCORE in the top bar, easing up as points come in.
- Between drills, inside the existing 2.2-second intro: the drill's score counts up, then a grade stamps in (ELITE, GREAT, GOOD, OK, WARMING UP) with a jingle. The run is still 83.8 s.
- Player card: the total counts up, the tier stamps in with "N more for <next tier>", and a new line gives a number to chase: "N points to take #1 today" (or "You're #1 today. The next player has to beat N.").
- With `prefers-reduced-motion`: no shake, no particles, no count-up; the text feedback stays. All new sounds go through the same synthesizer, so the operator's sound switch mutes them. No audio files, no third-party assets.

How it is built: the engine only gained display data (a per-drill flash sequence number, streak counters, Track lock time, a live point count for the HUD, and the last drill's result during the next intro). Each drill's score formula moved into one private `score()` that both `finish()` and the HUD use. Everything visual lives in `lib/fx.ts`, which reads the engine's view of the run and never touches the DOM. It allocates its pools once (160 particles, 14 text popups); particles are a function of their age, so there is no per-particle update.

One design decision worth noting: for Reflex and Call the score is a ratio (median time, share of right calls), so after one good click the HUD would jump to 1000. The live number for those two drills eases in over the first 3 clicks / 6 calls; for Track it is time on target out of the whole drill, so it only climbs. The saved score is unchanged in all cases.

Checks run (2026-12-14):

| Check | Result |
|---|---|
| Unit tests (`vitest run`) | 52/52 (33 before + 19 new: `lib/engine/feel.test.ts`, `lib/fx.test.ts`) |
| Saved scores unchanged | A scripted imperfect player (misses, jump starts, wrong calls) plays three seeded runs; per-drill scores and totals equal the numbers the same script got from the engine at `f2a4e2a` |
| `tsc --noEmit`, `next build`, `BASE_PATH=/sky-combine` build | clean |
| Playwright `loop.spec.ts` + `touch.spec.ts` | 15/15, then the 2 new card tests 2/2 (count-up ends on the real total, tier revealed, chase line; reduced motion shows the final total at once) |
| `pages.spec.ts` (sub-path build, service worker, offline) | 1/1 |
| Soak, 60 runs at 20x with the board open | 60/60, kiosk heap 4.28 MB at run 6 and 4.37 MB at run 60, DOM nodes 142 and listeners 333 at both ends, frame p95 16.7 to 16.8 ms. One sample (run 42) caught the result screen still on screen (308 nodes, 372 listeners); it was back to 142/333 at the next sample. Report: [`reports/soak-report-task8-60runs.md`](reports/soak-report-task8-60runs.md). The 500-run report from Task 7 was not re-run. |
| Frame time with 4x CPU throttling (headless Chromium, last 300 frames of Flick, Track and Call) | before: p95 16.7 ms in all three; after: p95 16.7 to 16.8 ms |
| Before/after screenshots | `e2e/feel-capture.spec.ts` (FEEL=1) captures the same moments of a run on two builds |

Not checked: a real low-end booth PC (the throttled headless run is a stand-in), and whether players find it more fun. That needs the playtests.

## What we learned

- Asking Junie for the plan first was the most useful habit. Each plan listed the corner cases (old rows without stats, a wake-lock request that resolves after unmount, a demo frame overwriting a real run) before any code existed, which made the diff review a check against a list instead of a read-through.
- Pure modules under `lib/` made every task testable. Junie followed that pattern from `.junie/guidelines.md` without being reminded in the prompt.
- Tests catch broken behaviour, not ugly frames. In Task 2 Junie looked at one screenshot and fixed a faint preview; a later capture still found countdown text behind the title, which every test had passed. The follow-up fix took one prompt, but only because someone looked at the real screen.
- A clean screen is not the same as a good game. Every test passed while a hit still felt like nothing; it took the entrant playing one run to see it.
- What AI did not replace: ten real players. The scoring thresholds are still a first calibration until real playtest data comes in.
