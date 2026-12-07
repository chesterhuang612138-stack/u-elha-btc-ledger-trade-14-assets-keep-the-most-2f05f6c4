# Strategy: slow-trend follower on BTC-quoted 15-minute candles

## The goal, as scored

Score = final BTC × (1 − worst drawdown). Starting from 1 BTC, the bot trades
ETH, SOL and RAY against BTC on 15-minute candles, paying a 0.3% fee per trade,
minimum trade 20% of total holdings, fills at the next candle's open. The
drawdown term is measured on the equity curve at every step's closes, so a
strategy that chases every 15-minute wiggle pays fees and drawdown at the same
time — the house momentum baseline (buy 20% on an up candle, sell 100% on a
down candle) scores only 0.621 on the practice window with 440 trades. This
bot does the opposite: very few trades, only on a slow, confirmed trend.

## The rule

Per asset, independently (ETH, SOL, RAY each keep their own history):

1. **Warm-up.** Keep the last 96 closes (24 hours). With fewer than 96 closes
   seen, hold — there is no trend estimate yet.
2. **Enter.** Buy 20% of total holdings when, on a candle's close:
   - the close is above the 24-hour mean (mean of the last 96 closes) by more
     than 0.5%, **and**
   - the 24-hour mean is rising against its value 12 steps (3 hours) ago.
   No new buys in the last 8 steps of the window (a position opened that late
   has no time to earn its fee back).
3. **Exit.** Sell 100% of the position when the close falls back below the
   24-hour mean.
4. **Otherwise hold.**

No re-entry timer, no trailing stop, no second-guessing: once out, the bot
re-enters only when the same two entry conditions are met again. No
randomness, no network, no state beyond the candles seen so far, so the two
grading runs answer every line identically.

## Why this shape

- **Slow filter, few trades.** A 24-hour mean on 15-minute data ignores
  intraday noise. On the practice window the bot trades 13 times total (all
  three assets), versus 440 for the one-candle momentum baseline. Each round
  trip costs 0.6% in fees plus the fill at the next open, so trade count is
  the first thing to control.
- **Rising-mean confirmation.** A bounce above a falling mean in a downtrend
  is a trap: requiring the mean itself to rise filters out counter-trend
  entries. On the practice and mirrored windows the filter costs nothing —
  it changes no decision there (verified: identical scores with and without
  it) — so it is kept as a guard for unseen windows, not as a fitted edge.
  What does the work on these windows is the 0.5% band: removing the band
  (plain mean cross) drops the practice score to 0.986 and the mirrored
  score to 0.950, with 35 trades instead of 13.
- **20% sizing.** Three assets at 20% each caps invested capital at 60% of
  holdings and keeps any single bad entry small. 20% is the protocol's
  minimum trade size, and the choice is made on the worst case, not the
  practice score: 25% sizing scores a little higher when the window trends
  up (practice 1.012 vs 1.010) but gives back more when it trends down —
  over 160 block-bootstrap runs its minimum is 0.900 against 0.919 at 20%,
  mirrored-USD 0.919 against 0.933, mirrored-quoted 0.972 against 0.978.
  The smaller size mechanically truncates the left tail: the score's
  drawdown term dominates in stress windows, so the most conservative
  sizing wins exactly where it matters.
- **Exit on the mean, not on a stop.** A tight trailing stop fires on
  normal pullbacks and strands the bot in cash for the rest of a rally:
  put a 1% trailing stop on this entry rule and the practice score falls
  to 0.963 with 45 trades (at 25% sizing); a 1% trailing stop on
  buy-and-hold scores 0.976, giving up most of buy-and-hold's 1.054. The
  mean exit is slow enough to ride a real trend and fast enough to get out
  of a sustained reversal.
- **Long-only, cash is the hedge.** The bot cannot short. When no asset is
  above its rising 24-hour mean, it sits in BTC — which is exactly the asset
  the score is measured in, so a flat market costs nothing.

## What was tried and dropped

- One-candle momentum (house baseline): 0.621 practice, 440 trades.
- 25% sizing (the previous version of this rule): practice 1.012079,
  final 1.031957 BTC, drawdown 1.93%, 13 trades — a little better than 20%
  on the practice window, but a worse worst case: 160-run bootstrap minimum
  0.900 (vs 0.919 at 20%), mirrored-USD 0.919 (vs 0.933), mirrored-quoted
  0.972 (vs 0.978). Dropped 2026-12-06 in the fine-polish pass for the
  better worst case, at a practice cost of 0.002.
- 33% sizing: practice 1.016, mirrored-quoted 0.963 — better when the
  window trends up, worse when it trends down; same reason as 25%.
- A 120-candle mean (SMA120): practice 1.015, mirrored-quoted 0.979,
  mirrored-USD 0.972 — better than SMA96 on the mirrors, but its bootstrap
  minimum over the same 80 selection runs is 0.904 (vs 0.924 for SMA96 at
  25%, 0.939 for SMA96 at 20%), i.e. a fatter left tail once more block
  sizes are included. Dropped: the mirror gain does not survive the full
  bootstrap.
