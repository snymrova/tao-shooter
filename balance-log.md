# balance-log.md — batch telemetry paper trail
Appended by `node test/balance-batch.js`. Newest at the bottom.

## Batch 2026-08-23 15:52:55 — shield gating v1 (LO=0.12 HI=0.50 DR=0.90)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 3/10 (deaths 5, timeouts 2) | win time min/med/max 64.0/67.2/117.1s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 64.0 | 97.6 | 0/4 |
| 2 | timeout | 299.8 | 22.3 | 1/5 |
| 3 | timeout | 299.7 | 9.4 | 2/5 |
| 4 | death | 273.9 | 4.6 | 1/5 |
| 5 | death | 237.9 | 4.5 | 0/3 |
| 6 | death | 131.4 | 58.1 | 1/3 |
| 7 | win | 117.1 | 79.8 | 0/4 |
| 8 | death | 292.7 | 5.9 | 1/4 |
| 9 | win | 67.2 | 90.8 | 0/5 |
| 10 | death | 294.2 | 4.6 | 1/4 |

### skill=0.6 — win 3/10 (deaths 4, timeouts 3) | win time min/med/max 70.4/84.8/95.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 70.4 | 97.0 | 0/4 |
| 2 | timeout | 299.7 | 16.9 | 1/5 |
| 3 | timeout | 299.8 | 10.1 | 3/5 |
| 4 | death | 284.3 | 4.6 | 1/5 |
| 5 | death | 240.8 | 4.4 | 1/3 |
| 6 | timeout | 299.7 | 9.0 | 1/3 |
| 7 | win | 95.2 | 86.0 | 0/4 |
| 8 | death | 180.6 | 28.0 | 1/4 |
| 9 | win | 84.8 | 86.9 | 0/5 |
| 10 | death | 282.2 | 4.6 | 1/4 |

### skill=0.3 — win 1/10 (deaths 6, timeouts 3) | win time min/med/max 55.5/55.5/55.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 55.5 | 97.9 | 0/4 |
| 2 | death | 297.6 | 4.6 | 0/5 |
| 3 | timeout | 299.9 | 6.2 | 3/5 |
| 4 | death | 163.6 | 48.4 | 1/5 |
| 5 | death | 261.6 | 4.6 | 1/3 |
| 6 | death | 266.2 | 4.5 | 1/3 |
| 7 | timeout | 299.7 | 39.3 | 1/4 |
| 8 | death | 76.3 | 78.1 | 4/4 |
| 9 | timeout | 299.8 | 14.2 | 1/5 |
| 10 | death | 209.7 | 27.8 | 1/4 |


## Batch 2026-08-23 15:54:25 — shield v2: DR 0.80, HI 0.45 (escape valve vs death spiral)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 4/10 (deaths 2, timeouts 4) | win time min/med/max 50.9/66.1/99.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 50.9 | 98.2 | 0/4 |
| 2 | timeout | 299.7 | 6.4 | 1/5 |
| 3 | timeout | 299.5 | 13.8 | 2/5 |
| 4 | death | 279.8 | 4.6 | 1/5 |
| 5 | win | 99.7 | 76.8 | 0/3 |
| 6 | timeout | 299.7 | 8.6 | 1/3 |
| 7 | win | 66.1 | 92.1 | 0/4 |
| 8 | timeout | 299.8 | 4.6 | 2/4 |
| 9 | win | 62.9 | 91.8 | 0/5 |
| 10 | death | 108.5 | 73.8 | 1/4 |

### skill=0.6 — win 3/10 (deaths 4, timeouts 3) | win time min/med/max 60.0/82.1/119.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 60.0 | 97.9 | 0/4 |
| 2 | death | 292.0 | 4.6 | 1/5 |
| 3 | timeout | 299.7 | 10.3 | 2/5 |
| 4 | death | 288.6 | 4.6 | 1/5 |
| 5 | death | 247.2 | 4.5 | 1/3 |
| 6 | timeout | 299.7 | 6.6 | 1/3 |
| 7 | win | 119.2 | 76.1 | 0/4 |
| 8 | timeout | 299.7 | 5.8 | 1/4 |
| 9 | win | 82.1 | 87.7 | 0/5 |
| 10 | death | 128.5 | 66.4 | 1/4 |

