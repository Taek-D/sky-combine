# Sky Combine

**A 90-second esports combine for event booths.** Four short skill drills, one player card, and a live leaderboard on a second screen. Runs fully offline after the first load.

Built for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026, Category 3 (Event Mini Game).

> Fan-made project. Not affiliated with or endorsed by Cloud9 or JetBrains.

**Live demo:** https://taek-d.github.io/sky-combine/ (kiosk) · [https://taek-d.github.io/sky-combine/board/](https://taek-d.github.io/sky-combine/board/) (leaderboard) · [https://taek-d.github.io/sky-combine/operator/](https://taek-d.github.io/sky-combine/operator/) (operator, default PIN `0000`). Open the board in a second window to see it update. Scores stay in your browser.

## What a fan does

1. Sees a muted preview of the four drills playing behind the title, then clicks anywhere (or taps, on a touch monitor).
2. Plays four drills, about 18 seconds each, with a mouse or a finger:
   - **Reflex**: click the moment the panel turns blue (reaction time).
   - **Flick**: click targets that jump around and shrink (aim speed and accuracy).
   - **Track**: keep the cursor on a moving target, no clicking (tracking).
   - **Call**: click blue circles, hold fire on red squares (decision making, go/no-go).
3. Gets a player card: total score (0 to 4000), a skill radar, a tier and a play style (Entry, Marksman, Anchor, Shotcaller or Flex), plus their rank and percentile for the day, and a "New record today" line if they beat one of the day's skill records.
4. Picks a 3-letter tag with the mouse. The kiosk resets for the next person.

The whole run is 84 seconds from the first click to the card.

## What booth staff get

| Need at a booth | How Sky Combine handles it |
|---|---|
| Keep the line moving | Fixed run length (84 s). Result screen times out after 25 s. |
| No staff needed between players | Attract → play → card → tag → attract, all automatic. A run with no input for 20 s is dropped and the kiosk resets. |
| Unreliable venue Wi-Fi | Static build + service worker. Scores live in IndexedDB on the machine. No server, no account. |
| A big screen that draws a crowd | `/board/` is a leaderboard made for a second monitor. It updates the moment a player saves, through `BroadcastChannel` (same machine, no network). A TODAY'S BEST card shows the day's fastest reflex, most flick hits, best tracking and best calls, so people come back to beat one number. |
| Nobody at the kiosk | The attract screen plays a muted, seeded preview of the drills (one still frame with reduced motion; paused when the tab is hidden). |
| A machine left alone all day | Kiosk and board block the right-click and long-press menu, text selection and image drag, and hold a Screen Wake Lock so the display does not sleep. The operator page has a "Kiosk full screen" button that puts a 30-second "Tap here to go full screen" prompt on the kiosk. |
| Touch monitors | Pointer events plus `touch-action` rules: no page scroll, pinch or double-tap zoom on the kiosk and board, and a finger drag works in the Track drill. Tested with Playwright touch emulation, not yet on a physical touch screen. Pinch zoom is disabled on the booth screens only; the operator page zooms normally. |
| Something to reset at the end of the day | `/operator/` (PIN): event name, sound on/off, hide a tag, clear today, export all runs to CSV. |
| Inappropriate tags | Short blocklist on save, and the operator can hide any row. |
| Hours of use | Soak test: hundreds of runs back to back, memory and listeners stay flat (see below). |

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm run build        # static export to out/ + offline service worker
npm start            # serves out/ on http://localhost:3000
```

Booth setup on one PC with two monitors:

1. Open `http://localhost:3000/` on the player screen, press F11 for full screen (or press "Kiosk full screen" in the operator page and tap the prompt on the kiosk).
2. Open `http://localhost:3000/board/` on the second monitor (or use "Open leaderboard window" in the operator page).
3. Open `http://localhost:3000/operator/` once, unlock with `0000`, set a new PIN and the event name.
4. After the first load you can unplug the network. Everything keeps working.

Development server: `npm run dev`.

### GitHub Pages

The live demo is deployed by `.github/workflows/pages.yml` on every push to `main`. The workflow runs the unit tests, builds with `BASE_PATH=/<repo-name>` so every link, the manifest and the service worker work under the project sub path, and publishes `out/`. One-time setup: repository Settings > Pages > Source: GitHub Actions.

To preview that build locally:

```bash
BASE_PATH=/sky-combine npm run build
BASE_PATH=/sky-combine node scripts/serve.mjs 4180   # http://localhost:4180/sky-combine/
```

`e2e/pages.spec.ts` checks it (play, board update, service worker scope, offline play): `PAGES_URL=http://localhost:4180/sky-combine npx playwright test e2e/pages.spec.ts`.

## Tests

```bash
npm test             # unit tests (Vitest): drills, scoring, session timing, tags, attract demo, records, wake lock (33)
npm run e2e          # browser tests (Playwright): full loop, attract demo, records, booth gestures, reset, offline, operator
npx playwright test e2e/touch.spec.ts   # touch emulation: tap to start, Flick tap, Track finger drag, long-press
npm run soak         # long run: SOAK_RUNS=500 SOAK_SPEED=20 npm run soak
```

