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


## Batch 2026-08-23 16:29:07 — Director retune (escalation 300s, corr pressure /0.30) + mastery bands v2, SIM_VERSION 8

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 9/10 (deaths 1, timeouts 0) | win time min/med/max 73.1/144.0/240.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 213.1 | 86.9 | 0/4 |
| 2 | win | 90.9 | 88.3 | 0/5 |
| 3 | win | 94.7 | 88.8 | 0/5 |
| 4 | win | 240.3 | 70.3 | 0/5 |
| 5 | win | 169.9 | 83.8 | 0/3 |
| 6 | win | 73.1 | 96.5 | 0/3 |
| 7 | win | 144.0 | 90.6 | 0/4 |
| 8 | death | 125.9 | 82.7 | 1/4 |
| 9 | win | 93.1 | 88.7 | 0/5 |
| 10 | win | 165.4 | 87.2 | 0/4 |

### skill=0.6 — win 10/10 (deaths 0, timeouts 0) | win time min/med/max 66.7/141.4/179.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 141.4 | 88.3 | 0/4 |
| 2 | win | 179.8 | 90.7 | 0/5 |
| 3 | win | 80.3 | 89.5 | 0/5 |
| 4 | win | 165.6 | 86.7 | 0/5 |
| 5 | win | 80.3 | 88.8 | 0/3 |
| 6 | win | 78.7 | 95.1 | 0/3 |
| 7 | win | 159.8 | 85.5 | 0/4 |
| 8 | win | 163.8 | 86.6 | 0/4 |
| 9 | win | 68.8 | 93.4 | 0/5 |
| 10 | win | 66.7 | 93.7 | 0/4 |

### skill=0.3 — win 10/10 (deaths 0, timeouts 0) | win time min/med/max 66.4/97.3/222.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 127.2 | 89.1 | 0/4 |
| 2 | win | 90.9 | 87.8 | 0/5 |
| 3 | win | 66.4 | 92.3 | 0/5 |
| 4 | win | 222.2 | 82.5 | 0/5 |
| 5 | win | 85.6 | 89.7 | 0/3 |
| 6 | win | 97.3 | 93.6 | 0/3 |
| 7 | win | 128.3 | 88.0 | 0/4 |
| 8 | win | 174.7 | 86.7 | 0/4 |
| 9 | win | 77.3 | 91.4 | 0/5 |
| 10 | win | 72.5 | 93.6 | 0/4 |


## Batch 2026-08-23 16:30:39 — Director retune v2: hpFrac*0.75 headroom so escalation/corr modulate instead of saturating

`runs=10 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 9/10 (deaths 0, timeouts 1) | win time min/med/max 64.0/99.2/196.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 89.3 | 94.3 | 0/4 |
| 2 | win | 196.3 | 82.5 | 0/5 |
| 3 | win | 102.9 | 90.9 | 0/5 |
| 4 | timeout | 299.8 | 66.9 | 1/5 |
| 5 | win | 99.2 | 85.6 | 0/3 |
| 6 | win | 93.1 | 95.2 | 0/3 |
| 7 | win | 165.6 | 88.8 | 0/4 |
| 8 | win | 153.9 | 88.7 | 0/4 |
| 9 | win | 64.0 | 93.0 | 0/5 |
| 10 | win | 78.1 | 92.6 | 0/4 |

### skill=0.6 — win 10/10 (deaths 0, timeouts 0) | win time min/med/max 60.0/133.1/253.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 61.9 | 96.3 | 0/4 |
| 2 | win | 148.6 | 84.3 | 0/5 |
| 3 | win | 133.1 | 91.7 | 0/5 |
| 4 | win | 222.7 | 85.1 | 0/5 |
| 5 | win | 75.5 | 90.3 | 0/3 |
| 6 | win | 95.5 | 95.1 | 0/3 |
| 7 | win | 178.4 | 88.5 | 0/4 |
| 8 | win | 253.6 | 86.0 | 0/4 |
| 9 | win | 60.0 | 93.9 | 0/5 |
| 10 | win | 81.6 | 92.9 | 0/4 |

### skill=0.3 — win 9/10 (deaths 1, timeouts 0) | win time min/med/max 61.6/94.4/184.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 61.6 | 96.5 | 0/4 |
| 2 | death | 80.2 | 79.8 | 2/5 |
| 3 | win | 98.9 | 93.0 | 0/5 |
| 4 | win | 184.6 | 71.3 | 0/5 |
| 5 | win | 91.2 | 89.1 | 0/3 |
| 6 | win | 94.4 | 95.0 | 0/3 |
| 7 | win | 130.1 | 89.8 | 0/4 |
| 8 | win | 153.1 | 87.1 | 0/4 |
| 9 | win | 65.3 | 92.9 | 0/5 |
| 10 | win | 84.0 | 91.8 | 0/4 |


## Batch 2026-08-23 16:31:53 — Director retune final (escalation 300s, corr/0.30, hp term unchanged) — 20-seed validation

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 18/20 (deaths 2, timeouts 0) | win time min/med/max 55.7/144.0/294.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 213.1 | 86.9 | 0/4 |
| 2 | win | 90.9 | 88.3 | 0/5 |
| 3 | win | 94.7 | 88.8 | 0/5 |
| 4 | win | 240.3 | 70.3 | 0/5 |
| 5 | win | 169.9 | 83.8 | 0/3 |
| 6 | win | 73.1 | 96.5 | 0/3 |
| 7 | win | 144.0 | 90.6 | 0/4 |
| 8 | death | 125.9 | 82.7 | 1/4 |
| 9 | win | 93.1 | 88.7 | 0/5 |
| 10 | win | 165.4 | 87.2 | 0/4 |
| 11 | win | 285.9 | 82.3 | 0/5 |
| 12 | death | 137.2 | 76.4 | 1/5 |
| 13 | win | 58.9 | 90.4 | 0/5 |
| 14 | win | 71.7 | 94.1 | 0/3 |
| 15 | win | 199.8 | 85.2 | 0/4 |
| 16 | win | 294.7 | 83.2 | 0/5 |
| 17 | win | 55.7 | 92.2 | 0/5 |
| 18 | win | 133.9 | 83.8 | 0/3 |
| 19 | win | 77.1 | 89.5 | 0/5 |
| 20 | win | 254.7 | 87.7 | 0/3 |

### skill=0.6 — win 17/20 (deaths 2, timeouts 1) | win time min/med/max 54.9/96.5/179.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 141.4 | 88.3 | 0/4 |
| 2 | win | 179.8 | 90.7 | 0/5 |
| 3 | win | 80.3 | 89.5 | 0/5 |
| 4 | win | 165.6 | 86.7 | 0/5 |
| 5 | win | 80.3 | 88.8 | 0/3 |
| 6 | win | 78.7 | 95.1 | 0/3 |
| 7 | win | 159.8 | 85.5 | 0/4 |
| 8 | win | 163.8 | 86.6 | 0/4 |
| 9 | win | 68.8 | 93.4 | 0/5 |
| 10 | win | 66.7 | 93.7 | 0/4 |
| 11 | win | 96.5 | 85.0 | 0/5 |
| 12 | timeout | 299.8 | 74.4 | 1/5 |
| 13 | win | 66.7 | 89.4 | 0/5 |
| 14 | win | 86.4 | 93.1 | 0/3 |
| 15 | win | 123.5 | 78.6 | 0/4 |
| 16 | death | 133.6 | 74.5 | 1/5 |
| 17 | win | 54.9 | 93.3 | 0/5 |
| 18 | win | 109.6 | 88.4 | 0/3 |
| 19 | win | 110.9 | 85.3 | 0/5 |
| 20 | death | 170.6 | 79.3 | 1/3 |

### skill=0.3 — win 18/20 (deaths 2, timeouts 0) | win time min/med/max 54.9/90.9/255.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 127.2 | 89.1 | 0/4 |
| 2 | win | 90.9 | 87.8 | 0/5 |
| 3 | win | 66.4 | 92.3 | 0/5 |
| 4 | win | 222.2 | 82.5 | 0/5 |
| 5 | win | 85.6 | 89.7 | 0/3 |
| 6 | win | 97.3 | 93.6 | 0/3 |
| 7 | win | 128.3 | 88.0 | 0/4 |
| 8 | win | 174.7 | 86.7 | 0/4 |
| 9 | win | 77.3 | 91.4 | 0/5 |
| 10 | win | 72.5 | 93.6 | 0/4 |
| 11 | win | 72.8 | 88.3 | 0/5 |
| 12 | win | 224.6 | 76.1 | 0/5 |
| 13 | win | 56.5 | 91.3 | 0/5 |
| 14 | win | 88.5 | 92.2 | 0/3 |
| 15 | win | 220.8 | 80.2 | 0/4 |
| 16 | death | 78.4 | 75.5 | 2/5 |
| 17 | win | 54.9 | 93.1 | 0/5 |
| 18 | win | 255.2 | 80.0 | 0/3 |
| 19 | win | 61.9 | 92.2 | 0/5 |
| 20 | death | 81.8 | 81.7 | 2/3 |


## Batch 2026-08-23 16:32:43 — CONTROL: v7 director constants on seeds 11-20 (A/B vs retune)

`runs=10 seed=11 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 8/10 (deaths 0, timeouts 2) | win time min/med/max 55.5/103.7/206.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 11 | win | 103.7 | 80.8 | 0/5 |
| 12 | win | 206.4 | 81.9 | 0/5 |
| 13 | win | 60.3 | 89.7 | 0/5 |
| 14 | win | 70.4 | 94.1 | 0/3 |
| 15 | win | 115.7 | 81.5 | 0/4 |
| 16 | timeout | 299.7 | 83.0 | 1/5 |
| 17 | win | 55.5 | 92.4 | 0/5 |
| 18 | win | 192.6 | 86.6 | 0/3 |
| 19 | win | 92.0 | 88.2 | 0/5 |
| 20 | timeout | 299.8 | 84.9 | 1/3 |

### skill=0.6 — win 8/10 (deaths 1, timeouts 1) | win time min/med/max 56.0/165.9/268.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 11 | win | 259.5 | 86.7 | 0/5 |
| 12 | win | 268.6 | 78.9 | 0/5 |
| 13 | win | 117.9 | 83.8 | 0/5 |
| 14 | win | 76.0 | 93.7 | 0/3 |
| 15 | death | 129.9 | 74.9 | 1/4 |
| 16 | timeout | 299.8 | 79.3 | 1/5 |
| 17 | win | 56.0 | 93.2 | 0/5 |
| 18 | win | 165.9 | 88.1 | 0/3 |
| 19 | win | 139.2 | 80.7 | 0/5 |
| 20 | win | 240.3 | 90.8 | 0/3 |

### skill=0.3 — win 7/10 (deaths 0, timeouts 3) | win time min/med/max 54.9/82.9/146.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 11 | timeout | 299.8 | 83.1 | 1/5 |
| 12 | win | 87.5 | 82.0 | 0/5 |
| 13 | win | 56.3 | 90.8 | 0/5 |
| 14 | win | 82.9 | 92.7 | 0/3 |
| 15 | win | 143.5 | 80.3 | 0/4 |
| 16 | timeout | 299.7 | 81.3 | 1/5 |
| 17 | win | 54.9 | 92.7 | 0/5 |
| 18 | timeout | 299.8 | 81.2 | 1/3 |
| 19 | win | 61.9 | 92.0 | 0/5 |
| 20 | win | 146.7 | 79.9 | 0/3 |


## Batch 2026-08-23 16:34:19 — Director retune v3: escalation 300s + corruption RELIEF (sign flip), 20-seed validation

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 18/20 (deaths 1, timeouts 1) | win time min/med/max 42.9/112.0/224.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 119.2 | 88.3 | 0/4 |
| 2 | win | 115.2 | 85.8 | 0/5 |
| 3 | win | 91.2 | 87.5 | 0/5 |
| 4 | win | 215.2 | 70.2 | 0/5 |
| 5 | win | 103.7 | 87.7 | 0/3 |
| 6 | win | 110.9 | 93.4 | 0/3 |
| 7 | timeout | 299.8 | 76.0 | 1/4 |
| 8 | win | 224.8 | 81.8 | 0/4 |
| 9 | win | 108.5 | 87.4 | 0/5 |
| 10 | win | 84.3 | 93.1 | 0/4 |
| 11 | death | 157.6 | 80.4 | 1/5 |
| 12 | win | 206.7 | 75.5 | 0/5 |
| 13 | win | 64.8 | 87.6 | 0/5 |
| 14 | win | 55.2 | 95.4 | 0/3 |
| 15 | win | 112.0 | 81.6 | 0/4 |
| 16 | win | 208.0 | 91.7 | 0/5 |
| 17 | win | 69.6 | 90.2 | 0/5 |
| 18 | win | 166.7 | 86.8 | 0/3 |
| 19 | win | 42.9 | 97.2 | 0/5 |
| 20 | win | 130.4 | 89.5 | 0/3 |

### skill=0.6 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 42.7/100.3/255.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 94.1 | 90.7 | 0/4 |
| 2 | win | 103.5 | 88.8 | 0/5 |
| 3 | win | 192.0 | 82.4 | 0/5 |
| 4 | win | 99.5 | 76.2 | 0/5 |
| 5 | win | 71.7 | 92.3 | 0/3 |
| 6 | win | 61.1 | 96.6 | 0/3 |
| 7 | win | 226.2 | 86.3 | 0/4 |
| 8 | win | 255.5 | 87.1 | 0/4 |
| 9 | win | 78.7 | 91.8 | 0/5 |
| 10 | win | 60.5 | 94.6 | 0/4 |
| 11 | win | 136.3 | 82.6 | 0/5 |
| 12 | win | 163.5 | 84.8 | 0/5 |
| 13 | win | 68.0 | 87.2 | 0/5 |
| 14 | win | 54.4 | 95.9 | 0/3 |
| 15 | win | 179.8 | 84.4 | 0/4 |
| 16 | win | 241.6 | 84.2 | 0/5 |
| 17 | win | 87.2 | 87.8 | 0/5 |
| 18 | win | 119.5 | 88.0 | 0/3 |
| 19 | win | 42.7 | 97.0 | 0/5 |
| 20 | win | 100.3 | 91.1 | 0/3 |

