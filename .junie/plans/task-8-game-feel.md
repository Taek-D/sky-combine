# Plan, Task 8: game feel ("juice") and a reason to play again

**Not a Junie plan.** This file follows the same layout as the Junie plans in this folder so the tasks read the same way, but it was written by the Aside agent (Anthropic Claude), and the code for this task was written and tested from the command line. WebStorm, Air and Junie were not used for Task 8. (Tasks 6 and 7 in AI_SHOWCASE.md are the debugger/test-runner check and the 500-run soak, so this is Task 8.)

## Goal
A hit should feel like a hit. Playtest note from the entrant: the screen is clean but flat; hits have no feedback, the player cannot see their score climb, a drill ends without a verdict, and the card just shows a number. Fix that without touching the score formulas, the drill rules or the 84 s run length (the saved scores, the calibration and the demo video depend on them).

## Touch points
- lib/engine/types.ts: Flash gets `seq` (per-drill counter), `streak` and optional `ms`; new Flash kind `expired` (a blue Call circle that timed out; it was already counted as a miss, it just had no flash). DrillView gets `streak`, `bestStreak`, `live`, and `lockMs` for Track. SessionView gets `banked`, `live` and `lastScore`.
- lib/engine/drills.ts: each drill's score formula moves into a private `score()` that `finish()` calls, so the HUD and the saved score cannot drift apart. `live()` for the HUD: Flick = the score formula, Track = time on target out of the whole drill (climbs from 0 to the final score), Reflex and Call = the score formula eased in over the first 3 clicks / 6 calls (one click says nothing). Streaks: Flick hits in a row; Call right clicks plus good holds in a row. Track `lockMs` = unbroken time on target. Display only.
- lib/engine/session.ts: keep the running total of finished drills and the last drill's DrillScore until the next drill starts.
- lib/feel.ts (new, pure): grade words for a Reflex click and a finished drill, streak milestones every 5, hit pitch (one semitone per hit in a row, capped at an octave), next tier, the "N points to take #1 today" line.
- lib/fx.ts (new, no DOM): effects layer driven only by SessionView. Fixed pools (160 particles, 14 text popups) allocated once; particles are stateless after spawn. Reads new flashes by `seq`, Reflex state changes and Track lock changes; produces bursts, rings, floating text (+30 / -15 MISS / RIGHT / WRONG CALL / GOOD HOLD / TOO LATE / "10 IN A ROW"), short screen shake on mistakes, an eased HUD score, and the drill-result banner. Sounds go out through a callback, so the kiosk decides what plays.
- lib/render.ts: SCORE in the HUD (pops when it goes up), STREAK badge, Reflex grade word (LIGHTNING / SHARP / SOLID / OK / SLOW) under the reaction time, Track glow and a lock ring that fills over 1.5 s, effects drawn on top, banner during the intro. `drawSession` takes the effects layer as an optional last argument, so callers without it look as before.
- lib/palette.ts (new): the canvas colors, moved out of render.ts so fx.ts can use them without a circular import.
- lib/sound.ts: new synthesized sounds (rising hit, streak arpeggio, hold, late, lock, lock tick, drill-grade jingle, tier reveal, count tick). Same `tone()` path, so the operator's sound switch still mutes all of them.
- components/Kiosk.tsx: one effects layer for the run (with sound) and one for the attract preview (muted), reset on every start and every return to attract. Hit and miss sounds move from `onPointerDown` to the effects layer (next frame). Reduced motion is read from `matchMedia` and kept in sync. After saving, look up the best other score today for the chase line.
- components/ScoreReveal.tsx (new): total counts up over 1.2 s, then the tier stamps in with the points to the next tier. The real total is in a visually hidden element from the first frame (`data-testid="total"`), for screen readers and tests.
- components/Radar.tsx, app/globals.css: radar grows in, drill rows slide in one by one, tier badge colors, chase line; all off under `prefers-reduced-motion`.

## Tests
- lib/engine/feel.test.ts: a deterministic scripted player (misses, jump starts, wrong calls) plays three seeded runs; the per-drill scores and totals must equal the numbers the same script got from the engine at commit f2a4e2a (computed before any engine change). Run length still 83.8 s. Live points: Flick equals the formula at every step; Track never goes down and ends at the score; Reflex and Call ease in and then match; session `live = banked + drill.live`; the last drill's score is there during the next intro and the final total equals `banked`. Streak counting and resets for Flick and Call, flash `seq` strictly increasing, Track `lockMs` reset.
- lib/fx.test.ts: grade, pitch, next-tier and chase-line helpers; one sound per new flash even when the same flash is seen on later frames; flash counting restarts in a new drill; the grade jingle plays once per drill change; pools never exceed their limits and everything expires; reduced motion gives no particles and no shake but keeps the text; the HUD score eases up without overshooting and drops at once.
- e2e/loop.spec.ts: the card counts up and ends on the real total, the tier gets revealed, a second player sees "to take #1 today"; with reduced motion the total is final on the first frame.
- e2e/feel-capture.spec.ts (manual, FEEL=1): screenshots of the same moments of a run (one per drill, the transition, the card) for a before/after comparison, optional 1x video.
- Then: typecheck, unit tests, build, `BASE_PATH=/sky-combine` build with pages.spec, loop + touch specs, a short soak.

## Corner cases & risks
- Saved scores must not change: covered by the reference-number test, and `finish()` still produces every saved field.
- Flashes are dropped after 450 ms and several can arrive in one frame: the effects layer keys on `seq`, not on array length.
- Reflex and Call live scores would jump to 1000 after one good click: eased in over the first attempts; the saved score is untouched.
- Track lock sound could chatter when the cursor sits on the edge: at most one lock sound per 220 ms.
- Attract preview: zero-length intros, never shows the banner; its effects layer has no sound hook.
- Booth day memory: pools are fixed size and reused; `reset()` on every start and every return to attract. Checked with the soak spec.
- Low-end PCs: no canvas shadows or filters; particles are small squares; at most 160 live.
- The count-up uses real time, not `?speed=`, so tests read the hidden real total instead of the animated one.
