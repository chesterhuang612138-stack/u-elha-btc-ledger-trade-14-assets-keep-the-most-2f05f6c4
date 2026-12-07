# Strategy: buy-and-hold from step 0 with a slow mean exit (Task D winner)

## The goal, as scored

Score = final BTC × (1 − worst drawdown). Starting from 1 BTC, the bot trades
ETH, SOL and RAY against BTC on 15-minute candles, paying a 0.3% fee per trade,
minimum trade 20% of total holdings, fills at the next candle's open.

## The rule

Per asset, independently (ETH, SOL, RAY each keep their own history):

1. **Step 0.** Buy 20% of total holdings immediately — no warm-up. The window
   is only 288 steps (3 days); the submitted slow-trend rule's 30h warm-up
   spends over a third of it in cash.
2. **Exit.** Sell 100% once 120 closes are seen and the close is 1% below
   the 30-hour mean (mean of the last 120 closes). The 1% band below the mean
   rides real trends longer and avoids whipsaw exits.
3. **Re-enter.** Buy 20% when the close is above the 30-hour mean by more than
   0.8% AND the 30-hour mean is rising against its value 12 steps (3 hours)
   ago.
4. **No new buys in the last 8 steps** of the window.

No randomness, no network, no state beyond the candles seen so far, so the two
grading runs answer every line identically.

## What changed vs the submitted rule, and vs the two parents

- vs submitted (SMA96, +0.5% entry, exit at the mean, 24h warm-up): step-0
  entry, exit delayed to 1% below the mean, mean lengthened 96 → 120,
  re-entry band widened 0.5% → 0.8%.
- vs B (bh20-exit1: step-0 entry, exit 1% below SMA96, re-entry +0.5%):
  mean 96 → 120 and re-entry band 0.5% → 0.8%.
- vs A (trend rule, SMA120, +0.8% entry, exit at the mean, no step-0 entry):
  this version keeps A's slower mean and wider band but adds B's step-0
  entry and late (1%-below-mean) exit. The combination, not either parent
  alone, gives the best worst case (see below).

## Backtest (practice window, Dec 1–4 2026, 288 steps, exact ledger engine)

Same robustness basis for all versions: mirrored quoted, mirrored USD,
block-bootstrap blocks 2/4/8/24 × seeds 1–40 (160 runs), split windows
(cuts 96/120/144/168/192). "Worst" = min(mirror quoted, mirror USD,
bootstrap min, split min).

| Version | Practice | Final BTC | Drawdown | Trades | Mirror quoted | Mirror USD | Bootstrap min | Bootstrap mean | Split min | Worst |
|---|---|---|---|---|---|---|---|---|---|---|
| Submitted | 1.009832 | 1.025658 | 1.54% | 13 | 0.977611 | 0.933210 | 0.919104 | 0.988404 | 0.973776 | **0.919104** |
| A (band 0.8% + SMA120) | 1.026047 | 1.038668 | 1.22% | 5 | 0.983158 | 0.977880 | 0.936821 | 0.993480 | 0.989987 | **0.936821** |
| B (bh20-exit1) | 1.020634 | 1.033376 | 1.23% | 7 | 0.966656 | 0.945391 | 0.971801 | 1.014267 | 0.977565 | **0.945391** |
| C (B + re-entry 0.8%) | 1.020634 | 1.033376 | 1.23% | 7 | 0.966394 | 0.950217 | 0.971644 | 1.014093 | 0.977565 | **0.950217** |
| **D (this version)** | **1.024605** | **1.037397** | **1.23%** | **7** | **0.962260** | **0.977467** | **0.981008** | **1.017189** | **0.977565** | **0.962260** |

Winner by the Task D rule (worst case first, then bootstrap mean, then
practice): D. Its worst case (0.962260) beats C by +0.012, B by +0.017,
A by +0.025 and the submitted rule by +0.043; its bootstrap mean (1.017189)
is also the highest; its practice score (1.024605) is second-highest and
clearly above the submitted 1.009832 (+0.015).

## Official grade-local verification

`makefun grade-local --kit <kit> --bot <this dir> --driver process`,
run twice, byte-identical both times (L1 regrade reproduced byte for byte):

- score_pbtc **1024605064725** (1.024605), final_pbtc **1037396996285**
  (1.037397), worst drawdown **12330 ppm** (1.23%), **7 trades**
  (ETH 1, SOL 3, RAY 3), **0 rejections**, fees 6113657086 pBTC.
- action_log_sha256 `354655c4b21cfc95446c6772c419337d9a7ea079ead25a735ef5c2b478d92774`
- result_sha256 `2778e57cdb7958842831167e5b8a55d90f89cce99f304a2292734de59832e5b9`
  (carries this machine's node v24.22.1; the server grades on node 22, so the
  hash will differ there while the score does not — the same caveat applied to
  the earlier candidates' grade-local runs).

## Caveats (read before submitting)

- **The practice window rises for all three alts** (ETH +9.51%, SOL +7.08%,
  RAY +9.86% vs BTC), so any "be invested earlier" change — step-0 entry
  included — is rewarded on practice. Part of the +0.015 practice gain is
  window-specific. The worst-case gain (+0.043) is the stronger argument.
- **Bootstrap flatters early-invested strategies**: it reshuffles the same
  return blocks, so the window's total upward drift survives in every copy.
  The mirrors are the real direction-reversal check, and there D is mixed:
  mirror USD is its best result (0.977 vs 0.933 submitted), but mirror
  quoted (0.962) is its binding worst item and trails the submitted rule
  (0.978) and A (0.983) on that one window.
- **The final ranking uses hidden Dec 11–14 data.** Nothing here proves D
  wins there; it only says D degrades least across the stress windows we can
  build from the practice data. All four candidates sit far below the
  1.4295 practice-top-3 bar, which earlier analysis showed is near the
  perfect-hindsight ceiling for this window — do not chase it.