### skill=0.3 — win 16/20 (deaths 2, timeouts 2) | win time min/med/max 43.7/105.3/182.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 109.3 | 89.4 | 0/4 |
| 2 | win | 132.5 | 87.8 | 0/5 |
| 3 | death | 97.1 | 82.1 | 1/5 |
| 4 | death | 214.2 | 64.9 | 1/5 |
| 5 | win | 68.0 | 92.8 | 0/3 |
| 6 | win | 83.2 | 95.8 | 0/3 |
| 7 | win | 113.9 | 90.6 | 0/4 |
| 8 | win | 151.8 | 88.1 | 0/4 |
| 9 | win | 84.8 | 90.5 | 0/5 |
| 10 | win | 64.0 | 94.4 | 0/4 |
| 11 | win | 80.5 | 88.3 | 0/5 |
| 12 | timeout | 299.8 | 71.0 | 1/5 |
| 13 | win | 64.3 | 87.0 | 0/5 |
| 14 | timeout | 299.8 | 86.3 | 1/3 |
| 15 | win | 182.7 | 83.4 | 0/4 |
| 16 | win | 170.7 | 88.4 | 0/5 |
| 17 | win | 64.0 | 90.7 | 0/5 |
| 18 | win | 134.7 | 87.3 | 0/3 |
| 19 | win | 43.7 | 96.4 | 0/5 |
| 20 | win | 105.3 | 90.2 | 0/3 |


## Batch 2026-08-23 16:35:37 — Director retune v4 (FINAL candidate): escalation 300s, corruption term retired, 20-seed validation

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 18/20 (deaths 1, timeouts 1) | win time min/med/max 56.3/106.1/298.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 157.9 | 87.5 | 0/4 |
| 2 | win | 242.7 | 82.4 | 0/5 |
| 3 | win | 79.7 | 90.1 | 0/5 |
| 4 | win | 298.4 | 87.2 | 0/5 |
| 5 | win | 104.8 | 85.9 | 0/3 |
| 6 | win | 71.7 | 95.9 | 0/3 |
| 7 | win | 116.8 | 91.4 | 0/4 |
| 8 | win | 235.0 | 88.1 | 0/4 |
| 9 | win | 74.1 | 91.6 | 0/5 |
| 10 | win | 209.4 | 87.5 | 0/4 |
| 11 | win | 141.9 | 79.7 | 0/5 |
| 12 | win | 94.4 | 79.1 | 0/5 |
| 13 | win | 66.1 | 88.2 | 0/5 |
| 14 | win | 70.4 | 94.1 | 0/3 |
| 15 | win | 193.6 | 84.5 | 0/4 |
| 16 | timeout | 299.8 | 74.6 | 1/5 |
| 17 | win | 56.3 | 92.0 | 0/5 |
| 18 | death | 109.3 | 82.6 | 1/3 |
| 19 | win | 90.7 | 87.7 | 0/5 |
| 20 | win | 106.1 | 85.7 | 0/3 |

### skill=0.6 — win 18/20 (deaths 1, timeouts 1) | win time min/med/max 54.9/98.1/242.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 121.9 | 89.0 | 0/4 |
| 2 | win | 98.1 | 85.7 | 0/5 |
| 3 | win | 101.3 | 87.5 | 0/5 |
| 4 | win | 242.2 | 87.7 | 0/5 |
| 5 | win | 136.6 | 81.8 | 0/3 |
| 6 | win | 96.0 | 93.7 | 0/3 |
| 7 | win | 82.9 | 93.2 | 0/4 |
| 8 | win | 192.0 | 85.3 | 0/4 |
| 9 | win | 76.3 | 92.4 | 0/5 |
| 10 | win | 75.5 | 92.5 | 0/4 |
| 11 | win | 78.9 | 86.4 | 0/5 |
| 12 | win | 142.4 | 77.1 | 0/5 |
| 13 | win | 74.4 | 87.8 | 0/5 |
| 14 | win | 76.0 | 93.7 | 0/3 |
| 15 | win | 179.0 | 82.6 | 0/4 |
| 16 | timeout | 299.8 | 77.0 | 1/5 |
| 17 | win | 54.9 | 92.9 | 0/5 |
| 18 | win | 104.8 | 88.8 | 0/3 |
| 19 | win | 89.3 | 87.8 | 0/5 |
| 20 | death | 72.5 | 80.9 | 2/3 |

### skill=0.3 — win 19/20 (deaths 1, timeouts 0) | win time min/med/max 54.9/112.0/289.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 126.1 | 89.1 | 0/4 |
| 2 | win | 97.3 | 90.2 | 0/5 |
| 3 | win | 128.0 | 83.9 | 0/5 |
| 4 | win | 225.9 | 87.2 | 0/5 |
| 5 | win | 133.9 | 84.1 | 0/3 |
| 6 | win | 93.6 | 94.2 | 0/3 |
| 7 | win | 112.0 | 90.2 | 0/4 |
| 8 | win | 171.5 | 87.3 | 0/4 |
| 9 | win | 66.4 | 93.6 | 0/5 |
| 10 | win | 73.1 | 93.1 | 0/4 |
| 11 | win | 105.9 | 86.9 | 0/5 |
| 12 | win | 244.6 | 78.3 | 0/5 |
| 13 | win | 60.5 | 90.1 | 0/5 |
| 14 | win | 84.0 | 92.6 | 0/3 |
| 15 | death | 226.9 | 78.8 | 1/4 |
| 16 | win | 273.1 | 80.3 | 0/5 |
| 17 | win | 54.9 | 92.9 | 0/5 |
| 18 | win | 289.6 | 84.0 | 0/3 |
| 19 | win | 61.9 | 92.0 | 0/5 |
| 20 | win | 222.4 | 82.7 | 0/3 |


## Batch 2026-08-23 16:37:29 — rush check on retune v4: shooter-only bot must not win

`runs=10 seed=1 cap=300s terraform=false skills=1`

### skill=1 — win 0/10 (deaths 2, timeouts 8)

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 86.0 | 2/4 |
| 2 | death | 67.1 | 78.0 | 2/5 |
| 3 | timeout | 299.8 | 69.3 | 2/5 |
| 4 | timeout | 299.7 | 55.4 | 2/5 |
| 5 | timeout | 299.7 | 67.8 | 2/3 |
| 6 | timeout | 299.7 | 81.4 | 1/3 |
| 7 | timeout | 299.8 | 80.5 | 1/4 |
| 8 | timeout | 299.7 | 78.4 | 1/4 |
| 9 | death | 36.5 | 88.3 | 5/5 |
| 10 | timeout | 299.6 | 82.8 | 1/4 |


## Batch 2026-08-23 16:43:29 — smoke test: telemetry-enriched JSON sidecar

`runs=2 seed=1 cap=300s terraform=true skills=1`

### skill=1 — win 2/2 (deaths 0, timeouts 0) | win time min/med/max 157.9/242.7/242.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 157.9 | 87.5 | 0/4 |
| 2 | win | 242.7 | 82.4 | 0/5 |


## Batch 2026-08-23 17:29:53 — Bot A* pathfinding for goal seeking (terrain-cost routes; potential field keeps dynamic threats)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 13/20 (deaths 0, timeouts 7) | win time min/med/max 108.3/190.2/284.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 149.4 | 85.8 | 0/4 |
| 2 | timeout | 299.7 | 74.1 | 1/5 |
| 3 | timeout | 299.6 | 71.0 | 2/5 |
| 4 | timeout | 299.7 | 60.6 | 1/5 |
| 5 | win | 193.1 | 86.1 | 0/3 |
| 6 | win | 284.6 | 89.8 | 0/3 |
| 7 | win | 211.5 | 87.2 | 0/4 |
| 8 | win | 108.3 | 91.5 | 0/4 |
| 9 | win | 208.8 | 81.5 | 0/5 |
| 10 | win | 132.0 | 87.4 | 0/4 |
| 11 | win | 220.8 | 92.3 | 0/5 |
| 12 | timeout | 299.7 | 42.6 | 2/5 |
| 13 | timeout | 299.8 | 74.5 | 1/5 |
| 14 | win | 224.6 | 88.2 | 0/3 |
| 15 | timeout | 299.7 | 64.1 | 2/4 |
| 16 | timeout | 299.7 | 68.2 | 1/5 |
| 17 | win | 124.8 | 81.8 | 0/5 |
| 18 | win | 190.2 | 87.5 | 0/3 |
| 19 | win | 141.4 | 76.4 | 0/5 |
| 20 | win | 152.6 | 84.0 | 0/3 |

### skill=0.6 — win 11/20 (deaths 1, timeouts 8) | win time min/med/max 100.0/224.8/263.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 261.9 | 87.0 | 0/4 |
| 2 | timeout | 299.7 | 77.0 | 1/5 |
| 3 | win | 251.0 | 84.2 | 0/5 |
| 4 | timeout | 299.8 | 50.7 | 2/5 |
| 5 | timeout | 299.8 | 84.0 | 2/3 |
| 6 | win | 100.0 | 94.3 | 0/3 |
| 7 | win | 255.2 | 87.9 | 0/4 |
| 8 | win | 130.1 | 90.2 | 0/4 |
| 9 | win | 194.2 | 70.2 | 0/5 |
| 10 | win | 125.9 | 83.2 | 0/4 |
| 11 | win | 263.5 | 92.3 | 0/5 |
| 12 | timeout | 299.8 | 47.2 | 2/5 |
| 13 | win | 224.8 | 77.3 | 0/5 |
| 14 | timeout | 299.7 | 82.0 | 1/3 |
| 15 | timeout | 299.8 | 70.2 | 1/4 |
| 16 | timeout | 299.7 | 68.2 | 1/5 |
| 17 | death | 97.1 | 80.7 | 2/5 |
| 18 | win | 240.6 | 86.2 | 0/3 |
| 19 | win | 131.5 | 83.3 | 0/5 |
| 20 | timeout | 299.7 | 70.1 | 1/3 |

### skill=0.3 — win 6/20 (deaths 1, timeouts 13) | win time min/med/max 109.1/161.6/239.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 109.1 | 91.8 | 0/4 |
| 2 | timeout | 299.7 | 80.2 | 1/5 |
| 3 | timeout | 299.7 | 76.3 | 2/5 |
| 4 | timeout | 299.7 | 61.0 | 2/5 |
| 5 | timeout | 299.8 | 82.2 | 2/3 |
| 6 | win | 161.6 | 92.9 | 0/3 |
| 7 | timeout | 299.7 | 85.4 | 1/4 |
| 8 | timeout | 299.7 | 87.2 | 1/4 |
| 9 | timeout | 299.8 | 74.8 | 1/5 |
| 10 | death | 148.8 | 85.2 | 1/4 |
| 11 | timeout | 299.7 | 88.2 | 1/5 |
| 12 | timeout | 299.7 | 74.2 | 1/5 |
| 13 | win | 239.5 | 79.8 | 0/5 |
| 14 | win | 121.6 | 89.2 | 0/3 |
| 15 | timeout | 299.8 | 52.1 | 3/4 |
| 16 | timeout | 299.6 | 79.7 | 1/5 |
| 17 | win | 183.2 | 79.3 | 0/5 |
| 18 | win | 141.6 | 87.6 | 0/3 |
| 19 | timeout | 299.8 | 79.9 | 1/5 |
| 20 | timeout | 299.8 | 61.0 | 3/3 |


## Batch 2026-08-23 17:33:11 — A* follow fix: stateless nearest-node+lookahead (consume-based follow pulled backward)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 11/20 (deaths 0, timeouts 9) | win time min/med/max 98.7/187.2/293.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 78.0 | 2/4 |
| 2 | timeout | 299.7 | 65.2 | 2/5 |
| 3 | win | 293.9 | 82.3 | 0/5 |
| 4 | timeout | 299.7 | 63.8 | 1/5 |
| 5 | timeout | 299.7 | 78.4 | 2/3 |
| 6 | win | 247.0 | 92.6 | 0/3 |
| 7 | timeout | 299.7 | 84.6 | 1/4 |
| 8 | win | 176.3 | 90.5 | 0/4 |
| 9 | win | 98.7 | 84.0 | 0/5 |
| 10 | timeout | 299.6 | 69.4 | 3/4 |
| 11 | timeout | 299.6 | 82.5 | 1/5 |
| 12 | win | 282.7 | 70.2 | 0/5 |
| 13 | win | 119.2 | 82.4 | 0/5 |
| 14 | win | 149.9 | 83.5 | 0/3 |
| 15 | win | 237.4 | 78.8 | 0/4 |
| 16 | timeout | 299.7 | 65.3 | 2/5 |
| 17 | win | 187.2 | 79.3 | 0/5 |
| 18 | timeout | 299.7 | 82.4 | 1/3 |
| 19 | win | 99.2 | 87.9 | 0/5 |
| 20 | win | 238.7 | 79.2 | 0/3 |

### skill=0.6 — win 9/20 (deaths 2, timeouts 9) | win time min/med/max 75.7/138.7/297.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.6 | 80.8 | 2/4 |
| 2 | death | 284.9 | 64.0 | 2/5 |
| 3 | timeout | 299.6 | 79.2 | 1/5 |
| 4 | death | 96.6 | 56.6 | 4/5 |
| 5 | win | 273.9 | 79.6 | 0/3 |
| 6 | win | 138.7 | 92.8 | 0/3 |
| 7 | timeout | 299.7 | 82.8 | 1/4 |
| 8 | win | 151.8 | 90.0 | 0/4 |
| 9 | timeout | 299.6 | 75.9 | 1/5 |
| 10 | win | 155.5 | 85.5 | 0/4 |
| 11 | win | 107.2 | 80.9 | 0/5 |
| 12 | win | 297.6 | 73.2 | 0/5 |
| 13 | timeout | 299.7 | 77.6 | 1/5 |
| 14 | win | 75.7 | 89.4 | 0/3 |
| 15 | timeout | 299.7 | 75.4 | 1/4 |
| 16 | timeout | 299.7 | 67.3 | 2/5 |
| 17 | timeout | 299.8 | 72.5 | 1/5 |
| 18 | win | 108.0 | 87.5 | 0/3 |
| 19 | win | 97.9 | 88.0 | 0/5 |
| 20 | timeout | 299.7 | 78.1 | 1/3 |

