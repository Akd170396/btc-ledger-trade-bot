# Patient Pullback — BTC Ledger Bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Akd170396/btc-ledger-trade-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Akd170396/btc-ledger-trade-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

**Patient Pullback** is a defensive trading bot built for the
[BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
competition on [make.fun](https://make.fun) — prize pool $50.
Try it through my referral link: https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?ref=s3svssng

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY quoted in BTC on
15-minute candles, paying a 0.3% fee per trade. The score is the BTC it finishes with
times one minus its worst drawdown — so it is built to keep the BTC first and grow it
second.

## Strategy in short

Full note in [STRATEGY.md](STRATEGY.md). In brief:

- **Buy the dip, only in an uptrend:** when an asset's close is at least 2% under its
  highest close of the last 6 hours while still above its 24-hour average, buy 25% of
  total holdings. A signal candle that itself crashed more than 2.5% is skipped — that is
  a waterfall, not a pullback.
- **Leave early, three ways:** take profit at +1% over the entry reference, stop out when
  the close breaks 1% under the 24-hour average, or exit after 8 hours in the position.
- **Never chase, never average down, never all-in:** one position per asset, a quarter of
  holdings each, so no single bad fill can bend the equity curve far.

## Run it

The bot speaks the `agent-fun/btc-ledger/v1` line protocol on stdin/stdout — one JSON
candle in, one JSON decision out, nothing else:

```sh
node main.ts < candles.ndjson > decisions.ndjson
```

Node 22.18 or later, no dependencies, standard library only. Every price comparison is
exact BigInt arithmetic and the bot is a pure function of its input, so repeated runs
answer identically.

## Local grade (practice window, kit harness)

| Metric | Value |
| --- | --- |
| Score | 996,159,781,223 pBTC (0.996160 BTC) |
| Final BTC | 1,004,632,102,232 pBTC |
| Worst drawdown | 0.8433% |
| Filled trades | 14 (SOL 4, RAY 10), 0 rejected |

A practice grade is not the final result: the final replays three different days of
candles recorded after entries close.

## Structure

| File | Job |
| --- | --- |
| `main.ts` | The bot: protocol loop and the whole strategy |
| `STRATEGY.md` | How the bot decides, in full |
| `LICENSE` | MIT |
