# BTC Ledger Bot

make.fun bounty entry: **"BTC Ledger: Trade 14 Assets, Keep the Most BTC"**
(`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).

Trend-following bot for ETH / SOL / RAY vs BTC. BTC is the default position;
alts are bought only on a confirmed EMA-12/EMA-24 uptrend (50 bps) at 30% of
equity, and sold in full when the trend breaks or on a 4% trailing stop.
See [STRATEGY.md](STRATEGY.md) for the full method, practice result
(score 1.0349, final 1.0537 BTC, drawdown 1.78%, 5 trades) and robustness
testing.

## Run

```sh
# Grade locally against the practice window (from the kit directory):
node cli/makefun.mjs grade-local --kit . \
  --bot ~/workspace/makefun/btc-ledger-bot-01 --driver process
```

## Files

- `main.ts` — the entrypoint (Node 22 erasable TS, stdlib only).
- `STRATEGY.md` — required by the competition rules; how the bot decides.
- `STATUS.md` — verification log.
- `LICENSE` — MIT.

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/forfito10/btc-ledger-bot-01/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/forfito10/btc-ledger-bot-01/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Entry for the [BTC Ledger bounty on make.fun](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).