### skill=0.3 — win 5/20 (deaths 2, timeouts 13) | win time min/med/max 74.7/198.7/251.0s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 72.3 | 3/4 |
| 2 | timeout | 299.7 | 69.2 | 1/5 |
| 3 | timeout | 299.6 | 70.0 | 3/5 |
| 4 | timeout | 299.7 | 65.7 | 1/5 |
| 5 | timeout | 299.7 | 85.4 | 2/3 |
| 6 | win | 174.4 | 89.5 | 0/3 |
| 7 | timeout | 299.7 | 83.5 | 1/4 |
| 8 | timeout | 299.6 | 87.9 | 1/4 |
| 9 | death | 108.9 | 83.3 | 2/5 |
| 10 | win | 251.0 | 85.3 | 0/4 |
| 11 | timeout | 299.5 | 90.7 | 1/5 |
| 12 | timeout | 299.6 | 56.5 | 2/5 |
| 13 | timeout | 299.6 | 74.4 | 1/5 |
| 14 | win | 74.7 | 90.0 | 0/3 |
| 15 | timeout | 299.8 | 44.7 | 4/4 |
| 16 | death | 142.5 | 65.9 | 3/5 |
| 17 | timeout | 299.8 | 77.3 | 1/5 |
| 18 | win | 198.7 | 89.0 | 0/3 |
| 19 | win | 220.3 | 86.3 | 0/5 |
| 20 | timeout | 299.6 | 79.6 | 1/3 |


## Batch 2026-08-23 17:44:09 — A* fixed (heap sift-down never descended) + corruption exempt from drain cost — pathfinding validation

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 18/20 (deaths 2, timeouts 0) | win time min/med/max 50.4/103.2/232.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 69.6 | 96.5 | 0/4 |
| 2 | win | 232.6 | 88.7 | 0/5 |
| 3 | win | 127.5 | 81.3 | 0/5 |
| 4 | win | 192.8 | 71.3 | 0/5 |
| 5 | win | 66.4 | 93.6 | 0/3 |
| 6 | win | 68.8 | 97.2 | 0/3 |
| 7 | win | 178.7 | 79.4 | 0/4 |
| 8 | win | 126.4 | 88.4 | 0/4 |
| 9 | win | 78.1 | 92.2 | 0/5 |
| 10 | win | 79.2 | 92.6 | 0/4 |
| 11 | win | 68.3 | 88.1 | 0/5 |
| 12 | win | 211.2 | 78.5 | 0/5 |
| 13 | death | 63.3 | 82.8 | 2/5 |
| 14 | win | 58.9 | 96.3 | 0/3 |
| 15 | win | 200.0 | 79.5 | 0/4 |
| 16 | win | 103.2 | 85.2 | 0/5 |
| 17 | win | 50.4 | 95.0 | 0/5 |
| 18 | win | 121.9 | 88.2 | 0/3 |
| 19 | win | 86.9 | 90.1 | 0/5 |
| 20 | death | 164.6 | 78.3 | 2/3 |

### skill=0.6 — win 18/20 (deaths 1, timeouts 1) | win time min/med/max 45.1/120.5/238.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.4 | 95.0 | 0/4 |
| 2 | win | 238.4 | 87.2 | 0/5 |
| 3 | win | 161.9 | 82.5 | 0/5 |
| 4 | win | 209.1 | 70.2 | 0/5 |
| 5 | win | 179.0 | 84.8 | 0/3 |
| 6 | win | 70.7 | 96.3 | 0/3 |
| 7 | win | 120.5 | 82.3 | 0/4 |
| 8 | win | 169.6 | 87.5 | 0/4 |
| 9 | win | 74.9 | 91.7 | 0/5 |
| 10 | win | 75.2 | 93.1 | 0/4 |
| 11 | win | 57.1 | 93.3 | 0/5 |
| 12 | win | 186.4 | 82.1 | 0/5 |
| 13 | win | 72.3 | 87.3 | 0/5 |
| 14 | win | 61.6 | 96.0 | 0/3 |
| 15 | win | 162.4 | 79.7 | 0/4 |
| 16 | timeout | 299.8 | 87.8 | 1/5 |
| 17 | win | 58.1 | 92.5 | 0/5 |
| 18 | win | 153.1 | 88.3 | 0/3 |
| 19 | win | 45.1 | 96.2 | 0/5 |
| 20 | death | 81.9 | 89.2 | 1/3 |

### skill=0.3 — win 19/20 (deaths 1, timeouts 0) | win time min/med/max 44.3/84.8/201.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.7 | 95.8 | 0/4 |
| 2 | win | 107.2 | 87.1 | 0/5 |
| 3 | win | 89.3 | 88.7 | 0/5 |
| 4 | win | 201.9 | 81.6 | 0/5 |
| 5 | win | 83.2 | 89.9 | 0/3 |
| 6 | win | 84.8 | 94.9 | 0/3 |
| 7 | win | 87.7 | 92.6 | 0/4 |
| 8 | win | 112.5 | 91.0 | 0/4 |
| 9 | win | 67.2 | 93.5 | 0/5 |
| 10 | win | 77.6 | 92.1 | 0/4 |
| 11 | win | 57.6 | 93.3 | 0/5 |
| 12 | win | 201.9 | 84.1 | 0/5 |
| 13 | win | 59.2 | 89.9 | 0/5 |
| 14 | win | 60.5 | 95.8 | 0/3 |
| 15 | death | 39.2 | 85.4 | 4/4 |
| 16 | win | 126.7 | 88.7 | 0/5 |
| 17 | win | 67.2 | 92.3 | 0/5 |
| 18 | win | 112.3 | 88.2 | 0/3 |
| 19 | win | 44.3 | 96.7 | 0/5 |
| 20 | win | 132.0 | 90.0 | 0/3 |


## Batch 2026-08-23 18:11:52 — Skill knob rework: seeded aim jitter + reaction latency replace threat-weight scaling (skill=1 path byte-identical)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 18/20 (deaths 2, timeouts 0) | win time min/med/max 50.4/103.2/232.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 69.6 | 96.5 | 0/4 |
| 2 | win | 232.6 | 88.7 | 0/5 |
| 3 | win | 127.5 | 81.3 | 0/5 |
| 4 | win | 192.8 | 71.3 | 0/5 |
| 5 | win | 66.4 | 93.6 | 0/3 |
| 6 | win | 68.8 | 97.2 | 0/3 |
| 7 | win | 178.7 | 79.4 | 0/4 |
| 8 | win | 126.4 | 88.4 | 0/4 |
| 9 | win | 78.1 | 92.2 | 0/5 |
| 10 | win | 79.2 | 92.6 | 0/4 |
| 11 | win | 68.3 | 88.1 | 0/5 |
| 12 | win | 211.2 | 78.5 | 0/5 |
| 13 | death | 63.3 | 82.8 | 2/5 |
| 14 | win | 58.9 | 96.3 | 0/3 |
| 15 | win | 200.0 | 79.5 | 0/4 |
| 16 | win | 103.2 | 85.2 | 0/5 |
| 17 | win | 50.4 | 95.0 | 0/5 |
| 18 | win | 121.9 | 88.2 | 0/3 |
| 19 | win | 86.9 | 90.1 | 0/5 |
| 20 | death | 164.6 | 78.3 | 2/3 |

### skill=0.6 — win 14/20 (deaths 3, timeouts 3) | win time min/med/max 68.0/145.1/264.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 113.6 | 92.7 | 0/4 |
| 2 | death | 200.7 | 71.8 | 2/5 |
| 3 | death | 102.4 | 84.3 | 2/5 |
| 4 | timeout | 299.7 | 53.0 | 2/5 |
| 5 | win | 76.8 | 92.4 | 0/3 |
| 6 | win | 141.1 | 84.7 | 0/3 |
| 7 | win | 264.6 | 83.8 | 0/4 |
| 8 | win | 184.0 | 88.1 | 0/4 |
| 9 | timeout | 299.8 | 83.1 | 2/5 |
| 10 | win | 235.0 | 87.7 | 0/4 |
| 11 | win | 145.1 | 91.4 | 0/5 |
| 12 | win | 236.6 | 78.9 | 0/5 |
| 13 | win | 83.5 | 84.1 | 0/5 |
| 14 | win | 86.4 | 93.3 | 0/3 |
| 15 | timeout | 299.7 | 78.8 | 1/4 |
| 16 | win | 226.2 | 86.1 | 0/5 |
| 17 | win | 71.2 | 90.0 | 0/5 |
| 18 | win | 212.8 | 88.5 | 0/3 |
| 19 | win | 68.0 | 92.0 | 0/5 |
| 20 | death | 135.0 | 74.8 | 2/3 |

### skill=0.3 — win 6/20 (deaths 8, timeouts 6) | win time min/med/max 124.0/160.0/212.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 133.1 | 88.3 | 0/4 |
| 2 | timeout | 299.8 | 69.7 | 2/5 |
| 3 | death | 167.9 | 71.5 | 3/5 |
| 4 | timeout | 299.8 | 53.5 | 3/5 |
| 5 | death | 60.4 | 91.6 | 1/3 |
| 6 | win | 212.3 | 85.9 | 0/3 |
| 7 | timeout | 299.6 | 82.9 | 1/4 |
| 8 | timeout | 299.7 | 83.4 | 1/4 |
| 9 | win | 124.0 | 85.5 | 0/5 |
| 10 | win | 190.2 | 87.5 | 0/4 |
| 11 | death | 132.8 | 81.0 | 3/5 |
| 12 | death | 236.8 | 68.3 | 1/5 |
| 13 | timeout | 299.8 | 75.4 | 2/5 |
| 14 | death | 73.0 | 89.7 | 1/3 |
| 15 | win | 159.2 | 78.0 | 0/4 |
| 16 | death | 257.0 | 77.6 | 1/5 |
| 17 | death | 82.3 | 80.3 | 2/5 |
| 18 | death | 146.5 | 80.5 | 1/3 |
| 19 | win | 160.0 | 78.8 | 0/5 |
| 20 | timeout | 299.7 | 81.8 | 1/3 |


## Batch 2026-08-23 18:31:24 — Director momentum cap: kill-conversion EMA caps push side (fix healthy-but-stuck misread at low skill)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 45.1/93.9/224.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 74.9 | 96.4 | 0/4 |
| 2 | win | 93.9 | 88.2 | 0/5 |
| 3 | win | 99.7 | 85.9 | 0/5 |
| 4 | win | 224.6 | 83.1 | 0/5 |
| 5 | win | 64.8 | 93.3 | 0/3 |
| 6 | win | 69.3 | 97.3 | 0/3 |
| 7 | win | 117.9 | 90.4 | 0/4 |
| 8 | win | 211.0 | 87.5 | 0/4 |
| 9 | win | 54.7 | 95.8 | 0/5 |
| 10 | win | 81.3 | 91.6 | 0/4 |
| 11 | win | 54.1 | 92.7 | 0/5 |
| 12 | win | 112.5 | 83.0 | 0/5 |
| 13 | win | 84.0 | 86.8 | 0/5 |
| 14 | win | 60.0 | 94.3 | 0/3 |
| 15 | win | 178.4 | 86.4 | 0/4 |
| 16 | win | 110.1 | 90.4 | 0/5 |
| 17 | win | 45.1 | 95.2 | 0/5 |
| 18 | win | 115.2 | 88.7 | 0/3 |
| 19 | win | 46.1 | 96.2 | 0/5 |
| 20 | win | 181.4 | 87.7 | 0/3 |

### skill=0.6 — win 17/20 (deaths 1, timeouts 2) | win time min/med/max 72.0/175.2/297.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 106.1 | 92.5 | 0/4 |
| 2 | win | 176.0 | 85.8 | 0/5 |
| 3 | win | 175.2 | 79.7 | 0/5 |
| 4 | win | 297.6 | 73.7 | 0/5 |
| 5 | win | 76.3 | 91.5 | 0/3 |
| 6 | win | 157.1 | 87.4 | 0/3 |
| 7 | win | 275.8 | 86.8 | 0/4 |
| 8 | win | 196.6 | 86.9 | 0/4 |
| 9 | win | 254.7 | 86.0 | 0/5 |
| 10 | win | 112.0 | 88.3 | 0/4 |
| 11 | win | 192.0 | 85.2 | 0/5 |
| 12 | win | 134.7 | 81.0 | 0/5 |
| 13 | win | 98.1 | 84.8 | 0/5 |
| 14 | win | 122.4 | 89.5 | 0/3 |
| 15 | win | 216.3 | 83.5 | 0/4 |
| 16 | timeout | 299.7 | 85.0 | 1/5 |
| 17 | win | 182.7 | 83.4 | 0/5 |
| 18 | timeout | 299.9 | 81.8 | 1/3 |
| 19 | win | 72.0 | 90.6 | 0/5 |
| 20 | death | 100.4 | 74.6 | 2/3 |

### skill=0.3 — win 9/20 (deaths 7, timeouts 4) | win time min/med/max 74.9/120.8/239.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 163.5 | 90.8 | 0/4 |
| 2 | death | 176.6 | 70.4 | 2/5 |
| 3 | timeout | 299.8 | 74.6 | 2/5 |
| 4 | timeout | 299.8 | 59.2 | 2/5 |
| 5 | win | 74.9 | 91.3 | 0/3 |
| 6 | death | 158.2 | 84.2 | 1/3 |
| 7 | death | 119.5 | 69.3 | 2/4 |
| 8 | win | 212.0 | 85.9 | 0/4 |
| 9 | win | 120.5 | 85.7 | 0/5 |
| 10 | win | 226.2 | 87.8 | 0/4 |
| 11 | death | 189.7 | 80.4 | 3/5 |
| 12 | timeout | 299.8 | 71.0 | 1/5 |
| 13 | win | 120.0 | 80.8 | 0/5 |
| 14 | win | 120.8 | 89.8 | 0/3 |
| 15 | timeout | 299.9 | 67.3 | 2/4 |
| 16 | death | 226.0 | 77.5 | 1/5 |
| 17 | win | 98.9 | 83.8 | 0/5 |
| 18 | win | 239.5 | 83.4 | 0/3 |
| 19 | death | 107.6 | 80.3 | 3/5 |
| 20 | death | 125.3 | 74.2 | 1/3 |


