# AI-Powered Workflow Story

How AI and JetBrains tools were used to build Sky Combine. Entry for the "Best AI-Powered Workflow Story" bonus prize.

This file is written as the work happens. Each entry says which tool did the work, what was asked, what came back, and what the entrant changed or rejected.

## Phase 0: prototype outside JetBrains (2026-12-10)

Tool: an AI coding agent (Anthropic Claude, in the Aside desktop agent), directed by the entrant. No JetBrains tool was involved in this phase.

| Step | What was asked | Result | Review notes |
|---|---|---|---|
| Rules check | Read the official rules, submission specifics and forum answers; list what disqualifies an entry | Rules table, category comparison | Chose Category 3: no GRID data licence risk, strengths in web apps |
| Design | A booth game that tests a useful gamer skill and survives a full event day | 4-drill combine, player card, offline second-screen board | Rejected a single aim trainer as too common |
| Engine | Pure TypeScript drills with an injected clock | `lib/engine/`, 21 unit tests | Clock injection is what made the sped-up soak test possible |
| Booth loop | Attract → play → card → tag → reset, idle timeouts | `components/Kiosk.tsx` | First Playwright run found a stray-click guard that swallowed the first click after page load; fixed |
| Test bot | A player bot that sends real pointer events | `e2e/bot.ts` | Bot re-used target IDs across drills and stopped clicking in the last drill; fixed by keying on drill + ID |
| Calibration | Make random clicking worth 0 on the Call drill | Score maps 50% right to 0 | First version gave random clicking about 500 points |

## Phase 1: WebStorm, JetBrains Air and Junie

To be filled in from the first WebStorm session. For each task:

- Task and the exact prompt given to Junie (through Air in WebStorm)
- Plan Junie proposed
- Diff reviewed in the IDE: accepted / changed / rejected, and why
- Tests run from WebStorm and their result
- Time it took

## What we learned

To be written at the end.
