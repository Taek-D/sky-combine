# Junie plan, Task 3

Copied verbatim from the Junie session state (session-261213-120151-sc5y, 2026-12-13) after Junie's create_plan step. The prompt that produced it is in AI_SHOWCASE.md.

## Goal
The board shows a live "TODAY'S BEST" card (best value per skill + tag, hidden runs excluded), and the player card shows "New record today: ..." when the run holds a record.

## Touch points
- lib/store/db.ts: RunRecord gets optional `raw?: Partial<Record<DrillId, Record<string, number>>>`; saveRun stores result.drills[id].raw. No Dexie schema bump (field is not indexed); old rows simply have no raw.
- lib/records.ts (new, pure; no Dexie/DOM): 
  - `recordValue(id, raw)` → number | null. reflex = raw.medianMs (only if > 0); flick = raw.hits (> 0); track = raw.onTargetPct (> 0); call = right calls / decided ((hits + correctRejects) / (hits + misses + falseAlarms + correctRejects), only if decided > 0). Missing or non-finite values → null.
  - `todaysBest(runs)` → Partial<Record<DrillId, DayRecord{drill, runId, tag, value, text}>>. Skips hidden runs and runs without raw. Lower is better for reflex, higher for the rest. On a tie the earlier createdAt wins, then the lower id.
  - `recordsHeldBy(runId, best)` → DrillId[]; `RECORD_TEXT` gives labels (FASTEST REFLEX / MOST FLICK HITS / BEST TRACK / BEST CALLS) and short phrases ("fastest reflex", etc.), plus value formatting ("231 ms", "24 hits", "87%", "92%").
- lib/records.test.ts: Vitest tests.
- components/Board.tsx: refresh() already loads visibleRunsForDay → compute todaysBest(all) and set state. Add a side-card `data-testid="today-best"` with eyebrow "TODAY'S BEST" and one row per drill (label, value, tag), or "—" when empty. It updates live through the existing listen/refresh path (covers run-saved, tag rename via run-updated, hide via run-updated, cleared).
- components/Kiosk.tsx finishRun: after saveRun, load visibleRunsForDay(rec.day) → recordsHeldBy(rec.id, todaysBest(rows)) → state `records`. Render `<p className="new-record" data-testid="new-record">New record today: fastest reflex, ...</p>` under the standing line, and reset it in backToAttract.
- app/globals.css: small .best-list / .new-record styles using the existing variables.
- e2e/loop.spec.ts: new test "today's best card shows records after two runs".

## Approach
- Write the pure module test-first (records.test.ts), then wire up db, Board, Kiosk and CSS.
- The engine stays unchanged (no engine-test requirement is triggered).

## Tests
- Vitest records.test.ts: picks the best per skill (reflex lowest, others highest); a tie goes to the earlier run; hidden runs are excluded; reflex median 0 never wins (even if it's the only run → no reflex record); rows without raw / with partial raw are skipped without throwing; call accuracy is computed from raw counts; recordsHeldBy returns the held drills.
- e2e (open the board page first): run 1 with bot skill 0.9 and skipTag → on the result screen, expect new-record to contain "New record today"; enter tag AAA with the letters + save. Run 2 via playOneRun with tag BBB, skill 0.2. The board's today-best card contains "TODAY'S BEST", has 4 rows, each row shows AAA or BBB, and AAA appears.
- Commands: npm test, npm run typecheck, npm run build, then npx playwright test --grep "today's best" (as the e2e script does).

## Corner cases & risks
- Old rows without raw, or raw missing a key → recordValue returns null → skipped.
- The first player of the day holds every record → the line lists all of them (still one short line).
- Hidden runs: excluded by both the query and the pure function. Tag rename updates the board through run-updated.
- Bot randomness in e2e → assert tags in {AAA, BBB} instead of exact winners per skill.