## Batch 2026-08-23 18:33:29 — Director momentum cap v2: asymmetric, opportunity-scaled decay (combo only counts against you when enemies are present)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 44.0/94.9/235.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 80.5 | 96.5 | 0/4 |
| 2 | win | 80.0 | 90.0 | 0/5 |
| 3 | win | 109.3 | 91.9 | 0/5 |
| 4 | win | 235.8 | 74.5 | 0/5 |
| 5 | win | 177.9 | 84.8 | 0/3 |
| 6 | win | 65.6 | 97.3 | 0/3 |
| 7 | win | 89.6 | 92.8 | 0/4 |
| 8 | win | 133.9 | 89.4 | 0/4 |
| 9 | win | 63.5 | 91.3 | 0/5 |
| 10 | win | 94.9 | 91.1 | 0/4 |
| 11 | win | 85.6 | 90.0 | 0/5 |
| 12 | win | 141.9 | 83.7 | 0/5 |
| 13 | win | 58.7 | 90.9 | 0/5 |
| 14 | win | 84.5 | 92.0 | 0/3 |
| 15 | win | 218.4 | 83.8 | 0/4 |
| 16 | win | 207.2 | 89.8 | 0/5 |
| 17 | win | 53.9 | 93.2 | 0/5 |
| 18 | win | 100.3 | 89.0 | 0/3 |
| 19 | win | 44.0 | 96.3 | 0/5 |
| 20 | win | 222.4 | 89.4 | 0/3 |

### skill=0.6 — win 15/20 (deaths 4, timeouts 1) | win time min/med/max 67.5/130.4/244.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.9 | 96.0 | 0/4 |
| 2 | win | 199.2 | 82.3 | 0/5 |
| 3 | death | 209.9 | 69.6 | 3/5 |
| 4 | death | 65.8 | 78.3 | 3/5 |
| 5 | win | 70.7 | 89.8 | 0/3 |
| 6 | win | 96.0 | 89.0 | 0/3 |
| 7 | win | 184.0 | 86.4 | 0/4 |
| 8 | win | 215.2 | 86.6 | 0/4 |
| 9 | win | 88.3 | 89.6 | 0/5 |
| 10 | win | 130.4 | 87.9 | 0/4 |
| 11 | win | 174.7 | 86.9 | 0/5 |
| 12 | death | 207.1 | 78.1 | 1/5 |
| 13 | win | 175.5 | 77.0 | 0/5 |
| 14 | win | 76.0 | 93.2 | 0/3 |
| 15 | timeout | 299.7 | 76.9 | 1/4 |
| 16 | win | 244.8 | 87.0 | 0/5 |
| 17 | win | 67.5 | 90.7 | 0/5 |
| 18 | win | 168.8 | 88.3 | 0/3 |
| 19 | win | 127.5 | 82.3 | 0/5 |
| 20 | death | 79.8 | 72.3 | 3/3 |

### skill=0.3 — win 8/20 (deaths 5, timeouts 7) | win time min/med/max 98.9/132.0/268.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 132.0 | 91.8 | 0/4 |
| 2 | timeout | 299.8 | 73.4 | 1/5 |
| 3 | death | 110.7 | 83.5 | 2/5 |
| 4 | death | 105.0 | 62.8 | 3/5 |
| 5 | win | 98.9 | 86.6 | 0/3 |
| 6 | death | 254.0 | 78.6 | 2/3 |
| 7 | timeout | 299.8 | 64.8 | 2/4 |
| 8 | timeout | 299.8 | 79.7 | 1/4 |
| 9 | win | 261.9 | 80.9 | 0/5 |
| 10 | death | 120.9 | 84.9 | 1/4 |
| 11 | win | 116.5 | 87.2 | 0/5 |
| 12 | timeout | 299.7 | 57.8 | 2/5 |
| 13 | death | 56.5 | 79.5 | 3/5 |
| 14 | win | 130.4 | 88.7 | 0/3 |
| 15 | win | 268.8 | 78.9 | 0/4 |
| 16 | timeout | 299.9 | 71.1 | 2/5 |
| 17 | win | 124.8 | 77.5 | 0/5 |
| 18 | timeout | 299.8 | 84.5 | 1/3 |
| 19 | win | 191.5 | 81.3 | 0/5 |
| 20 | timeout | 299.8 | 72.3 | 2/3 |


## Batch 2026-08-24 09:11:06 — Director Tao income floor: taoScale = baseConcurrent/maxConcurrent (capped 2.5), kills only

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 44.0/94.9/235.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 80.5 | 96.5 | 0/4 |
| 2 | win | 80.0 | 90.0 | 0/5 |
| 3 | win | 109.3 | 91.9 | 0/5 |
| 4 | win | 235.8 | 74.5 | 0/5 |
| 5 | win | 177.9 | 84.8 | 0/3 |
| 6 | win | 65.6 | 97.3 | 0/3 |
| 7 | win | 89.6 | 92.8 | 0/4 |
| 8 | win | 133.9 | 89.4 | 0/4 |
| 9 | win | 63.5 | 91.3 | 0/5 |
| 10 | win | 94.9 | 91.1 | 0/4 |
| 11 | win | 85.6 | 90.0 | 0/5 |
| 12 | win | 141.9 | 83.7 | 0/5 |
| 13 | win | 58.7 | 90.9 | 0/5 |
| 14 | win | 84.5 | 92.0 | 0/3 |
| 15 | win | 218.4 | 83.8 | 0/4 |
| 16 | win | 207.2 | 89.8 | 0/5 |
| 17 | win | 53.9 | 93.2 | 0/5 |
| 18 | win | 100.3 | 89.0 | 0/3 |
| 19 | win | 44.0 | 96.3 | 0/5 |
| 20 | win | 164.6 | 87.1 | 0/3 |

### skill=0.6 — win 16/20 (deaths 2, timeouts 2) | win time min/med/max 67.5/150.4/291.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.9 | 96.0 | 0/4 |
| 2 | win | 199.2 | 82.3 | 0/5 |
| 3 | win | 291.2 | 76.5 | 0/5 |
| 4 | death | 65.8 | 78.3 | 3/5 |
| 5 | win | 70.7 | 89.8 | 0/3 |
| 6 | win | 96.0 | 89.0 | 0/3 |
| 7 | win | 184.0 | 86.4 | 0/4 |
| 8 | win | 268.0 | 86.7 | 0/4 |
| 9 | win | 88.3 | 89.6 | 0/5 |
| 10 | win | 130.4 | 87.9 | 0/4 |
| 11 | win | 150.4 | 87.3 | 0/5 |
| 12 | death | 207.1 | 78.1 | 1/5 |
| 13 | win | 175.5 | 77.0 | 0/5 |
| 14 | win | 76.0 | 93.2 | 0/3 |
| 15 | timeout | 299.7 | 76.9 | 1/4 |
| 16 | win | 228.3 | 84.4 | 0/5 |
| 17 | win | 67.5 | 90.7 | 0/5 |
| 18 | win | 168.8 | 88.3 | 0/3 |
| 19 | win | 124.0 | 83.0 | 0/5 |
| 20 | timeout | 299.6 | 74.3 | 1/3 |

### skill=0.3 — win 10/20 (deaths 5, timeouts 5) | win time min/med/max 93.9/149.6/294.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 130.1 | 92.2 | 0/4 |
| 2 | timeout | 299.7 | 76.1 | 1/5 |
| 3 | death | 110.7 | 83.5 | 2/5 |
| 4 | death | 103.7 | 63.1 | 3/5 |
| 5 | win | 93.9 | 87.1 | 0/3 |
| 6 | win | 202.7 | 82.3 | 0/3 |
| 7 | timeout | 299.8 | 69.4 | 1/4 |
| 8 | win | 294.4 | 88.1 | 0/4 |
| 9 | death | 95.9 | 78.9 | 1/5 |
| 10 | death | 120.9 | 84.9 | 1/4 |
| 11 | win | 116.5 | 87.2 | 0/5 |
| 12 | timeout | 299.7 | 62.4 | 2/5 |
| 13 | death | 56.5 | 79.5 | 3/5 |
| 14 | win | 130.1 | 88.7 | 0/3 |
| 15 | win | 268.8 | 78.9 | 0/4 |
| 16 | timeout | 299.7 | 76.5 | 1/5 |
| 17 | win | 116.5 | 78.6 | 0/5 |
| 18 | win | 277.6 | 88.0 | 0/3 |
| 19 | win | 149.6 | 81.3 | 0/5 |
| 20 | timeout | 299.8 | 72.4 | 2/3 |


## Batch 2026-08-24 09:21:49 — Tao income floor v2: sqrt relief curve (max ~1.63x) — soften seed-9 overfund swing

**VERDICT: rejected — reverted to linear.** Fixes the seed-9 overfund death
(95.9s death -> 267.2s win) exactly as predicted, but trades it for underfunded
timeouts on the slow seeds: skill=0.6 16->14 (seeds 3,16 win->timeout), skill=0.3
10->9 (seeds 6,18 win->timeout; 20 timeout->death). Near-cap seeds need the full
income-neutral payout to break shields inside 300s. Seed 9 is accepted variance.

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 44.0/94.9/235.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 80.5 | 96.5 | 0/4 |
| 2 | win | 80.0 | 90.0 | 0/5 |
| 3 | win | 109.3 | 91.9 | 0/5 |
| 4 | win | 235.8 | 74.5 | 0/5 |
| 5 | win | 177.9 | 84.8 | 0/3 |
| 6 | win | 65.6 | 97.3 | 0/3 |
| 7 | win | 89.6 | 92.8 | 0/4 |
| 8 | win | 133.9 | 89.4 | 0/4 |
| 9 | win | 63.5 | 91.3 | 0/5 |
| 10 | win | 94.9 | 91.1 | 0/4 |
| 11 | win | 85.6 | 90.0 | 0/5 |
| 12 | win | 141.9 | 83.7 | 0/5 |
| 13 | win | 58.7 | 90.9 | 0/5 |
| 14 | win | 84.5 | 92.0 | 0/3 |
| 15 | win | 218.4 | 83.8 | 0/4 |
| 16 | win | 207.2 | 89.8 | 0/5 |
| 17 | win | 53.9 | 93.2 | 0/5 |
| 18 | win | 100.3 | 89.0 | 0/3 |
| 19 | win | 44.0 | 96.3 | 0/5 |
| 20 | win | 196.6 | 90.2 | 0/3 |

### skill=0.6 — win 14/20 (deaths 3, timeouts 3) | win time min/med/max 67.5/130.4/266.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.9 | 96.0 | 0/4 |
| 2 | win | 199.2 | 82.3 | 0/5 |
| 3 | timeout | 299.8 | 77.7 | 2/5 |
| 4 | death | 65.8 | 78.3 | 3/5 |
| 5 | win | 70.7 | 89.8 | 0/3 |
| 6 | win | 96.0 | 89.0 | 0/3 |
| 7 | win | 183.5 | 86.4 | 0/4 |
| 8 | win | 266.7 | 86.5 | 0/4 |
| 9 | win | 88.3 | 89.6 | 0/5 |
| 10 | win | 130.4 | 87.9 | 0/4 |
| 11 | win | 169.1 | 87.1 | 0/5 |
| 12 | death | 207.1 | 78.1 | 1/5 |
| 13 | win | 175.5 | 77.0 | 0/5 |
| 14 | win | 76.0 | 93.2 | 0/3 |
| 15 | timeout | 299.7 | 76.9 | 1/4 |
| 16 | timeout | 299.7 | 85.1 | 1/5 |
| 17 | win | 67.5 | 90.7 | 0/5 |
| 18 | win | 168.8 | 88.3 | 0/3 |
| 19 | win | 127.5 | 82.3 | 0/5 |
| 20 | death | 80.6 | 75.2 | 2/3 |

### skill=0.3 — win 9/20 (deaths 5, timeouts 6) | win time min/med/max 94.9/130.4/269.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 128.8 | 91.8 | 0/4 |
| 2 | timeout | 299.7 | 76.9 | 1/5 |
| 3 | death | 110.7 | 83.5 | 2/5 |
| 4 | death | 103.7 | 63.1 | 3/5 |
| 5 | win | 94.9 | 86.5 | 0/3 |
| 6 | timeout | 299.8 | 84.0 | 1/3 |
| 7 | timeout | 299.8 | 68.4 | 1/4 |
| 8 | win | 269.9 | 87.7 | 0/4 |
| 9 | win | 267.2 | 82.3 | 0/5 |
| 10 | death | 120.9 | 84.9 | 1/4 |
| 11 | win | 116.5 | 87.2 | 0/5 |
| 12 | timeout | 299.7 | 64.9 | 1/5 |
| 13 | death | 56.5 | 79.5 | 3/5 |
| 14 | win | 130.7 | 88.7 | 0/3 |
| 15 | win | 268.8 | 78.9 | 0/4 |
| 16 | timeout | 299.7 | 83.4 | 1/5 |
| 17 | win | 120.0 | 78.4 | 0/5 |
| 18 | timeout | 299.8 | 84.9 | 1/3 |
| 19 | win | 130.4 | 82.3 | 0/5 |
| 20 | death | 261.3 | 72.8 | 2/3 |


## Batch 2026-08-24 09:38:21 — Phase A weapon juice + terrain layer cache — render-only byte-identity check (expect == 09:11 tables)

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 44.0/94.9/235.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 80.5 | 96.5 | 0/4 |
| 2 | win | 80.0 | 90.0 | 0/5 |
| 3 | win | 109.3 | 91.9 | 0/5 |
| 4 | win | 235.8 | 74.5 | 0/5 |
| 5 | win | 177.9 | 84.8 | 0/3 |
| 6 | win | 65.6 | 97.3 | 0/3 |
| 7 | win | 89.6 | 92.8 | 0/4 |
| 8 | win | 133.9 | 89.4 | 0/4 |
| 9 | win | 63.5 | 91.3 | 0/5 |
| 10 | win | 94.9 | 91.1 | 0/4 |
| 11 | win | 85.6 | 90.0 | 0/5 |
| 12 | win | 141.9 | 83.7 | 0/5 |
| 13 | win | 58.7 | 90.9 | 0/5 |
| 14 | win | 84.5 | 92.0 | 0/3 |
| 15 | win | 218.4 | 83.8 | 0/4 |
| 16 | win | 207.2 | 89.8 | 0/5 |
| 17 | win | 53.9 | 93.2 | 0/5 |
| 18 | win | 100.3 | 89.0 | 0/3 |
| 19 | win | 44.0 | 96.3 | 0/5 |
| 20 | win | 164.6 | 87.1 | 0/3 |