- A later exit (sell only once the close is 0.5% below the mean): practice
  1.019, 9 trades, and a better bootstrap mean — but its mirrored-quoted
  score falls to 0.963 (vs 0.972 for the 25% rule it was tested on) and its
  minimum over fresh bootstrap seeds falls below that rule's (0.892 vs
  0.900). Dropped: the advantage was selection noise.
- EMA crossovers (8/32, 12/48, 24/96): 0.973–0.990 practice, 21–37 trades;
  faster crosses whipsaw, slower ones lag.
- Buy-and-hold 33% per asset: 1.054 on the practice window, but 0.821 on
  the inverted window — no protection at all when alts fall against BTC.
- Trailing stops (1/2/4%) on buy-and-hold: practice 0.976 / 0.992 / 1.019,
  mirrored 0.993 / 0.975 / 0.940 — they trade the up-window gains for
  partial protection. Entry stop-losses (1.5/3/7%) on buy-and-hold:
  practice 0.996 / 0.979 / 1.054, mirrored 0.940 / 0.916 / 0.841, with
  mirrored drawdowns of 3.5% / 4.9% / 8.9%. Neither reaches the chosen
  rule's mirrored 0.978 at 1.13% drawdown.
- Exiting earlier (at 0.5% above the mean, so the bot re-enters more
  often): 21 trades, practice 1.007–1.009, mirrored-quoted 0.939–0.951 —
  more re-entries, worse worst case; dropped.
- Donchian breakouts (24/48/96 candles): 0.983–1.015 practice, comparable
  but slightly worse worst case than the chosen rule.

## Backtest (practice window, Dec 1–4 2026, 288 steps, exact ledger engine)

- **Score 1.009832** (score 1,009,832,206,557 pBTC; final BTC 1.025658,
  worst drawdown 1.54%, 13 trades, 0 rejections, fees 9,641,266,510 pBTC).
  Verified with the official `grade-local` (two runs, byte-identical), and
  reproduced to the pBTC by an independent local replay of the same ledger
  rules. The house momentum baseline on the same window: score 0.621,
  final 0.788, drawdown 21.2%, 440 trades. Buy-and-hold 33%: score 1.054.
- **Mirrored window, quoted prices** (same candles, every move of the
  BTC-quoted price inverted): score 0.977611, final 0.988769, drawdown
  1.13%, 8 trades — the bot stays mostly in cash and gives back little when
  the trend is against it.
- **Mirrored window, USD prices** (only the alts' USD moves inverted, BTC's
  own moves kept — a harsher check, the bot trades 28 times into it):
  score 0.933210, final 1.032282, drawdown 9.60%.
- **Block-bootstrap** (practice log-returns reshuffled in blocks, jointly
  across assets so cross-asset correlation is kept; block sizes 2/4/8/24
  candles × seeds 1–40, 160 runs): minimum 0.919104, 10th percentile
  0.958550, mean 0.988404, maximum 1.038186. Per-block minima: 0.941
  (2-candle blocks), 0.919 (4), 0.925 (8), 0.939 (24). The rule is not
  tuned to one particular ordering of the candles.
- **Split windows** (fresh state per segment; a segment shorter than the
  96-close warm-up cannot trade and scores exactly 1.000000): cuts at 96 /
  120 / 144 / 168 / 192 steps give 1.000000 / 1.025335, 1.000000 /
  1.025335, 0.991381 / 1.017803, 0.988297 / 0.993460, 0.973776 /
  1.000000. Lowest non-trivial segment: 0.973776.
- **Worst case overall: 0.919104** (the bootstrap minimum). The previous
  25% sizing's worst case on the same 160 runs was 0.899827, which is why
  the size was cut to 20% in the 2026-12-06 fine-polish pass; the practice
  cost of that change is 0.002 (1.012079 → 1.009832).

No parameter was fitted to a single pair or a single day: the 96/12/0.5%
values are round, slow-trend numbers, and neighbouring values (72–144
candles, 0.4–0.6% band, 12–24 step rise lag) all score within ~0.01 of the
chosen one on the practice window.

## Implementation notes

- One file, `main.ts`, Node 22 erasable TypeScript, standard library only.
- All price comparisons are exact `BigInt` arithmetic on the pBTC strings
  the replay sends (the 24-hour mean is kept as the integer sum of the last
  96 closes; the entry test is `close × 96 × 1000 > sum × 1005`).
- The bot tracks only whether it holds each asset and the order decided on
  its last line: an order fills at the next candle's open exactly when the
  asset's next line closes 15 minutes later, so the bot knows its position
  from its own decisions. A buy can never be rejected for insufficient
  funds at 20% sizing with at most three positions.
- Reads lines until end of input, answers each before reading the next,
  then exits. Nothing is written to stderr.
