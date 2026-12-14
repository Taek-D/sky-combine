# Soak test report

Each run is the full 4-drill session played at 20x speed by an in-page bot that sends real pointer events to the canvas. A leaderboard window stays open the whole time.

- Date: 2026-12-14T04:33:47.212Z
- Runs completed: 60 of 60 planned at 20x speed
- Kiosk JS heap growth after warm-up: 0.09 MB
- DOM node growth: 0
- Event listener growth: -6
- Worst frame-time p95: 73.9 ms
- Kiosk back on attract screen at the end: yes

| run | kiosk heap MB | board heap MB | DOM nodes | JS listeners | frame p95 ms | frame max ms | elapsed s |
|---|---|---|---|---|---|---|---|
| 0 | 3.1 | 2.38 | 103 | 333 | 73.9 | 73.9 | 0 |
| 3 | 4.12 | 2.77 | 124 | 333 | 16.8 | 16.8 | 15 |
| 6 | 4.28 | 2.88 | 142 | 339 | 16.8 | 16.8 | 31 |
| 9 | 4.35 | 2.91 | 142 | 333 | 16.7 | 16.8 | 47 |
| 12 | 4.42 | 2.93 | 142 | 333 | 16.8 | 16.8 | 62 |
| 15 | 4.47 | 2.96 | 142 | 333 | 16.7 | 16.8 | 78 |
| 18 | 4.51 | 2.99 | 142 | 333 | 16.7 | 16.8 | 94 |
| 21 | 4.51 | 3 | 142 | 333 | 16.7 | 16.8 | 110 |
| 24 | 4.54 | 3.02 | 142 | 333 | 16.7 | 16.8 | 125 |
| 27 | 4.56 | 3.04 | 142 | 333 | 16.7 | 16.8 | 140 |
| 30 | 4.57 | 3.04 | 142 | 333 | 16.8 | 16.8 | 157 |
| 33 | 4.57 | 3.04 | 142 | 333 | 16.8 | 16.8 | 172 |
| 36 | 4.57 | 3.05 | 142 | 333 | 16.8 | 16.8 | 188 |
| 39 | 4.58 | 3.05 | 142 | 333 | 16.7 | 16.8 | 203 |
| 42 | 4.58 | 3.06 | 308 | 372 | 16.7 | 16.8 | 220 |
| 45 | 4.58 | 3.06 | 142 | 333 | 16.8 | 16.8 | 235 |
| 48 | 4.59 | 3.07 | 142 | 333 | 16.8 | 16.8 | 250 |
| 51 | 4.6 | 3.07 | 142 | 333 | 16.8 | 16.8 | 266 |
| 54 | 4.6 | 3.11 | 142 | 333 | 16.8 | 16.8 | 282 |
| 57 | 4.4 | 3.17 | 142 | 344 | 16.7 | 16.8 | 298 |
| 60 | 4.37 | 3.17 | 142 | 333 | 16.7 | 16.8 | 313 |