### skill=0.6 — win 16/20 (deaths 2, timeouts 2) | win time min/med/max 67.5/150.4/291.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 78.9 | 96.0 | 0/4 |
| 2 | win | 199.2 | 82.3 | 0/5 |
| 3 | win | 291.2 | 76.5 | 0/5 |
| 4 | death | 65.8 | 78.3 | 3/5 |
| 5 | win | 70.7 | 89.8 | 0/3 |
| 6 | win | 96.0 | 89.0 | 0/3 |
| 7 | win | 184.0 | 86.4 | 0/4 |
| 8 | win | 268.0 | 86.7 | 0/4 |
| 9 | win | 88.3 | 89.6 | 0/5 |
| 10 | win | 130.4 | 87.9 | 0/4 |
| 11 | win | 150.4 | 87.3 | 0/5 |
| 12 | death | 207.1 | 78.1 | 1/5 |
| 13 | win | 175.5 | 77.0 | 0/5 |
| 14 | win | 76.0 | 93.2 | 0/3 |
| 15 | timeout | 299.7 | 76.9 | 1/4 |
| 16 | win | 228.3 | 84.4 | 0/5 |
| 17 | win | 67.5 | 90.7 | 0/5 |
| 18 | win | 168.8 | 88.3 | 0/3 |
| 19 | win | 124.0 | 83.0 | 0/5 |
| 20 | timeout | 299.6 | 74.3 | 1/3 |

### skill=0.3 — win 10/20 (deaths 5, timeouts 5) | win time min/med/max 93.9/149.6/294.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 130.1 | 92.2 | 0/4 |
| 2 | timeout | 299.7 | 76.1 | 1/5 |
| 3 | death | 110.7 | 83.5 | 2/5 |
| 4 | death | 103.7 | 63.1 | 3/5 |
| 5 | win | 93.9 | 87.1 | 0/3 |
| 6 | win | 202.7 | 82.3 | 0/3 |
| 7 | timeout | 299.8 | 69.4 | 1/4 |
| 8 | win | 294.4 | 88.1 | 0/4 |
| 9 | death | 95.9 | 78.9 | 1/5 |
| 10 | death | 120.9 | 84.9 | 1/4 |
| 11 | win | 116.5 | 87.2 | 0/5 |
| 12 | timeout | 299.7 | 62.4 | 2/5 |
| 13 | death | 56.5 | 79.5 | 3/5 |
| 14 | win | 130.1 | 88.7 | 0/3 |
| 15 | win | 268.8 | 78.9 | 0/4 |
| 16 | timeout | 299.7 | 76.5 | 1/5 |
| 17 | win | 116.5 | 78.6 | 0/5 |
| 18 | win | 277.6 | 88.0 | 0/3 |
| 19 | win | 149.6 | 81.3 | 0/5 |
| 20 | timeout | 299.8 | 72.4 | 2/3 |


## Batch 2026-08-25 11:28:47 — Roster v11: spitter/splitter/shard/warden + Guardian boss on last anchor (SIM_VERSION 11) — first read vs 09:38 baseline

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 50.1/117.3/275.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 82.7 | 95.5 | 0/4 |
| 2 | win | 147.2 | 87.1 | 0/5 |
| 3 | win | 83.5 | 93.4 | 0/5 |
| 4 | win | 275.5 | 73.6 | 0/5 |
| 5 | win | 117.3 | 86.2 | 0/3 |
| 6 | win | 62.1 | 98.2 | 0/3 |
| 7 | win | 182.4 | 86.6 | 0/4 |
| 8 | win | 127.5 | 90.3 | 0/4 |
| 9 | win | 105.6 | 86.8 | 0/5 |
| 10 | win | 72.3 | 93.3 | 0/4 |
| 11 | win | 57.6 | 92.7 | 0/5 |
| 12 | win | 226.4 | 77.7 | 0/5 |
| 13 | win | 275.5 | 84.0 | 0/5 |
| 14 | win | 58.7 | 95.3 | 0/3 |
| 15 | win | 211.8 | 82.5 | 0/4 |
| 16 | win | 128.8 | 91.2 | 0/5 |
| 17 | win | 64.3 | 90.0 | 0/5 |
| 18 | win | 89.9 | 87.5 | 0/3 |
| 19 | win | 50.1 | 95.6 | 0/5 |
| 20 | win | 142.7 | 91.0 | 0/3 |

### skill=0.6 — win 14/20 (deaths 3, timeouts 3) | win time min/med/max 66.9/146.7/242.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 161.6 | 88.3 | 0/4 |
| 2 | win | 116.0 | 83.5 | 0/5 |
| 3 | timeout | 299.8 | 76.2 | 2/5 |
| 4 | timeout | 299.7 | 66.2 | 0/5 |
| 5 | win | 89.1 | 88.6 | 0/3 |
| 6 | win | 154.7 | 87.0 | 0/3 |
| 7 | death | 77.8 | 80.7 | 2/4 |
| 8 | win | 242.4 | 89.1 | 0/4 |
| 9 | win | 87.7 | 89.2 | 0/5 |
| 10 | win | 217.1 | 88.5 | 0/4 |
| 11 | win | 100.8 | 89.1 | 0/5 |
| 12 | win | 173.4 | 73.4 | 0/5 |
| 13 | win | 146.7 | 82.4 | 0/5 |
| 14 | win | 99.5 | 91.9 | 0/3 |
| 15 | timeout | 299.8 | 74.5 | 1/4 |
| 16 | death | 83.2 | 77.2 | 2/5 |
| 17 | win | 99.5 | 84.4 | 0/5 |
| 18 | win | 231.8 | 88.5 | 0/3 |
| 19 | win | 66.9 | 92.7 | 0/5 |
| 20 | death | 111.2 | 75.2 | 1/3 |

### skill=0.3 — win 4/20 (deaths 13, timeouts 3) | win time min/med/max 99.7/136.8/169.4s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 135.8 | 90.8 | 0/4 |
| 2 | death | 133.7 | 70.3 | 2/5 |
| 3 | timeout | 299.7 | 81.3 | 2/5 |
| 4 | death | 268.7 | 62.4 | 2/5 |
| 5 | death | 161.6 | 82.8 | 1/3 |
| 6 | win | 169.4 | 88.4 | 0/3 |
| 7 | timeout | 299.7 | 73.0 | 1/4 |
| 8 | death | 42.8 | 88.7 | 4/4 |
| 9 | death | 100.9 | 66.9 | 5/5 |
| 10 | death | 58.5 | 84.7 | 2/4 |
| 11 | death | 91.4 | 81.5 | 3/5 |
| 12 | death | 69.7 | 72.7 | 3/5 |
| 13 | death | 173.6 | 69.5 | 3/5 |
| 14 | win | 136.8 | 89.1 | 0/3 |
| 15 | death | 76.4 | 76.8 | 2/4 |
| 16 | timeout | 299.7 | 81.8 | 1/5 |
| 17 | win | 99.7 | 84.5 | 0/5 |
| 18 | death | 68.7 | 83.3 | 1/3 |
| 19 | death | 55.0 | 85.1 | 4/5 |
| 20 | death | 77.9 | 73.4 | 3/3 |


## Batch 2026-08-25 11:35:22 — Roster v11 tune: warden turn-rate facing (flankable), guardian HP budgeted to player DPS (~22s), spitter gate 0.4 + slower cadence, shard/warden dmg down

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 20/20 (deaths 0, timeouts 0) | win time min/med/max 57.9/106.7/248.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 85.6 | 95.1 | 0/4 |
| 2 | win | 113.3 | 86.3 | 0/5 |
| 3 | win | 134.7 | 91.4 | 0/5 |
| 4 | win | 248.3 | 72.1 | 0/5 |
| 5 | win | 72.0 | 91.7 | 0/3 |
| 6 | win | 63.5 | 97.4 | 0/3 |
| 7 | win | 100.5 | 91.5 | 0/4 |
| 8 | win | 106.7 | 90.7 | 0/4 |
| 9 | win | 93.9 | 87.7 | 0/5 |
| 10 | win | 63.2 | 95.0 | 0/4 |
| 11 | win | 72.5 | 91.4 | 0/5 |
| 12 | win | 206.7 | 76.4 | 0/5 |
| 13 | win | 144.3 | 84.1 | 0/5 |
| 14 | win | 65.1 | 94.7 | 0/3 |
| 15 | win | 211.8 | 85.3 | 0/4 |
| 16 | win | 130.1 | 91.2 | 0/5 |
| 17 | win | 91.2 | 82.3 | 0/5 |
| 18 | win | 128.8 | 86.7 | 0/3 |
| 19 | win | 57.9 | 94.0 | 0/5 |
| 20 | win | 177.9 | 90.7 | 0/3 |

### skill=0.6 — win 16/20 (deaths 0, timeouts 4) | win time min/med/max 72.0/196.6/285.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 174.4 | 88.3 | 0/4 |
| 2 | win | 208.6 | 82.2 | 0/5 |
| 3 | timeout | 299.8 | 79.3 | 2/5 |
| 4 | timeout | 299.6 | 75.7 | 1/5 |
| 5 | win | 91.2 | 86.9 | 0/3 |
| 6 | win | 171.5 | 87.5 | 0/3 |
| 7 | win | 240.8 | 80.6 | 0/4 |
| 8 | win | 196.6 | 88.5 | 0/4 |
| 9 | win | 95.2 | 89.5 | 0/5 |
| 10 | win | 236.3 | 88.2 | 0/4 |
| 11 | win | 75.7 | 90.2 | 0/5 |
| 12 | timeout | 299.8 | 75.9 | 1/5 |
| 13 | timeout | 299.8 | 74.0 | 2/5 |
| 14 | win | 109.9 | 91.5 | 0/3 |
| 15 | win | 285.9 | 81.1 | 0/4 |
| 16 | win | 261.4 | 81.8 | 0/5 |
| 17 | win | 165.6 | 81.5 | 0/5 |
| 18 | win | 207.0 | 87.5 | 0/3 |
| 19 | win | 72.0 | 91.0 | 0/5 |
| 20 | win | 272.3 | 84.3 | 0/3 |

### skill=0.3 — win 9/20 (deaths 6, timeouts 5) | win time min/med/max 93.9/135.2/243.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 127.7 | 90.9 | 0/4 |
| 2 | timeout | 299.7 | 82.8 | 1/5 |
| 3 | death | 127.1 | 71.5 | 3/5 |
| 4 | timeout | 299.7 | 67.7 | 2/5 |
| 5 | win | 135.2 | 84.6 | 0/3 |
| 6 | win | 224.0 | 86.7 | 0/3 |
| 7 | win | 243.5 | 75.8 | 0/4 |
| 8 | death | 42.8 | 88.7 | 4/4 |
| 9 | win | 159.2 | 80.2 | 0/5 |
| 10 | death | 61.7 | 83.9 | 2/4 |
| 11 | win | 212.3 | 85.5 | 0/5 |
| 12 | death | 157.5 | 55.9 | 2/5 |
| 13 | death | 86.3 | 75.6 | 2/5 |
| 14 | win | 120.5 | 90.3 | 0/3 |
| 15 | timeout | 299.7 | 71.7 | 1/4 |
| 16 | timeout | 299.7 | 79.9 | 1/5 |
| 17 | win | 93.9 | 86.2 | 0/5 |
| 18 | win | 119.2 | 84.1 | 0/3 |
| 19 | death | 55.0 | 85.1 | 4/5 |
| 20 | timeout | 299.7 | 76.5 | 1/3 |


## Mastery reweight 2026-08-26 — experience plan Phase 2 item 10 (shared numbers only; SIM UNCHANGED)

Weights: apm 0.18→0.08, kpm 0.15→0.10, new grace 0.15 (0.5·purified-tiles/min ÷ 300 + 0.5·(1 − damageTaken ÷ 200)).
acc 0.22, surv 0.20, div 0.10, territory 0.15 unchanged. Bands from this 30-run probe: purified/min 190–530, damageTaken 0–240.
Sim untouched — golden token unchanged, `npm test` 15/15. This moves the SCORE, not the game.

`probe: runs=10/skill seed=1..10 cap=300s terraform=true skills=1,0.6,0.3`

| skill | mastery before | after | Δ | after range | mean grace |
|---|---|---|---|---|---|
| 1 | 90.3 | 90.7 | 0.4 | 78–97 | 0.9 |
| 0.6 | 82.9 | 79.2 | -3.7 | 73–95 | 0.7 |
| 0.3 | 77.1 | 71.3 | -5.8 | 54–87 | 0.5 |

Spread across all 30 runs widens 62–96 → 54–97: activity and body count no longer flatten the top, and the skill tiers separate
(1 → 90.7, 0.6 → 79.2, 0.3 → 71.3, previously 90.3 / 82.9 / 77.1).