### skill=0.3 — win 3/10 (deaths 5, timeouts 2) | win time min/med/max 52.5/56.0/117.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 52.5 | 98.4 | 0/4 |
| 2 | timeout | 299.8 | 14.9 | 1/5 |
| 3 | win | 117.6 | 74.6 | 0/5 |
| 4 | death | 164.2 | 48.2 | 1/5 |
| 5 | death | 266.7 | 4.5 | 1/3 |
| 6 | death | 272.0 | 4.6 | 1/3 |
| 7 | win | 56.0 | 94.6 | 0/4 |
| 8 | death | 76.3 | 78.1 | 4/4 |
| 9 | timeout | 299.8 | 14.2 | 1/5 |
| 10 | death | 295.8 | 4.5 | 1/4 |


## Batch 2026-08-23 15:56:06 — shield v3: radius 3+tier, hp tier*60, death-clear tier+4

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 4/10 (deaths 3, timeouts 3) | win time min/med/max 44.0/63.2/102.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 63.2 | 98.8 | 0/4 |
| 2 | win | 102.4 | 85.4 | 0/5 |
| 3 | timeout | 299.7 | 9.5 | 3/5 |
| 4 | death | 246.2 | 4.6 | 1/5 |
| 5 | timeout | 299.7 | 25.2 | 1/3 |
| 6 | death | 250.7 | 4.5 | 1/3 |
| 7 | win | 60.0 | 96.2 | 0/4 |
| 8 | death | 263.4 | 9.1 | 3/4 |
| 9 | win | 44.0 | 97.4 | 0/5 |
| 10 | timeout | 299.7 | 5.7 | 1/4 |

### skill=0.6 — win 6/10 (deaths 2, timeouts 2) | win time min/med/max 39.5/63.5/111.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 49.3 | 99.2 | 0/4 |
| 2 | win | 111.5 | 80.5 | 0/5 |
| 3 | win | 63.5 | 89.9 | 0/5 |
| 4 | death | 289.9 | 4.6 | 1/5 |
| 5 | win | 84.3 | 81.2 | 0/3 |
| 6 | death | 262.7 | 4.6 | 1/3 |
| 7 | win | 55.7 | 96.5 | 0/4 |
| 8 | timeout | 299.7 | 5.6 | 1/4 |
| 9 | win | 39.5 | 98.1 | 0/5 |
| 10 | timeout | 299.7 | 8.0 | 1/4 |

### skill=0.3 — win 5/10 (deaths 2, timeouts 3) | win time min/med/max 39.5/56.3/82.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 45.1 | 99.4 | 0/4 |
| 2 | timeout | 299.7 | 24.5 | 1/5 |
| 3 | timeout | 299.8 | 9.5 | 3/5 |
| 4 | death | 256.3 | 4.6 | 1/5 |
| 5 | win | 81.1 | 83.2 | 0/3 |
| 6 | timeout | 299.8 | 8.0 | 2/3 |
| 7 | win | 56.3 | 96.8 | 0/4 |
| 8 | death | 76.3 | 78.1 | 4/4 |
| 9 | win | 39.5 | 98.7 | 0/5 |
| 10 | win | 82.9 | 91.9 | 0/4 |


## Batch 2026-08-23 15:57:15 — shield v4: sqrt curve + siege enrage (2x spread when damaged)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 4/10 (deaths 2, timeouts 4) | win time min/med/max 45.1/66.4/82.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 66.4 | 98.8 | 0/4 |
| 2 | timeout | 299.7 | 9.3 | 1/5 |
| 3 | timeout | 299.7 | 10.8 | 3/5 |
| 4 | death | 259.0 | 4.6 | 1/5 |
| 5 | win | 82.9 | 81.5 | 0/3 |
| 6 | timeout | 299.8 | 5.6 | 0/3 |
| 7 | timeout | 299.6 | 9.5 | 1/4 |
| 8 | death | 187.7 | 26.1 | 2/4 |
| 9 | win | 45.1 | 97.6 | 0/5 |
| 10 | win | 62.9 | 97.5 | 0/4 |

