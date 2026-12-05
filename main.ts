// BTC Ledger bot: "Patient Pullback" — an uptrend dip-buyer for ETH, SOL and RAY quoted in BTC.
//
// The score is the final BTC times one minus the worst drawdown, so this bot is built defence
// first: it risks only a quarter of total holdings per position, only buys a real dip inside an
// intact uptrend, and leaves quickly with a small profit. It never chases strength.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way, nothing else on
// either stream:
//   - In: one closed 15-minute candle per line, quoted in BTC:
//       {"asset":"ETH","t":<close, ms since the epoch>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//     Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit; volume is always "0".
//     Each 15-minute step sends one line per asset in the order ETH, SOL, RAY (an asset with no
//     recorded candle gets no line, and at a step where BTC has no candle no asset gets one).
//   - Out: exactly one decision per input line, for that line's asset, written before the next
//     line is sent: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     with N a whole number from 20 to 100. Any other answer counts as a hold.
//   - An order decided on a line fills at the open of that asset's next candle (t + 15 minutes);
//     if the asset has no candle at the next step the order is rejected and nothing changed.
//     An order decided on the last step never fills. At the end every position is sold at its
//     latest close with the same 0.3% fee.
//
// The strategy (see STRATEGY.md for the full note):
//   - Trend filter: the asset's last 96 closes (24 hours) average is its trend line. A buy needs
//     the current close above that average: the uptrend is intact, so a dip is a pullback, not a
//     falling knife. The first 96 candles of a run are warm-up: no entries.
//   - Entry: the current close is at least 2% under the highest close of the last 24 candles
//     (a 6-hour pullback) while the trend filter holds. Buy 25% of total holdings. One guard: a
//     signal candle that itself fell more than 2.5% from its open is a waterfall, not a
//     pullback — the bot waits for a calmer candle rather than catch the middle of a crash.
//   - Take profit: sell everything once the close is at least 1% over the close that signalled
//     the buy (the entry reference).
//   - Trend stop: sell everything when the close falls to 1% under the trend average: the
//     uptrend the entry relied on is broken, so the pullback story is over.
//   - Time stop: sell everything after 32 candles (8 hours) in the position, whatever happened.
//   One position per asset at a time; a position is tracked from the candle after the buy was
//   decided, which is when the buy fills (at that candle's open).
//
// Every comparison is exact integer arithmetic on the price strings (BigInt, per-mille factors):
// no float ever touches a price, and the bot is a pure function of the lines it has read, so the
// two graded runs answer identically. Lines are split on "\n" alone; every line read is answered,
// an empty or unreadable one with a hold.

const STEP_MS = 15 * 60_000;
const TREND_N = 96; // closes in the trend average (24 h)
const PEAK_N = 24; // closes in the pullback peak window (6 h)
const KEEP_N = 128; // closes remembered per asset (covers both windows)
const DIP_NUM = 980n; // entry: close <= peak * 980/1000 (a dip of at least 2%)
const GAIN_NUM = 1010n; // exit: close >= entry reference * 1010/1000 (a gain of at least 1%)
const STOP_NUM = 990n; // exit: close * TREND_N * 1000 < trend sum * 990 (1% under the average)
const FALL_NUM = 25n; // entry guard: skip when (open - close) * 1000 > open * 25 (a waterfall)
const PER_MILLE = 1000n;
const MAX_HOLD = 32; // candles in a position before the time stop (8 h)
const BUY_PCT = 25;
const SELL_PCT = 100;
const HOLD = { action: 'hold' } as const;

/** One asset's view of itself. */
interface AssetView {
  /** The last KEEP_N closes, oldest first, as exact integers. */
  closes: bigint[];
  /** Sum of the last TREND_N closes (all of them while fewer are known). */
  trendSum: bigint;
  /** The position it believes it holds: the signalling close and its age in candles. */
  pos: { ref: bigint; age: number } | null;
  /** The order decided on its previous line and that line's close time. */
  pending: { side: 'buy' | 'sell'; t: number; ref: bigint } | null;
}

const views = new Map<string, AssetView>();

function view(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], trendSum: 0n, pos: null, pending: null }));
  return v;
}

/** The highest close among the last PEAK_N remembered closes. */
function recentPeak(v: AssetView): bigint {
  let peak = 0n;
  for (let i = Math.max(0, v.closes.length - PEAK_N); i < v.closes.length; i++) {
    if (v.closes[i]! > peak) peak = v.closes[i]!;
  }
  return peak;
}

/** The decision for one candle line. */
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
  const v = view(asset);
  const now = t as number;
  const closeNow = BigInt(close);

  // The order decided on this asset's previous line filled at this candle's open only when this
  // candle is the very next step; a later one means the order was rejected and nothing changed.
  if (v.pending !== null) {
    if (now === v.pending.t + STEP_MS) {
      if (v.pending.side === 'buy') v.pos = { ref: v.pending.ref, age: 0 };
      else v.pos = null;
    }
    v.pending = null;
  }

  let out: object = HOLD;
  if (v.pos !== null) {
    v.pos.age += 1;
    const tookProfit = closeNow * PER_MILLE >= v.pos.ref * GAIN_NUM;
    const trendBroke = v.closes.length >= TREND_N && closeNow * BigInt(TREND_N) * PER_MILLE < v.trendSum * STOP_NUM;
    if (tookProfit || trendBroke || v.pos.age >= MAX_HOLD) {
      v.pending = { side: 'sell', t: now, ref: closeNow };
      out = { action: 'sell', pct: SELL_PCT };
    }
  } else if (v.closes.length >= TREND_N) {
    // Trend filter: the close sits above the average of the last TREND_N closes.
    const aboveTrend = closeNow * BigInt(TREND_N) > v.trendSum;
    // Pullback: the close is at least 2% under the highest of the last PEAK_N closes.
    const dipped = closeNow * PER_MILLE <= recentPeak(v) * DIP_NUM;
    // Waterfall guard: this candle alone fell more than 2.5% from its open — not a pullback.
    const openNow = BigInt(open);
    const calm = (openNow - closeNow) * PER_MILLE <= openNow * FALL_NUM;
    if (aboveTrend && dipped && calm) {
      v.pending = { side: 'buy', t: now, ref: closeNow };
      out = { action: 'buy', pct: BUY_PCT };
    }
  }

  // Remember this close for the next lines, keeping the rolling trend sum exact.
  v.closes.push(closeNow);
  v.trendSum += closeNow;
  if (v.closes.length > TREND_N) v.trendSum -= v.closes[v.closes.length - TREND_N - 1]!;
  if (v.closes.length > KEEP_N) v.closes.splice(0, v.closes.length - KEEP_N);
  return out;
}

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line
 * (the replay never sends one), an empty line is a line, and a last line with no newline is
 * yielded too. Each is answered before the next is read on.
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

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