| skill | seed | outcome | t (s) | purified | dmg taken | grace | mastery |
|---|---|---|---|---|---|---|---|
| 1 | 1 | victory | 85.6 | 680 | 34 | 0.915 | 96 |
| 1 | 2 | victory | 113.3 | 725 | 10 | 0.975 | 97 |
| 1 | 3 | victory | 134.7 | 796 | 66 | 0.835 | 82 |
| 1 | 4 | victory | 248.3 | 1388 | 140.3 | 0.649 | 78 |
| 1 | 5 | victory | 72 | 440 | 0 | 1 | 91 |
| 1 | 6 | victory | 63.5 | 269 | 0 | 0.924 | 95 |
| 1 | 7 | victory | 100.5 | 826 | 30 | 0.925 | 88 |
| 1 | 8 | victory | 106.7 | 673 | 25 | 0.938 | 89 |
| 1 | 9 | victory | 93.9 | 737 | 12 | 0.97 | 94 |
| 1 | 10 | victory | 63.2 | 561 | 0 | 1 | 97 |
| 0.6 | 1 | victory | 174.4 | 688 | 110 | 0.619 | 79 |
| 0.6 | 2 | victory | 208.5 | 939 | 103.5 | 0.692 | 76 |
| 0.6 | 3 | timeout | 299.8 | 1192 | 136.4 | 0.557 | 73 |
| 0.6 | 4 | timeout | 299.6 | 1441 | 140 | 0.631 | 76 |
| 0.6 | 5 | victory | 91.2 | 513 | 30.3 | 0.924 | 91 |
| 0.6 | 6 | victory | 171.5 | 644 | 156.4 | 0.485 | 74 |
| 0.6 | 7 | victory | 240.8 | 1164 | 186 | 0.518 | 73 |
| 0.6 | 8 | victory | 196.5 | 881 | 151.3 | 0.57 | 74 |
| 0.6 | 9 | victory | 95.2 | 705 | 15.5 | 0.961 | 95 |
| 0.6 | 10 | victory | 236.3 | 901 | 77 | 0.689 | 81 |
| 0.3 | 1 | victory | 127.7 | 883 | 98 | 0.755 | 87 |
| 0.3 | 2 | timeout | 299.7 | 1281 | 218 | 0.427 | 75 |
| 0.3 | 3 | gameover | 127 | 514 | 225 | 0.405 | 64 |
| 0.3 | 4 | timeout | 299.7 | 984 | 208 | 0.328 | 64 |
| 0.3 | 5 | victory | 135.2 | 529 | 95.9 | 0.652 | 79 |
| 0.3 | 6 | victory | 224 | 700 | 222 | 0.313 | 72 |
| 0.3 | 7 | victory | 243.5 | 1072 | 236.5 | 0.44 | 68 |
| 0.3 | 8 | gameover | 42.8 | 78 | 142 | 0.327 | 54 |
| 0.3 | 9 | victory | 159.2 | 859 | 151.2 | 0.622 | 80 |
| 0.3 | 10 | gameover | 61.7 | 300 | 124 | 0.676 | 70 |

## Batch 2026-08-26 15:15:30 — Phase 4 batch step 1/6 ISOLATED: corruption+lava explosion guard fixed (world.js _react lo=LAVA/hi=CORRUPTION; dead since first commit). SIM_VERSION 11 -> 12. Paired vs 2026-08-25 11:35 v11 baseline (20/16/9, medians 106.7/196.6/135.2).

`runs=20 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 19/20 (deaths 0, timeouts 1) | win time min/med/max 50.9/128.8/236.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 144.0 | 88.6 | 0/4 |
| 2 | win | 166.7 | 86.9 | 0/5 |
| 3 | win | 134.7 | 91.4 | 0/5 |
| 4 | win | 163.2 | 83.4 | 0/5 |
| 5 | win | 72.0 | 91.7 | 0/3 |
| 6 | win | 63.5 | 97.4 | 0/3 |
| 7 | win | 100.5 | 91.5 | 0/4 |
| 8 | win | 156.3 | 85.3 | 0/4 |
| 9 | win | 80.3 | 90.3 | 0/5 |
| 10 | win | 63.5 | 94.9 | 0/4 |
| 11 | win | 168.6 | 82.0 | 0/5 |
| 12 | timeout | 299.8 | 72.1 | 1/5 |
| 13 | win | 101.1 | 84.2 | 0/5 |
| 14 | win | 50.9 | 96.2 | 0/3 |
| 15 | win | 236.3 | 85.8 | 0/4 |
| 16 | win | 130.1 | 91.2 | 0/5 |
| 17 | win | 91.2 | 85.0 | 0/5 |
| 18 | win | 128.8 | 86.7 | 0/3 |
| 19 | win | 57.9 | 94.0 | 0/5 |
| 20 | win | 177.9 | 88.9 | 0/3 |

### skill=0.6 — win 15/20 (deaths 2, timeouts 3) | win time min/med/max 72.0/158.7/297.6s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 102.9 | 93.8 | 0/4 |
| 2 | win | 169.1 | 86.7 | 0/5 |
| 3 | timeout | 299.8 | 79.5 | 2/5 |
| 4 | win | 272.0 | 81.6 | 0/5 |
| 5 | win | 91.2 | 86.9 | 0/3 |
| 6 | win | 211.8 | 86.3 | 0/3 |
| 7 | win | 240.8 | 80.6 | 0/4 |
| 8 | win | 158.7 | 88.2 | 0/4 |
| 9 | win | 109.9 | 89.1 | 0/5 |
| 10 | win | 124.8 | 86.9 | 0/4 |
| 11 | win | 200.3 | 79.5 | 0/5 |
| 12 | timeout | 299.8 | 75.7 | 1/5 |
| 13 | death | 57.7 | 80.2 | 3/5 |
| 14 | win | 85.9 | 92.3 | 0/3 |
| 15 | win | 267.8 | 82.1 | 0/4 |
| 16 | win | 297.6 | 85.0 | 0/5 |
| 17 | win | 102.9 | 83.2 | 0/5 |
| 18 | death | 89.9 | 77.8 | 2/3 |
| 19 | win | 72.0 | 91.0 | 0/5 |
| 20 | timeout | 299.7 | 72.4 | 1/3 |

### skill=0.3 — win 7/20 (deaths 8, timeouts 5) | win time min/med/max 86.9/135.2/243.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | death | 93.5 | 91.4 | 2/4 |
| 2 | win | 154.7 | 79.9 | 0/5 |
| 3 | death | 127.1 | 71.5 | 3/5 |
| 4 | timeout | 299.7 | 68.2 | 1/5 |
| 5 | win | 135.2 | 84.6 | 0/3 |
| 6 | win | 200.3 | 84.0 | 0/3 |
| 7 | win | 243.5 | 75.8 | 0/4 |
| 8 | death | 122.2 | 76.6 | 3/4 |
| 9 | death | 127.4 | 63.6 | 4/5 |
| 10 | death | 60.8 | 83.6 | 2/4 |
| 11 | win | 103.2 | 87.2 | 0/5 |
| 12 | timeout | 299.8 | 42.9 | 2/5 |
| 13 | timeout | 299.8 | 73.9 | 2/5 |
| 14 | win | 86.9 | 92.6 | 0/3 |
| 15 | timeout | 299.7 | 67.6 | 2/4 |
| 16 | timeout | 299.8 | 80.9 | 1/5 |
| 17 | win | 100.0 | 85.2 | 0/5 |
| 18 | death | 148.6 | 73.8 | 2/3 |
| 19 | death | 55.0 | 85.1 | 4/5 |
| 20 | death | 127.5 | 71.0 | 2/3 |


### Addendum 2026-08-26 — lava-guard batch above is NOISE, not a regression

The 15:15 table reads -1/-1/-2 vs the v11 baseline, which looks like a tax. It
is not. Two things make the single-batch read unusable here:

1. **Most seeds re-roll.** The guard fix changes tile state, so every run that
   has any explosion diverges into a different run from that moment — different
   spawner draws, different enemy AI. Seeds with zero explosions (3, 5, 7, 19 at
   skill 0.3) are byte-identical to the baseline. ~15 of 20 seeds diverged, and
   at skill 0.3 the baseline is a 45% coin flip, so 1σ ≈ 1.9 wins. A 2-win swing
   is inside one sigma.
2. **The blast never touches the player.** Instrumented `player.hurt` on the
   three flipped seeds (1, 9, 18 at skill 0.3): `blastDmgToPlayer = 0` on all of
   them. Explosions fire out in the map where spreading corruption meets a
   natural lava pool, far from the bot — the 12-damage/80px branch effectively
   does not fire in bot play. The flips are divergence, not difficulty.
   `_clearRadius` collateral audited too: it overwrites only corruption and lava
   (13/2, 2/1, 3/1 tiles on seeds 1/2/4) — it never ate the bot's water.

**Independent sample, seeds 21-40, same code both sides:**

| skill | BASE (v11) | FIXED (v12) |
|---|---|---|
| 1 | 20/20, med 86.9s | 20/20, med 70.9s |
| 0.6 | 18/20 (1d,1t), med 129.3s | 18/20 (0d,2t), med 113.3s |
| 0.3 | 13/20 (3d,4t), med 123.5s | 14/20 (1d,5t), med 125.6s |

**Pooled over 40 seeds** (1-20 + 21-40): skill 1 40/40 → 39/40, skill 0.6
34/40 → 33/40, skill 0.3 22/40 → 21/40. Deaths at the floor identical (9 → 9).
-1 win at every level with the sign of the median going the other way (faster on
21-40) is the signature of noise. **Verdict: balance-neutral, gate passed.**

Lesson for the remaining five changes in the Phase 4 batch: any edit that
perturbs tile state re-rolls most seeds, so a 20-seed single batch cannot resolve
a ±2 effect. Read them against 40 seeds, and treat the per-seed identical rows as
the control group.

## Batch 2026-08-26 15:38:46 — Phase 4 sim batch v12: spawn floor 0 with no anchors, corruption-born spawns, Keeper enrage, capstones + focus dividend, bot warden flank

`runs=40 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 37/40 (deaths 0, timeouts 3) | win time min/med/max 59.5/95.7/280.3s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 85.3 | 95.7 | 0/4 |
| 2 | win | 120.8 | 87.2 | 0/5 |
| 3 | win | 204.8 | 81.4 | 0/5 |
| 4 | win | 222.4 | 72.5 | 0/5 |
| 5 | win | 95.7 | 88.3 | 0/3 |
| 6 | win | 61.1 | 96.9 | 0/3 |
| 7 | win | 242.2 | 83.8 | 0/4 |
| 8 | win | 280.3 | 85.4 | 0/4 |
| 9 | win | 131.2 | 84.8 | 0/5 |
| 10 | win | 91.2 | 90.1 | 0/4 |
| 11 | win | 91.5 | 87.7 | 0/5 |
| 12 | win | 188.0 | 84.8 | 0/5 |
| 13 | timeout | 299.7 | 74.7 | 2/5 |
| 14 | win | 76.5 | 94.1 | 0/3 |
| 15 | timeout | 299.7 | 72.2 | 1/4 |
| 16 | timeout | 299.6 | 87.8 | 1/5 |
| 17 | win | 82.1 | 88.5 | 0/5 |
| 18 | win | 133.3 | 88.5 | 0/3 |
| 19 | win | 69.9 | 92.1 | 0/5 |
| 20 | win | 189.6 | 89.2 | 0/3 |
| 21 | win | 82.4 | 81.7 | 0/3 |
| 22 | win | 203.5 | 82.6 | 0/3 |
| 23 | win | 79.5 | 92.8 | 0/5 |
| 24 | win | 134.4 | 88.6 | 0/5 |
| 25 | win | 80.8 | 89.7 | 0/4 |
| 26 | win | 116.3 | 94.0 | 0/3 |
| 27 | win | 176.3 | 79.8 | 0/4 |
| 28 | win | 88.5 | 89.6 | 0/5 |
| 29 | win | 92.8 | 87.5 | 0/4 |
| 30 | win | 228.0 | 91.4 | 0/5 |
| 31 | win | 68.0 | 92.6 | 0/5 |
| 32 | win | 59.5 | 96.3 | 0/3 |
| 33 | win | 132.0 | 77.2 | 0/5 |
| 34 | win | 93.9 | 95.9 | 0/5 |
| 35 | win | 101.6 | 89.9 | 0/3 |
| 36 | win | 69.3 | 94.9 | 0/3 |
| 37 | win | 120.0 | 86.5 | 0/3 |
| 38 | win | 146.4 | 86.6 | 0/5 |
| 39 | win | 65.9 | 93.5 | 0/3 |
| 40 | win | 80.5 | 94.4 | 0/5 |

### skill=0.6 — win 21/40 (deaths 3, timeouts 16) | win time min/med/max 70.7/124.3/297.1s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 120.5 | 89.8 | 0/4 |
| 2 | timeout | 299.7 | 75.3 | 1/5 |
| 3 | timeout | 299.7 | 86.6 | 2/5 |
| 4 | timeout | 299.7 | 66.5 | 1/5 |
| 5 | win | 147.5 | 84.3 | 0/3 |
| 6 | win | 123.2 | 87.9 | 0/3 |
| 7 | win | 184.3 | 86.1 | 0/4 |
| 8 | timeout | 299.8 | 79.9 | 1/4 |
| 9 | timeout | 299.8 | 70.6 | 2/5 |
| 10 | win | 139.2 | 86.2 | 0/4 |
| 11 | win | 143.2 | 81.4 | 0/5 |
| 12 | timeout | 299.7 | 73.1 | 1/5 |
| 13 | death | 97.1 | 71.8 | 3/5 |
| 14 | win | 154.4 | 89.2 | 0/3 |
| 15 | timeout | 299.7 | 70.1 | 1/4 |
| 16 | timeout | 299.8 | 83.5 | 1/5 |
| 17 | win | 120.0 | 80.7 | 0/5 |
| 18 | win | 193.4 | 86.1 | 0/3 |
| 19 | win | 131.7 | 82.1 | 0/5 |
| 20 | timeout | 299.7 | 78.4 | 1/3 |
| 21 | win | 144.6 | 83.2 | 0/3 |
| 22 | death | 73.9 | 82.2 | 2/3 |
| 23 | win | 70.7 | 90.5 | 0/5 |
| 24 | timeout | 299.7 | 74.1 | 2/5 |
| 25 | win | 81.1 | 89.1 | 0/4 |
| 26 | timeout | 299.8 | 91.6 | 1/3 |
| 27 | timeout | 299.6 | 85.0 | 1/4 |
| 28 | win | 142.4 | 85.2 | 0/5 |
| 29 | timeout | 299.8 | 75.4 | 1/4 |
| 30 | timeout | 299.8 | 76.1 | 1/5 |
| 31 | win | 118.9 | 87.9 | 0/5 |
| 32 | win | 120.8 | 92.6 | 0/3 |
| 33 | timeout | 299.8 | 48.2 | 3/5 |
| 34 | win | 87.7 | 93.2 | 0/5 |
| 35 | win | 88.3 | 92.2 | 0/3 |
| 36 | win | 297.1 | 80.2 | 0/3 |
| 37 | death | 49.5 | 83.2 | 3/3 |
| 38 | win | 111.5 | 79.0 | 0/5 |
| 39 | win | 124.3 | 91.7 | 0/3 |
| 40 | timeout | 299.7 | 89.7 | 2/5 |