The browser tests use a small in-page bot (`e2e/bot.ts`) that reads the game state and sends real pointer events to the canvas. Tests use its fast mode, which jumps the pointer straight to targets. The demo video and screenshots use its human mode: the cursor travels with Fitts'-law timing, aim has scatter, Track has hand lag and drift, and Call has the odd wrong decision. That puts the scripted player around a strong human (in the video: 204 ms reaction, 87% flick accuracy, 58% on target, 22 of 24 calls, 2983 points) instead of a perfect 4000. `?speed=N` speeds up the game clock and the kiosk timers so hundreds of runs fit into an hour. Normal players never see this parameter.

### Soak test result

Last run (2026-12-13, after the JetBrains-phase features): 500 runs at 20x speed in 43.6 minutes. No DOM node or event listener growth, frame p95 16.7 to 16.8 ms after the first page load, kiosk back on the attract screen at the end. JS heap rose 0.21 MB from run 50 to run 500 (about 0.5 KB per saved run), which matches both pages loading the day's runs for the TODAY'S BEST card. The earlier 300-run test (2026-12-10, before that card existed) showed 0.02 MB. See [`reports/soak-report.md`](reports/soak-report.md) for the full table (runs, JS heap, DOM nodes, event listeners, frame time) with a kiosk window and a leaderboard window open the whole time.

## How it is built

- Next.js (App Router, static export) and TypeScript.
- The game engine (`lib/engine/`) is plain TypeScript with no browser code. Time is passed in, so the same code runs in the browser, in unit tests and at 20x speed in the soak test. Drills use a seeded random generator so tests are repeatable.
- Drawing is Canvas 2D in a fixed 1600x900 virtual space, scaled to any screen. Result, tag and board screens are React.
- Storage: Dexie on IndexedDB. Cross-window updates: `BroadcastChannel`.
- Sounds are synthesized with WebAudio. Graphics are drawn in code. The font is Space Grotesk (SIL Open Font License), self-hosted at build time. No third-party game assets.

```
app/            pages: / (kiosk), /board/, /operator/
components/     Kiosk, Board, Operator, Radar
lib/engine/     drills, scoring, session (pure TypeScript + tests)
lib/            attract-demo, records, wake-lock, booth hook (pure modules have tests)
lib/store/      IndexedDB access
lib/render.ts   canvas drawing
e2e/            Playwright tests, bot, soak test
scripts/        service worker generator, zero-dependency static server
```

## Scoring

Each drill gives 0 to 1000 points.

| Drill | 1000 points | 0 points |
|---|---|---|
| Reflex | median reaction 160 ms | median 450 ms or slower (minus 60 per jump start) |
| Flick | 34 hits (30 per hit, minus 15 per miss) | no hits |
| Track | cursor on target 100% of the time | never on target |
| Call | every call right | 50% right, which is what random clicking gets |

The play style is the strongest drill, or **Flex** when every drill is 450+ and within 150 points of each other.
These thresholds are a first calibration. They will be tuned after real playtests.

## Development log

This section separates work by tool, so judges can see exactly what was done where.

### Phase 0: prototype before the JetBrains setup (2026-12-10)

- The first prototype (engine, four drills, kiosk loop, board, operator page, unit tests, Playwright tests, soak test, Pages workflow) was written on 2026-12-10 by an AI coding agent (Anthropic Claude, running in the Aside desktop agent) under the entrant's direction, **without a JetBrains IDE**. Commits `951d3c8` to `66f0f39`.
- WebStorm 2026.3.1 was installed the same day but not activated, so it was not used for those commits.

### Phase 1: JetBrains tools (2026-12-13 onward)

The rest of the work was done in WebStorm 2026.3.1 with JetBrains Air and Junie (hackathon All Products Pack and JetBrains AI Ultimate codes).

| Task | Who wrote the code | Commit |
|---|---|---|
| WebStorm project config | WebStorm | `fd240b2` |
| Attract-mode drill preview | Junie, diff reviewed in WebStorm | `3836d76` |
| TODAY'S BEST records on board and card | Junie, diff reviewed in WebStorm | `1aec351` |
| Kiosk hardening (menus, wake lock, full screen) and touch support | Junie, diff reviewed in WebStorm | `1eb361c` |
| Attract preview fix (no countdown text behind the title) | Junie, diff reviewed in WebStorm | `ab18214` |
| Debugger and test runner checks, 500-run soak | WebStorm debugger, Vitest and Playwright runners | see AI_SHOWCASE |

- Junie planned and wrote each feature with its tests. The prompts, Junie's permission requests and the diff review in WebStorm were handled by the same Aside agent, operating WebStorm for the entrant. Each prompt, plan, review result and test run is logged in [`AI_SHOWCASE.md`](AI_SHOWCASE.md); Junie's plans are in [`.junie/plans/`](.junie/plans/).
- WebStorm was also used for the Vitest and Playwright test runners and the debugger (a breakpoint in `Session.update()`, the per-frame engine step).
- The `.idea/` (minus personal workspace files) and `.junie/` folders are committed as evidence.

## License

MIT, see [LICENSE](LICENSE).