### skill=0.6 — win 4/10 (deaths 3, timeouts 3) | win time min/med/max 44.8/68.8/116.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 68.8 | 98.0 | 0/4 |
| 2 | win | 116.8 | 79.9 | 0/5 |
| 3 | timeout | 299.7 | 9.6 | 2/5 |
| 4 | death | 254.4 | 4.6 | 1/5 |
| 5 | death | 257.9 | 4.6 | 1/3 |
| 6 | timeout | 299.8 | 7.2 | 2/3 |
| 7 | death | 163.0 | 73.3 | 1/4 |
| 8 | timeout | 299.7 | 6.2 | 1/4 |
| 9 | win | 44.8 | 97.6 | 0/5 |
| 10 | win | 62.9 | 97.4 | 0/4 |

### skill=0.3 — win 4/10 (deaths 3, timeouts 3) | win time min/med/max 48.0/68.3/79.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 68.3 | 98.3 | 0/4 |
| 2 | death | 196.4 | 46.3 | 1/5 |
| 3 | timeout | 299.7 | 22.7 | 0/5 |
| 4 | win | 79.2 | 84.9 | 0/5 |
| 5 | death | 77.4 | 81.9 | 1/3 |
| 6 | timeout | 299.8 | 6.3 | 1/3 |
| 7 | timeout | 299.8 | 42.4 | 1/4 |
| 8 | death | 143.4 | 54.0 | 1/4 |
| 9 | win | 48.0 | 97.3 | 0/5 |
| 10 | win | 63.7 | 97.3 | 0/4 |


## Batch 2026-08-23 15:58:45 — shield v5: anchors spawn with seeded corruption field (shield up from t=0)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 1/10 (deaths 7, timeouts 2) | win time min/med/max 91.2/91.2/91.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 15.0 | 2/4 |
| 2 | death | 211.0 | 4.5 | 1/5 |
| 3 | death | 276.0 | 4.7 | 3/5 |
| 4 | death | 219.2 | 4.5 | 2/5 |
| 5 | win | 91.2 | 71.1 | 0/3 |
| 6 | death | 218.2 | 4.6 | 2/3 |
| 7 | death | 218.7 | 4.5 | 2/4 |
| 8 | timeout | 299.7 | 4.6 | 1/4 |
| 9 | death | 278.7 | 4.6 | 2/5 |
| 10 | death | 88.5 | 75.1 | 1/4 |

### skill=0.6 — win 0/10 (deaths 9, timeouts 1)

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 14.8 | 0/4 |
| 2 | death | 215.5 | 4.5 | 1/5 |
| 3 | death | 263.8 | 4.6 | 2/5 |
| 4 | death | 218.2 | 4.5 | 3/5 |
| 5 | death | 236.3 | 4.5 | 1/3 |
| 6 | death | 111.0 | 55.3 | 1/3 |
| 7 | death | 216.6 | 4.6 | 2/4 |
| 8 | death | 58.7 | 80.3 | 4/4 |
| 9 | death | 288.0 | 4.6 | 1/5 |
| 10 | death | 276.0 | 4.6 | 1/4 |

### skill=0.3 — win 0/10 (deaths 8, timeouts 2)

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 18.7 | 2/4 |
| 2 | death | 93.4 | 63.6 | 2/5 |
| 3 | death | 277.1 | 4.6 | 2/5 |
| 4 | death | 215.0 | 4.6 | 2/5 |
| 5 | death | 225.4 | 4.6 | 1/3 |
| 6 | death | 159.7 | 31.3 | 2/3 |
| 7 | death | 207.8 | 4.6 | 2/4 |
| 8 | timeout | 299.8 | 5.4 | 3/4 |
| 9 | death | 289.4 | 4.5 | 1/5 |
| 10 | death | 272.6 | 4.6 | 1/4 |


## Batch 2026-08-23 15:59:47 — shield v6: anchor spawn-pressure term halved (anchorCount*1)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 1/10 (deaths 7, timeouts 2) | win time min/med/max 80.5/80.5/80.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 20.6 | 2/4 |
| 2 | death | 215.5 | 4.6 | 2/5 |
| 3 | timeout | 299.8 | 5.3 | 2/5 |
| 4 | death | 208.3 | 4.6 | 2/5 |
| 5 | win | 80.5 | 80.2 | 0/3 |
| 6 | death | 239.8 | 4.6 | 1/3 |
| 7 | death | 202.2 | 4.5 | 2/4 |
| 8 | death | 295.2 | 4.5 | 3/4 |
| 9 | death | 265.6 | 4.5 | 1/5 |
| 10 | death | 280.3 | 4.6 | 1/4 |

