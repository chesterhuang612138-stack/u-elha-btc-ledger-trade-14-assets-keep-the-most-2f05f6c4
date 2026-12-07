// BTC Ledger bot: buy-and-hold from step 0 with a slow mean exit (Task D winner).
//
// Strategy (see STRATEGY.md for the full reasoning):
//   Per asset (ETH, SOL, RAY, independently):
//     - Step 0: buy 20% of total holdings immediately (no warm-up: the window
//       is only 288 steps, and the slow rule's 30h warm-up spends over a third of
//       it in cash).
//     - Exit: sell 100% once 120 closes are seen and the close is 1% below
//       the 30h mean (mean of the last 120 closes). The 1% band below the mean
//       rides real trends longer and avoids whipsaw exits.
//     - Re-enter: buy 20% when the close is above the 30h mean by more than
//       0.8% AND the 30h mean is rising against its value 12 steps (3h) ago.
//     - No new buys in the last 8 steps of the window.
//   No randomness, no network, no state beyond the candles seen so far: the two
//   grading runs answer every line identically.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In: {"asset":"ETH","t":<close, ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//     Prices are decimal integer strings in pBTC per whole unit; volume is always "0".
//     Each 15-minute step sends one line per asset in the order ETH, SOL, RAY.
//   - Out: exactly one decision per input line, for that line's asset:
//       {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     (N a whole number 20 to 100). Any other answer counts as a hold.
//   - Read lines until end of input, then exit.
//
// Fill tracking (same as the submitted slow-trend bot): an order decided on an
// asset's line fills at the open of that asset's next candle, the next step's
// (t + 15 minutes). So when the asset's next line closes at exactly t + 15
// minutes the order filled: a buy leaves it holding, a sell of 100% leaves it
// holding none. When the next line is later (the asset had no candle at the
// next step) the order was rejected and nothing changed. An order on the last
// step never fills, and nothing more is read then.
//   - It does not track the BTC balance: a buy the replay rejects
//     (insufficient_btc, or zero_qty at the fill) still reads to it as held.
//     That cannot happen here: the three step-0 buys are 20% each (60% of
//     holdings, always affordable from a full balance), and a re-entry buy is
//     only sent while holding nothing of that asset, at 20% of holdings.
//   - Prices are compared as BigInt: the strings are exact, no float touches
//     them. The 30h mean is kept as the exact integer sum of the last 120
//     closes, so every comparison is exact integer arithmetic:
//       close 1% below mean     <=>  close * 120 * 1000 < sum * 990
//       close above mean by 0.8% <=> close * 120 * 1000 > sum * 1008
//       mean rising             <=>  sum(now) > sum(12 steps ago)
//
// Laid out like an entrant's repository: the grader runs `node /bot/main.ts` with this directory mounted
// at /bot. One file, no import, erasable TypeScript (node 22 runs it as it is). Lines are split on "\n"
// alone, never on a lone "\r"; every line read is answered, an empty one or one it cannot read with a hold.

const STEP_MS = 15 * 60_000;
const SLOW = 120; // 30h of 15-minute closes
const RISE_LAG = 12; // 3h: the mean then, to compare against the mean now
const BUY_PCT = 20;
const SELL_PCT = 100;
const EXIT_PERMILLE = 10; // sell once the close is 1% below the mean
const NO_BUY_AFTER_STEP = 280; // the last 8 steps take no new position
const HOLD = { action: 'hold' } as const;

/** One asset's view: its closes so far, whether it holds some, and the order decided on its last line. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  entered: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
}

const views = new Map<string, AssetView>();
let tFirst: number | null = null;

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line (the replay never sends
 * one), an empty line is a line, and a last line with no newline is yielded too. Each is answered before the next is
 * read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

function sumLast(closes: bigint[], n: number, skipFromEnd: number): bigint {
  let s = 0n;
  const end = closes.length - skipFromEnd;
  for (let i = end - n; i < end; i++) s += closes[i];
  return s;
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the replay: not JSON, a price that is not
 * a U64 decimal of at most 20 digits) is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  const tt = t as number;
  if (tFirst === null) tFirst = tt;
  const step = Math.floor((tt - tFirst) / STEP_MS);
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, entered: false, pending: null }));
  // The order decided on this asset's previous line filled at this candle's open only when this is the very next step.
  if (v.pending !== null && tt === v.pending.t + STEP_MS) v.held = v.pending.side === 'buy';
  v.pending = null;
  const k = BigInt(close);
  v.closes.push(k);
  // Initial entry: buy 20% on the very first step, no warm-up.
  if (!v.entered && step === 0) {
    v.entered = true;
    v.pending = { side: 'buy', t: tt };
    return { action: 'buy', pct: BUY_PCT };
  }
  if (v.closes.length < SLOW) return HOLD;
  const sum = sumLast(v.closes, SLOW, 0);
  if (v.held) {
    // Exit: the close fell 1% below the 30h mean.
    if (k * BigInt(SLOW) * 1000n < sum * BigInt(1000 - EXIT_PERMILLE)) {
      v.pending = { side: 'sell', t: tt };
      return { action: 'sell', pct: SELL_PCT };
    }
    return HOLD;
  }
  // Not held: re-enter only above the mean by 0.8%, with the mean rising over the last 3 hours.
  if (step >= NO_BUY_AFTER_STEP) return HOLD;
  if (k * BigInt(SLOW) * 1000n <= sum * 1008n) return HOLD;
  if (v.closes.length >= SLOW + RISE_LAG) {
    const sumOld = sumLast(v.closes, SLOW, RISE_LAG);
    if (sum <= sumOld) return HOLD;
  }
  v.pending = { side: 'buy', t: tt };
  return { action: 'buy', pct: BUY_PCT };
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