### skill=0.3 — win 20/40 (deaths 11, timeouts 9) | win time min/med/max 94.4/217.9/295.5s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 88.2 | 2/4 |
| 2 | death | 115.7 | 63.5 | 3/5 |
| 3 | timeout | 299.7 | 73.5 | 2/5 |
| 4 | death | 127.8 | 56.0 | 2/5 |
| 5 | win | 105.9 | 87.0 | 0/3 |
| 6 | win | 141.9 | 87.4 | 0/3 |
| 7 | win | 251.2 | 79.0 | 0/4 |
| 8 | timeout | 299.7 | 84.2 | 1/4 |
| 9 | win | 295.5 | 81.1 | 0/5 |
| 10 | win | 251.0 | 85.3 | 0/4 |
| 11 | win | 276.0 | 83.4 | 0/5 |
| 12 | death | 80.1 | 70.0 | 3/5 |
| 13 | death | 106.2 | 63.2 | 4/5 |
| 14 | win | 145.6 | 89.2 | 0/3 |
| 15 | timeout | 299.7 | 63.5 | 1/4 |
| 16 | timeout | 299.7 | 75.6 | 1/5 |
| 17 | win | 282.4 | 81.4 | 0/5 |
| 18 | death | 72.3 | 84.1 | 1/3 |
| 19 | win | 140.6 | 79.9 | 0/5 |
| 20 | death | 216.9 | 72.6 | 1/3 |
| 21 | win | 223.2 | 76.0 | 0/3 |
| 22 | timeout | 299.7 | 83.8 | 1/3 |
| 23 | death | 93.3 | 83.0 | 3/5 |
| 24 | timeout | 299.7 | 79.0 | 2/5 |
| 25 | win | 128.3 | 89.4 | 0/4 |
| 26 | win | 286.2 | 92.1 | 0/3 |
| 27 | timeout | 299.7 | 71.1 | 2/4 |
| 28 | win | 217.9 | 86.1 | 0/5 |
| 29 | death | 25.5 | 91.7 | 4/4 |
| 30 | death | 56.7 | 83.7 | 3/5 |
| 31 | win | 114.7 | 86.8 | 0/5 |
| 32 | win | 94.4 | 93.3 | 0/3 |
| 33 | timeout | 299.7 | 52.9 | 2/5 |
| 34 | win | 188.6 | 90.6 | 0/5 |
| 35 | win | 264.8 | 88.8 | 0/3 |
| 36 | death | 151.3 | 80.2 | 2/3 |
| 37 | win | 223.8 | 85.5 | 0/3 |
| 38 | win | 193.9 | 88.4 | 0/5 |
| 39 | win | 161.6 | 90.7 | 0/3 |
| 40 | death | 172.0 | 87.5 | 1/5 |


## Batch 2026-08-26 15:43:50 — Phase 4 sim batch v12 RE-RUN after the flank fix (flank applied outside the goal-pull gate, range 430->260): spawn floor 0 with no anchors, corruption-born spawns, Keeper enrage, capstones + focus dividend, bot warden flank