### skill=0.6 — win 1/10 (deaths 5, timeouts 4) | win time min/med/max 68.8/68.8/68.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 28.1 | 0/4 |
| 2 | timeout | 299.7 | 6.2 | 1/5 |
| 3 | timeout | 299.7 | 6.1 | 2/5 |
| 4 | death | 209.4 | 4.6 | 2/5 |
| 5 | win | 68.8 | 84.2 | 0/3 |
| 6 | death | 293.1 | 4.6 | 1/3 |
| 7 | death | 236.8 | 4.5 | 1/4 |
| 8 | timeout | 299.7 | 7.0 | 1/4 |
| 9 | death | 283.2 | 4.5 | 1/5 |
| 10 | death | 144.5 | 55.0 | 1/4 |

### skill=0.3 — win 1/10 (deaths 7, timeouts 2) | win time min/med/max 63.5/63.5/63.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.8 | 12.6 | 2/4 |
| 2 | death | 92.2 | 68.9 | 2/5 |
| 3 | death | 124.9 | 51.1 | 4/5 |
| 4 | death | 214.7 | 4.4 | 2/5 |
| 5 | win | 63.5 | 87.0 | 0/3 |
| 6 | death | 110.7 | 57.4 | 2/3 |
| 7 | death | 207.0 | 6.0 | 1/4 |
| 8 | timeout | 299.7 | 4.7 | 1/4 |
| 9 | death | 273.9 | 4.5 | 1/5 |
| 10 | death | 267.2 | 4.6 | 1/4 |


## Batch 2026-08-23 16:01:33 — shield v7: background spread gated by anchor influence (12 + tier*4 tiles)

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 8/10 (deaths 0, timeouts 2) | win time min/med/max 84.5/186.7/212.0s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 212.0 | 88.4 | 0/4 |
| 2 | timeout | 299.7 | 79.3 | 1/5 |
| 3 | win | 121.6 | 80.1 | 0/5 |
| 4 | timeout | 299.7 | 69.4 | 1/5 |
| 5 | win | 157.6 | 84.9 | 0/3 |
| 6 | win | 116.0 | 88.1 | 0/3 |
| 7 | win | 190.7 | 88.7 | 0/4 |
| 8 | win | 201.4 | 84.7 | 0/4 |
| 9 | win | 186.7 | 86.8 | 0/5 |
| 10 | win | 84.5 | 91.7 | 0/4 |

### skill=0.6 — win 7/10 (deaths 0, timeouts 3) | win time min/med/max 76.3/170.7/283.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 148.3 | 87.8 | 0/4 |
| 2 | win | 89.6 | 86.9 | 0/5 |
| 3 | timeout | 299.7 | 85.0 | 2/5 |
| 4 | timeout | 299.7 | 81.2 | 2/5 |
| 5 | timeout | 299.8 | 85.9 | 2/3 |
| 6 | win | 76.3 | 90.8 | 0/3 |
| 7 | win | 219.0 | 88.1 | 0/4 |
| 8 | win | 283.2 | 91.1 | 0/4 |
| 9 | win | 191.5 | 88.2 | 0/5 |
| 10 | win | 170.7 | 87.3 | 0/4 |

### skill=0.3 — win 8/10 (deaths 1, timeouts 1) | win time min/med/max 82.4/154.4/269.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 153.6 | 88.2 | 0/4 |
| 2 | win | 154.4 | 88.8 | 0/5 |
| 3 | win | 246.2 | 89.7 | 0/5 |
| 4 | win | 269.9 | 90.8 | 0/5 |
| 5 | win | 114.1 | 85.4 | 0/3 |
| 6 | win | 82.4 | 89.1 | 0/3 |
| 7 | timeout | 299.8 | 88.0 | 1/4 |
| 8 | win | 222.7 | 90.8 | 0/4 |
| 9 | win | 94.9 | 87.1 | 0/5 |
| 10 | death | 133.3 | 86.0 | 1/4 |


