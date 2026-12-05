# Strategy — Patient Pullback

The bot trades ETH, SOL and RAY quoted in BTC on 15-minute candles. The score is
`final BTC × (1 − worst drawdown)`, so the bot is built defence first: it would rather
finish a little above its starting 1 BTC with a shallow drawdown than swing for a large
gain and give half of it back to the drawdown term. Every rule below serves that shape.

## What it watches

For each asset it remembers the last 128 closes and keeps two references:

- **Trend line** — the average of the last 96 closes (24 hours).
- **Pullback peak** — the highest of the last 24 closes (6 hours).

All comparisons are exact integer arithmetic on the pBTC price strings (per-mille
factors on BigInt); no float ever touches a price, and the bot is a pure function of the
lines it has read, so both graded runs answer identically.

## Entry — buy the dip, only inside an uptrend

On an asset's line, when the bot holds none of that asset, it buys **25% of total
holdings** when all three hold:

1. **Uptrend intact:** the close is above the trend line. A dip below a rising average is
   a pullback; a dip below a falling one is a falling knife, and the bot wants no part of
   it. This filter is also why the first 96 candles (24 hours) are warm-up with no
   entries: there is no trend to trust yet.
2. **A real dip:** the close is at least **2% under the pullback peak**. Smaller dips are
   noise at this candle size and do not pay the 0.3% fee both ways.
3. **Not a waterfall:** the signal candle itself did not fall more than **2.5%** from its
   own open. A candle like that is a crash in progress, not a pullback; the bot waits for
   a calmer candle instead of catching the middle of it.

One position per asset at a time, so at most three positions, each a quarter of total
holdings — the bot is never all-in on one asset or one moment.

## Exits — leave early, three ways

A position is sold in full (100%) on the first of:

1. **Take profit:** the close reaches **1% over the entry reference** (the close that
   signalled the buy). Small, quick, repeatable — the fee on the round trip is 0.6%, so a
   1% target keeps each trade net positive when it works.
2. **Trend stop:** the close falls to **1% under the trend line**. The uptrend the entry
   relied on is broken, so the pullback story is over and the bot stops asking whether
   the dip will recover. In a steadily falling window this is what keeps the drawdown
   shallow: the bot simply stops being long.
3. **Time stop:** **32 candles (8 hours)** in the position. A dip that has not recovered
   in 8 hours is not the trade the bot signed up for.

Orders fill at the open of the asset's next candle, so the bot tracks its pending order
and only counts a position from the candle after the decision — the same candle the fill
lands on. An order whose asset has no next candle was rejected and changes nothing.

## What it deliberately does not do

- **No momentum chasing.** Buying strength after up-candles was the losing pattern in
  this market's recordings: it buys local tops and pays the fee on every whipsaw.
- **No averaging down.** A second buy into a falling position is exactly how a shallow
  drawdown becomes a deep one under this score.
- **No all-in sizing.** 25% per position caps what one bad fill can do to the equity
  curve; the drawdown term punishes concentration more than the final-BTC term rewards
  it.

## Practice-window result (dev grading, kit harness)

- Score **996,159,781,223 pBTC** (0.996160 BTC) — final BTC 1.004632 × (1 − 0.8433%)
- Final BTC **1,004,632,102,232 pBTC**, worst drawdown **0.8433%**, **14 filled trades**
  (SOL 4, RAY 10), 0 rejected orders

A local replay grade is not a promise about the final window — the final replays three
different days. The parameters are round, few and chosen for behaviour across regimes
(uptrend, downtrend and chop), not fitted to the practice window's path.