`runs=40 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 37/40 (deaths 1, timeouts 2) | win time min/med/max 59.5/101.6/270.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 85.3 | 95.7 | 0/4 |
| 2 | win | 116.5 | 87.0 | 0/5 |
| 3 | win | 184.8 | 80.5 | 0/5 |
| 4 | win | 227.8 | 73.1 | 0/5 |
| 5 | win | 95.7 | 88.3 | 0/3 |
| 6 | win | 61.1 | 96.9 | 0/3 |
| 7 | win | 204.8 | 80.1 | 0/4 |
| 8 | timeout | 299.8 | 74.6 | 3/4 |
| 9 | win | 152.8 | 85.7 | 0/5 |
| 10 | win | 91.2 | 90.1 | 0/4 |
| 11 | win | 90.7 | 87.7 | 0/5 |
| 12 | win | 216.0 | 85.3 | 0/5 |
| 13 | win | 270.2 | 78.3 | 0/5 |
| 14 | win | 76.5 | 94.1 | 0/3 |
| 15 | timeout | 299.7 | 66.9 | 2/4 |
| 16 | death | 135.3 | 78.6 | 1/5 |
| 17 | win | 81.6 | 88.6 | 0/5 |
| 18 | win | 133.3 | 89.0 | 0/3 |
| 19 | win | 69.9 | 92.1 | 0/5 |
| 20 | win | 189.6 | 89.2 | 0/3 |
| 21 | win | 82.4 | 81.7 | 0/3 |
| 22 | win | 212.0 | 83.1 | 0/3 |
| 23 | win | 79.5 | 92.8 | 0/5 |
| 24 | win | 151.8 | 88.5 | 0/5 |
| 25 | win | 82.9 | 89.4 | 0/4 |
| 26 | win | 116.3 | 94.0 | 0/3 |
| 27 | win | 177.1 | 81.9 | 0/4 |
| 28 | win | 126.9 | 87.0 | 0/5 |
| 29 | win | 92.8 | 87.5 | 0/4 |
| 30 | win | 165.6 | 89.5 | 0/5 |
| 31 | win | 68.0 | 92.6 | 0/5 |
| 32 | win | 59.5 | 96.3 | 0/3 |
| 33 | win | 132.0 | 77.2 | 0/5 |
| 34 | win | 93.9 | 95.9 | 0/5 |
| 35 | win | 101.6 | 89.9 | 0/3 |
| 36 | win | 69.3 | 94.9 | 0/3 |
| 37 | win | 120.0 | 86.5 | 0/3 |
| 38 | win | 117.6 | 87.0 | 0/5 |
| 39 | win | 65.9 | 93.5 | 0/3 |
| 40 | win | 80.5 | 94.4 | 0/5 |

### skill=0.6 — win 27/40 (deaths 0, timeouts 13) | win time min/med/max 70.7/126.7/273.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 120.5 | 89.8 | 0/4 |
| 2 | win | 268.6 | 76.0 | 0/5 |
| 3 | timeout | 299.7 | 84.8 | 2/5 |
| 4 | timeout | 299.7 | 69.4 | 1/5 |
| 5 | win | 189.9 | 84.5 | 0/3 |
| 6 | win | 123.2 | 87.9 | 0/3 |
| 7 | timeout | 299.7 | 84.8 | 1/4 |
| 8 | win | 264.6 | 83.5 | 0/4 |
| 9 | timeout | 299.7 | 68.8 | 1/5 |
| 10 | win | 220.8 | 85.9 | 0/4 |
| 11 | win | 135.2 | 81.1 | 0/5 |
| 12 | win | 273.9 | 72.6 | 0/5 |
| 13 | win | 137.1 | 77.1 | 0/5 |
| 14 | win | 117.9 | 88.9 | 0/3 |
| 15 | timeout | 299.7 | 71.2 | 1/4 |
| 16 | win | 249.1 | 82.8 | 0/5 |
| 17 | win | 117.6 | 80.6 | 0/5 |
| 18 | win | 204.6 | 86.1 | 0/3 |
| 19 | win | 126.7 | 82.3 | 0/5 |
| 20 | timeout | 299.8 | 80.1 | 1/3 |
| 21 | win | 113.9 | 82.7 | 0/3 |
| 22 | timeout | 299.8 | 76.6 | 1/3 |
| 23 | win | 70.7 | 90.5 | 0/5 |
| 24 | win | 253.1 | 72.0 | 0/5 |
| 25 | win | 77.6 | 89.8 | 0/4 |
| 26 | timeout | 299.8 | 88.5 | 1/3 |
| 27 | timeout | 299.7 | 81.8 | 1/4 |
| 28 | win | 189.4 | 85.3 | 0/5 |
| 29 | timeout | 299.7 | 76.8 | 1/4 |
| 30 | timeout | 299.7 | 78.3 | 1/5 |
| 31 | win | 120.5 | 87.5 | 0/5 |
| 32 | win | 120.8 | 92.6 | 0/3 |
| 33 | timeout | 299.7 | 65.4 | 2/5 |
| 34 | win | 87.7 | 93.2 | 0/5 |
| 35 | win | 88.3 | 92.2 | 0/3 |
| 36 | timeout | 299.8 | 75.8 | 2/3 |
| 37 | win | 157.9 | 84.8 | 0/3 |
| 38 | win | 111.5 | 79.0 | 0/5 |
| 39 | win | 116.3 | 91.4 | 0/3 |
| 40 | win | 203.5 | 91.0 | 0/5 |

### skill=0.3 — win 20/40 (deaths 7, timeouts 13) | win time min/med/max 94.4/207.2/294.7s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | timeout | 299.7 | 88.2 | 2/4 |
| 2 | death | 118.6 | 62.7 | 3/5 |
| 3 | timeout | 299.7 | 73.0 | 2/5 |
| 4 | timeout | 299.7 | 68.0 | 0/5 |
| 5 | win | 105.9 | 87.0 | 0/3 |
| 6 | win | 141.9 | 87.4 | 0/3 |
| 7 | win | 266.4 | 80.2 | 0/4 |
| 8 | timeout | 299.8 | 83.1 | 1/4 |
| 9 | timeout | 299.8 | 80.7 | 2/5 |
| 10 | timeout | 299.7 | 85.5 | 1/4 |
| 11 | timeout | 299.7 | 83.1 | 1/5 |
| 12 | death | 80.1 | 70.0 | 3/5 |
| 13 | win | 274.4 | 71.8 | 0/5 |
| 14 | win | 225.4 | 88.9 | 0/3 |
| 15 | timeout | 299.7 | 61.4 | 2/4 |
| 16 | timeout | 299.6 | 78.3 | 1/5 |
| 17 | timeout | 299.7 | 74.7 | 1/5 |
| 18 | death | 72.3 | 84.1 | 1/3 |
| 19 | win | 130.1 | 79.4 | 0/5 |
| 20 | win | 260.3 | 77.5 | 0/3 |
| 21 | death | 121.9 | 71.7 | 2/3 |
| 22 | win | 294.7 | 89.1 | 0/3 |
| 23 | death | 93.3 | 83.0 | 3/5 |
| 24 | win | 283.0 | 80.7 | 0/5 |
| 25 | win | 145.9 | 88.9 | 0/4 |
| 26 | timeout | 299.8 | 86.9 | 1/3 |
| 27 | timeout | 299.6 | 75.7 | 1/4 |
| 28 | win | 207.2 | 86.1 | 0/5 |
| 29 | death | 25.5 | 91.7 | 4/4 |
| 30 | death | 56.7 | 83.7 | 3/5 |
| 31 | win | 114.7 | 86.8 | 0/5 |
| 32 | win | 94.4 | 93.3 | 0/3 |
| 33 | timeout | 299.7 | 52.6 | 3/5 |
| 34 | win | 188.6 | 90.6 | 0/5 |
| 35 | win | 215.8 | 86.7 | 0/3 |
| 36 | win | 235.8 | 83.7 | 0/3 |
| 37 | win | 177.1 | 83.7 | 0/3 |
| 38 | win | 214.4 | 86.3 | 0/5 |
| 39 | win | 183.5 | 92.1 | 0/3 |
| 40 | win | 167.0 | 89.3 | 0/5 |


## Batch 2026-08-26 15:51:22 — Phase 4 sim batch v12 FINAL: spawn floor 0 with no anchors, corruption-born spawns, Keeper enrage, capstones + focus dividend; bot retuned for born spawns (soft objective pull, siege gate 420->260, warden flank outside the gate)

`runs=40 seed=1 cap=300s terraform=true skills=1,0.6,0.3`

### skill=1 — win 39/40 (deaths 1, timeouts 0) | win time min/med/max 49.3/76.5/267.8s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 82.1 | 96.5 | 0/4 |
| 2 | win | 104.0 | 88.1 | 0/5 |
| 3 | win | 170.7 | 91.3 | 0/5 |
| 4 | win | 267.8 | 71.0 | 0/5 |
| 5 | win | 57.1 | 93.7 | 0/3 |
| 6 | win | 82.1 | 95.7 | 0/3 |
| 7 | win | 131.5 | 87.4 | 0/4 |
| 8 | win | 216.8 | 85.1 | 0/4 |
| 9 | win | 64.8 | 95.2 | 0/5 |
| 10 | win | 67.7 | 94.2 | 0/4 |
| 11 | win | 78.1 | 91.8 | 0/5 |
| 12 | win | 170.7 | 81.8 | 0/5 |
| 13 | win | 92.0 | 85.2 | 0/5 |
| 14 | win | 49.3 | 95.9 | 0/3 |
| 15 | win | 134.7 | 84.7 | 0/4 |
| 16 | win | 240.6 | 88.6 | 0/5 |
| 17 | win | 68.0 | 90.3 | 0/5 |
| 18 | win | 98.4 | 88.3 | 0/3 |
| 19 | win | 68.8 | 92.0 | 0/5 |
| 20 | win | 89.3 | 91.4 | 0/3 |
| 21 | win | 68.5 | 87.8 | 0/3 |
| 22 | win | 82.9 | 91.0 | 0/3 |
| 23 | win | 60.8 | 93.6 | 0/5 |
| 24 | win | 100.8 | 89.3 | 0/5 |
| 25 | win | 56.5 | 95.0 | 0/4 |
| 26 | win | 55.5 | 97.8 | 0/3 |
| 27 | death | 83.6 | 84.0 | 1/4 |
| 28 | win | 61.6 | 93.1 | 0/5 |
| 29 | win | 63.5 | 94.0 | 0/4 |
| 30 | win | 199.8 | 87.7 | 0/5 |
| 31 | win | 76.5 | 93.3 | 0/5 |
| 32 | win | 56.3 | 97.1 | 0/3 |
| 33 | win | 129.3 | 76.9 | 0/5 |
| 34 | win | 64.8 | 97.4 | 0/5 |
| 35 | win | 55.2 | 96.6 | 0/3 |
| 36 | win | 64.3 | 95.4 | 0/3 |
| 37 | win | 62.9 | 90.4 | 0/3 |
| 38 | win | 71.7 | 91.1 | 0/5 |
| 39 | win | 70.1 | 94.8 | 0/3 |
| 40 | win | 76.8 | 95.8 | 0/5 |

### skill=0.6 — win 35/40 (deaths 3, timeouts 2) | win time min/med/max 58.7/134.7/286.2s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 188.8 | 88.9 | 0/4 |
| 2 | win | 215.0 | 83.4 | 0/5 |
| 3 | win | 268.0 | 79.0 | 0/5 |
| 4 | win | 212.0 | 70.2 | 0/5 |
| 5 | win | 74.1 | 92.3 | 0/3 |
| 6 | win | 132.0 | 87.0 | 0/3 |
| 7 | win | 166.7 | 80.0 | 0/4 |
| 8 | death | 94.5 | 76.6 | 4/4 |
| 9 | win | 128.3 | 84.0 | 0/5 |
| 10 | win | 151.5 | 86.8 | 0/4 |
| 11 | win | 161.9 | 89.0 | 0/5 |
| 12 | win | 126.7 | 79.9 | 0/5 |
| 13 | win | 153.9 | 76.4 | 0/5 |
| 14 | win | 88.3 | 92.9 | 0/3 |
| 15 | win | 286.2 | 80.6 | 0/4 |
| 16 | timeout | 299.7 | 82.0 | 1/5 |
| 17 | death | 66.4 | 84.7 | 2/5 |
| 18 | win | 246.7 | 85.5 | 0/3 |
| 19 | win | 94.1 | 86.4 | 0/5 |
| 20 | timeout | 299.7 | 75.9 | 1/3 |
| 21 | death | 62.6 | 83.7 | 1/3 |
| 22 | win | 136.8 | 90.2 | 0/3 |
| 23 | win | 77.9 | 90.7 | 0/5 |
| 24 | win | 187.5 | 86.5 | 0/5 |
| 25 | win | 58.7 | 92.7 | 0/4 |
| 26 | win | 143.8 | 94.7 | 0/3 |
| 27 | win | 228.0 | 82.2 | 0/4 |
| 28 | win | 114.9 | 87.3 | 0/5 |
| 29 | win | 134.7 | 88.5 | 0/4 |
| 30 | win | 275.8 | 89.8 | 0/5 |
| 31 | win | 87.7 | 89.8 | 0/5 |
| 32 | win | 76.0 | 95.2 | 0/3 |
| 33 | win | 195.0 | 72.8 | 0/5 |
| 34 | win | 70.4 | 96.7 | 0/5 |
| 35 | win | 69.1 | 94.9 | 0/3 |
| 36 | win | 178.4 | 81.7 | 0/3 |
| 37 | win | 73.1 | 88.7 | 0/3 |
| 38 | win | 72.3 | 94.1 | 0/5 |
| 39 | win | 125.3 | 91.2 | 0/3 |
| 40 | win | 105.9 | 92.4 | 0/5 |

### skill=0.3 — win 30/40 (deaths 5, timeouts 5) | win time min/med/max 68.8/160.8/297.9s

| seed | result | t (s) | clean% | anchors left |
|---|---|---|---|---|
| 1 | win | 157.4 | 89.9 | 0/4 |
| 2 | timeout | 299.7 | 75.7 | 1/5 |
| 3 | death | 119.6 | 69.0 | 3/5 |
| 4 | timeout | 299.7 | 67.1 | 2/5 |
| 5 | win | 96.3 | 87.4 | 0/3 |
| 6 | win | 160.8 | 87.1 | 0/3 |
| 7 | win | 229.1 | 82.1 | 0/4 |
| 8 | death | 104.3 | 77.5 | 3/4 |
| 9 | win | 132.3 | 83.5 | 0/5 |
| 10 | win | 165.6 | 84.8 | 0/4 |
| 11 | win | 215.8 | 87.6 | 0/5 |
| 12 | timeout | 299.8 | 58.0 | 2/5 |
| 13 | death | 81.6 | 71.8 | 3/5 |
| 14 | win | 137.4 | 89.0 | 0/3 |
| 15 | timeout | 299.7 | 66.1 | 2/4 |
| 16 | timeout | 299.7 | 72.5 | 1/5 |
| 17 | win | 116.8 | 82.7 | 0/5 |
| 18 | win | 189.9 | 88.1 | 0/3 |
| 19 | win | 102.7 | 87.2 | 0/5 |
| 20 | win | 266.7 | 87.3 | 0/3 |
| 21 | win | 164.3 | 78.6 | 0/3 |
| 22 | death | 52.9 | 86.8 | 2/3 |
| 23 | win | 106.7 | 84.4 | 0/5 |
| 24 | win | 269.4 | 76.3 | 0/5 |
| 25 | win | 285.1 | 79.4 | 0/4 |
| 26 | win | 130.7 | 94.1 | 0/3 |
| 27 | win | 297.9 | 82.1 | 0/4 |
| 28 | win | 165.9 | 85.3 | 0/5 |
| 29 | win | 144.8 | 79.3 | 0/4 |
| 30 | win | 297.4 | 91.5 | 0/5 |
| 31 | win | 125.3 | 87.5 | 0/5 |
| 32 | win | 68.8 | 93.9 | 0/3 |
| 33 | win | 256.6 | 70.3 | 0/5 |
| 34 | win | 112.8 | 92.3 | 0/5 |
| 35 | win | 121.9 | 88.1 | 0/3 |
| 36 | win | 121.1 | 87.2 | 0/3 |
| 37 | death | 66.1 | 80.0 | 2/3 |
| 38 | win | 232.0 | 74.3 | 0/5 |
| 39 | win | 120.8 | 92.1 | 0/3 |
| 40 | win | 218.7 | 89.9 | 0/5 |


### Addendum 2026-08-26 (3) — the Phase 4 batch, and what it taught about the bot

Three batches above, same seeds, same cap, in order:

| | skill 1 | skill 0.6 | skill 0.3 |
|---|---|---|---|
| committed v12 baseline (40 seeds) | 39/40 | 33/40 | 21/40 |
| 15:38 — all five sim changes + warden flank | 37/40 | **21/40** (16 t) | 20/40 |
| 15:43 — after the flank fix | 37/40 | 27/40 (13 t) | 20/40 |
| 15:51 — after the bot retune | **39/40** (med 76.5 s) | **35/40** (med 134.7 s) | **30/40** (med 160.8 s) |

**The 0.6 collapse was an interaction, not a change.** Isolated at skill 0.6 on
seeds 1-20 (baseline 15/20): corruption-born spawns alone 15/20, warden flank
alone 16/20, neither 17/20 — and **both together 10/20**. On seeds 21-40
(baseline 18/20): neither 19/20, flank alone 18/20, born alone 15/20, both 13/20.

**Root cause: the bot's objective logic assumed enemies spawn at the map rim.**
Two hard gates, both written when that was true and both nearly always shut once
the blight births enemies where the player is working:

1. `mag < 0.15` — the goal pull only engaged when *nothing* was urgent. Folding
   the new flank term into the same accumulator made it worse: a warden anywhere
   within 430 px switched off the anchor pull entirely. Instrumented over three
   300 s timeouts, the bot was inside anchor hunt range for only 9 / 14 / 24% of
   the run and finished with 76-88% clean ground and an anchor still standing.
2. `anchorEnemyFree: 420` — it would only *fire* on an anchor with no enemy
   inside 420 px. Of the little time it did spend in range, that gate was shut
   50 / 96 / 84% of it. The bot stood next to anchors it never shot.

Fixes (all in `bot.js`, all in this batch): the flank is applied **after** the
goal gate and its range cut 430 → 260; the goal pull **fades** with pressure
instead of switching off (`goalSoft 0.6`, `goalFloor 0.3`); the siege gate is
260 px — "not in my face" instead of "not on my half of the screen".

**Like-for-like, holding the instrument constant** (the new bot on both sides,
40 seeds):

| skill | old sim (HEAD) | this batch | Δ |
|---|---|---|---|
| 1 | 39/40, med 76.0 s | 39/40, med 76.5 s | 0 |
| 0.6 | 38/40, med 122.4 s | 35/40, med 134.7 s | **-3** |
| 0.3 | 30/40, med 123.7 s | 30/40, med 160.8 s | 0 |

So the sim batch is neutral at skill 1 and at the floor, and costs 3 wins in 40
at 0.6 (≈1.6σ) — the real price of corruption-born spawns, which is the one
change here that adds pressure rather than moving it around. Tried buying it
back two ways, both rejected on measurement: dropping the `+ anchorCount` spawn
term was worth +1 in 40 (noise), and pushing the birth distance 400 → 520 px was
*worse* (34/40, median 155 s) as well as putting the births off-screen, which
costs the whole point of the change.

**The +9 at skill 0.3 versus the committed baseline is the bot, not the game** —
old sim with the new bot scores the same 30/40 (5 deaths, 5 timeouts) as the new
sim does. That also answers the open question from the director-momentum work
about whether ~50% was the intended low-skill floor: a large part of that floor
was the instrument's hard objective gate, not the player's hands. Every earlier
low-skill number in this log was measured with a bot that stopped walking toward
the objective whenever anything was near it.

Capstone uptake is real, not theoretical (20 seeds at the shipped settings): at
skill 0.6 the bot finishes with Severance in 12 runs and Wellspring in 10, both
in 10; at skill 1, where wins come in half the time and the purse never grows
that far, 5 / 8 / 4. Exactly the shape wanted — a capstone is what a long run
buys. The focus dividend runs 1.02 to its 1.14 ceiling, median 1.12 at 0.6 and
1.11 at skill 1, against the old breadth rule's 1.06-1.12: same power band,
different thing being paid for.

---

## 2026-08-27 — Score coherence: breadth → focus (no balance change)

Not a balance batch: nothing in the sim reads Mastery, and the golden token is
byte-identical (`npm test` 16/16). Logged here because it re-points a metric the
rest of this log quotes.

`amp.js` `diversity()` (0.10 of Mastery) and the `polymath` achievement both
paid for **breadth** — categories touched — while the tree has paid for **depth**
since the Phase 4 batch. `diversity()` is now `focus()`: the same shape as the
focus dividend (depth in the deepest category over `DIVIDEND_CAP`, plus the
dividend's own 10:4 weighting for a single point spent outside it), and it reads
`DIVIDEND_DEPTH/CAP/SPLASH` off sim.js so a tree retune moves the score with it.
`polymath` → `capstone` ("Singular", buy a capstone).

Measured, 20 seeds × skills 1 / 0.6 / 0.3, bot unchanged:

| skill | deepest cat (med, range) | old metric | new focus (med, range) | capstone | Mastery med |
|---|---|---|---|---|---|
| 1   | 7 (3–15) | 1.00, **pinned at 1.0 in 13/20** | 0.79 (0.50–1.00) | 9/20  | 85 → 85 |
| 0.6 | 8 (2–21) | 1.00, pinned in 13/20 | 0.86 (0.14–1.00) | 12/20 | 78 → 78 |
| 0.3 | 9 (3–16) | 1.00, pinned in 15/20 | 0.93 (0.50–1.00) | 13/20 | 73 → 73 |

Two things worth keeping. **The old metric barely measured anything** — pinned at
its maximum in 41 of 60 runs, so 10 points of Mastery were very nearly a
participation award. And **the median score does not move** at any skill level
(per-run delta -5..+2), so ranks and stored `bestMastery` stay comparable across
the change; what moved is *which* runs earn those 10 points.

Caveat on reading a focus score off any batch: the bot's `skillPriority` is a
greedy first-affordable spread, not a human build. It is the instrument.

---

## 2026-08-27 — SIM_VERSION 13: aim quantization at the sim boundary (balance-neutral)

Platform plan D2. `input.mouseX/Y` now snap to a **4 px world grid** at the top of
`Game.update()`, before the `_onStep` recorder seam — with **full precision inside
48 px of the player**, so close-range aim in a melee panic is untouched. This is a
storage change wearing a sim change's clothes: the replay token stores aim once
per input *change*, so a mouse that moves every frame writes a keyframe every
frame.

| | JSON | +gzip | codec v2 + gzip | as base64url |
|---|---|---|---|---|
| before (sv 12) | 301.6 KB | 112.1 KB | — | — |
| after (sv 13) | 139.0 KB | 26.2 KB | **12.9 KB** | 17.2 KB |

Same 131–143 s seed-7 victory. That is the difference between a run that is a
database row and one that is a file.

**The deadzone is what makes the grid safe.** A flat 4 px grid is invisible at
normal engagement range (0.4–1.1° at 200–600 px) and violent when the cursor sits
on the player (11° at 10 px). Measured over a full bot run, only **0.7 %** of
keyframes are ever within 48 px — so the exemption costs **0.1 KB** and buys back
exactly the feel the grid would have damaged.

Quantizing in the sim rather than in the Shell and the bot is the same rule as
every other determinism seam here: **one owner**. Two producers rounding
independently is two producers that can drift.

Paired batch, 100 seeds (501–600), bot skill 1.0, `--cap 300`:

| | wins | p25 | median | p75 | mean | clean % |
|---|---|---|---|---|---|---|
| v12 baseline | 100/100 | 59.5 s | **80.3 s** | 106.7 s | 90.6 s | 91.1 |
| v13 quantized | 100/100 | 63.2 s | **80.3 s** | 111.5 s | 92.3 s | 91.1 |

Identical median, identical clean %, mean +1.7 s against a standard error of
6.9 s — 0.25 SE, i.e. nothing. **Balance-neutral.**

Worth recording because it nearly wasn't believed: a first pass at 40 seeds showed
39/40 → 37/40 wins at skill 1.0 and 35/40 → 32/40 at 0.6, which reads like a real
degradation of bot aim. It was noise — any sim change reshuffles the RNG stream,
so paired *per-seed* comparison is meaningless across a version bump and only the
distribution counts. At n=100 the effect vanished entirely. 40 seeds is not enough
to see a 2 % effect, and it is enough to invent one.

Engine v13 is frozen at `engine/v13/` (`node tools/freeze-engine.js`), with three
seeded fixtures that `npm test` re-verifies on every run — so tokens recorded on
this build keep replaying exactly, after the next bump and every one after that.
