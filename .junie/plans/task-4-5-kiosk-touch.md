# Junie plan, Task 4+5

Copied verbatim from the Junie session state (session-261213-120151-sc5y, 2026-12-13) after Junie's create_plan step. The prompt that produced it is in AI_SHOWCASE.md.

## Goal
Part A: kiosk + board block context menu/selection/image drag, keep the screen awake (wake lock), and staff can trigger a 30 s "Tap here to go full screen" prompt on the kiosk from the operator page. Part B: kiosk works with fingers (no scroll/zoom, tap starts, tap hits Flick, drag tracks), covered by e2e/touch.spec.ts.

## Touch points
- lib/wake-lock.ts (new, no globals; deps injected): `keepScreenAwake({ wakeLock, doc })` → stop(). Requests 'screen' when doc visible, re-requests on visibilitychange→visible if no live sentinel, swallows rejections/unsupported, stop() removes listener and releases (also releases a request that resolves after stop).
- lib/wake-lock.test.ts (new): requests when visible, not when hidden; re-request after becoming visible; unsupported/denied doesn't throw; stop releases (incl. late-resolving request).
- lib/booth.ts (new, client hook): `useBoothScreen()` = wake lock via navigator.wakeLock/document + document listeners preventing contextmenu, selectstart, dragstart. Used by Kiosk and Board only (Operator untouched).
- lib/channel.ts: SkyMessage adds `{ type: 'fullscreen-request' }`.
- components/Operator.tsx: "Kiosk full screen" button → notify fullscreen-request + short msg.
- components/Kiosk.tsx: call useBoothScreen(); listen: ignore fullscreen-request for refreshTop, instead show prompt (state + 30 s timeout, skipped if already fullscreen). Prompt = small fixed button `data-testid="fullscreen-prompt"` "Tap here to go full screen" above everything; click → documentElement.requestFullscreen()?.catch(noop), hide. Separate element, so it never starts a run. onPointerDown: for non-mouse pointers also call s.pointerMove(p) first so a finger landing registers its position (Track lock); mouse path unchanged.
- components/Board.tsx: call useBoothScreen(); ignore fullscreen-request in listen (no extra refresh).
- app/page.tsx, app/board/page.tsx: page viewport export (themeColor kept, width=device-width, initialScale 1, maximumScale 1, userScalable false).
- app/globals.css: .kiosk/.board: touch-action manipulation (no double-tap zoom), overscroll-behavior none, -webkit-touch-callout none, user-select none; img/svg/canvas inside them -webkit-user-drag none; .fs-prompt style with existing vars. Canvas keeps touch-action none.

## Tests
- Vitest lib/wake-lock.test.ts (above), run npm test.
- loop.spec.ts add: "booth pages block the context menu and keep the screen awake" (fake navigator.wakeLock via addInitScript records requests; contextmenu/dragstart defaultPrevented on kiosk and board, not on operator). "operator full screen button shows the kiosk prompt" (operator unlock 0000, click button, kiosk prompt visible, tap it → hidden, screen still attract).
- e2e/touch.spec.ts (hasTouch context, CDP Input.dispatchTouchEvent for drag/long-press, page.touchscreen.tap for taps): tap starts run (countdown, drillIndex 0); tap on Flick target increments hits; finger drag follows Track target → locked + ON TARGET high, no scroll (scrollY 0, visualViewport.scale 1); long-press on kiosk → any contextmenu event defaultPrevented (plus a synthetic cancelable contextmenu is prevented). Keep-alive synthetic pointermoves outside Track to avoid idle abort at speed.
- Then npm run typecheck, npm run build, npx playwright test e2e/touch.spec.ts, npx playwright test --grep for new loop tests.

## Corner cases & risks
- Wake lock auto-released when hidden → re-request on visible; requests in flight at unmount released.
- requestFullscreen may reject (headless/denied) → caught; prompt still hides.
- Prompt over the attract button: own element with z-index; click doesn't bubble to start button.
- Bot: no touch mode needed (spec uses real touch input); mouse bot unchanged.
- Lifted finger keeps last Track position (same as resting mouse); engine untouched, so no engine test needed.