## Batch 2026-08-23 16:02:18 — A/B: shooter-only bot (terraform off) vs shield v7

`runs=10 seed=1 cap=300s terraform=false skills=1`

### skill=1 — win 0/10 (deaths 3, timeouts 7)

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 85.9 | 2/4 |
| 2 | death | 197.3 | 53.0 | 3/5 |
| 3 | timeout | 299.7 | 60.9 | 3/5 |
| 4 | timeout | 299.8 | 51.5 | 3/5 |
| 5 | timeout | 299.8 | 75.2 | 1/3 |
| 6 | timeout | 299.9 | 72.1 | 2/3 |
| 7 | timeout | 299.7 | 80.8 | 1/4 |
| 8 | death | 50.7 | 84.9 | 4/4 |
| 9 | death | 36.5 | 88.3 | 5/5 |
| 10 | timeout | 299.7 | 69.7 | 2/4 |


## Batch 2026-08-23 16:02:46 — timeout seeds 2-4 at 600s cap — do stuck runs convert?

`runs=3 seed=2 cap=600s terraform=true skills=1`

### skill=1 — win 3/3 (deaths 0, timeouts 0) | win time min/med/max 121.6/318.7/563.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 2 | win | 318.7 | 81.9 | 0/5 |
| 3 | win | 121.6 | 80.1 | 0/5 |
| 4 | win | 563.5 | 92.7 | 0/5 |


## Batch 2026-08-23 16:24:27 — bot sector-sweep exploration (post shield-v7)

`runs=10 seed=1 cap=300s terraform=true skills=1`

### skill=1 — win 10/10 (deaths 0, timeouts 0) | win time min/med/max 73.1/154.2/252.0s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 156.8 | 86.8 | 0/4 |
| 2 | win | 239.5 | 78.6 | 0/5 |
| 3 | win | 75.5 | 90.5 | 0/5 |
| 4 | win | 252.0 | 71.9 | 0/5 |
| 5 | win | 153.1 | 83.8 | 0/3 |
| 6 | win | 73.1 | 95.6 | 0/3 |
| 7 | win | 109.3 | 91.4 | 0/4 |
| 8 | win | 184.0 | 81.6 | 0/4 |
| 9 | win | 77.1 | 90.6 | 0/5 |
| 10 | win | 154.2 | 83.2 | 0/4 |


## Batch 2026-08-23 16:24:49 — sector-sweep exploration, lower skills (arc baseline for amp/Director re-tune)

`runs=10 seed=1 cap=300s terraform=true skills=0.6,0.3`

### skill=0.6 — win 9/10 (deaths 0, timeouts 1) | win time min/med/max 67.5/131.2/281.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 137.9 | 88.8 | 0/4 |
| 2 | win | 146.2 | 84.0 | 0/5 |
| 3 | win | 80.0 | 91.2 | 0/5 |
| 4 | timeout | 299.8 | 74.2 | 2/5 |
| 5 | win | 203.5 | 87.0 | 0/3 |
| 6 | win | 91.5 | 94.1 | 0/3 |
| 7 | win | 80.5 | 93.9 | 0/4 |
| 8 | win | 281.4 | 83.2 | 0/4 |
| 9 | win | 67.5 | 92.4 | 0/5 |
| 10 | win | 131.2 | 87.2 | 0/4 |

### skill=0.3 — win 10/10 (deaths 0, timeouts 0) | win time min/med/max 76.0/102.7/271.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 153.6 | 88.5 | 0/4 |
| 2 | win | 77.9 | 92.5 | 0/5 |
| 3 | win | 102.7 | 85.5 | 0/5 |
| 4 | win | 271.5 | 70.7 | 0/5 |
| 5 | win | 101.6 | 86.8 | 0/3 |
| 6 | win | 93.3 | 94.2 | 0/3 |
| 7 | win | 139.0 | 88.2 | 0/4 |
| 8 | win | 181.6 | 86.9 | 0/4 |
| 9 | win | 76.0 | 91.4 | 0/5 |
| 10 | win | 97.3 | 90.9 | 0/4 |

