# BTC Ledger Bot — "Confirmed-Trend Basket, BTC by Default"

Entry for make.fun bounty **"BTC Ledger: Trade 14 Assets, Keep the Most BTC"**
(`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).

## How the bot decides

The bot trades only ETH, SOL and RAY against BTC (the kit records only these
three; the "14 assets" title is wrong). It reads one JSON candle per line and
answers exactly one decision line before the next candle arrives.

**Core idea: BTC is the default position. An alt is bought only on a confirmed
uptrend, and sold the moment the trend breaks.** The score is
`final BTC × (1 − worst drawdown)`, so riding a downtrend loses twice — once
on the final balance, once on the drawdown multiplier. Staying in BTC during
chop costs nothing; a bad alt trade costs twice.

Per asset, per candle:

1. **Trend signal** — EMA-12 vs EMA-24 on closes (prices in pBTC).
   Signal is up when `EMA12 > EMA24 × 1.005` (50 bps of trend).
2. **Enter** — on the first candle with the signal up, buy **30% of equity**
   (equity = BTC balance + positions at latest closes). 30% lets all three
   assets be held at once (3 × 30% ≈ 90% invested) while leaving a BTC buffer.
3. **Exit** — sell 100% of the position when either:
   - EMA-12 crosses back below EMA-24 (the trend that justified the trade is
     gone), or
   - the close falls 4% below the peak close since entry (trailing stop — a
     tail-risk net for a sharp reversal; it never fired on the practice
     window, which is the point: it is insurance, not a profit target).
4. **Otherwise hold.** No dip-buying, no mean reversion, no take-profit
   (tested: take-profits at 3–8% all reduced the practice score by cutting
   winners and adding fee bleed).

**Eligibility insurance.** The competition requires at least 1 filled trade.
If the window produced no trend at all and zero trades have been made by step
250 (of 288), the bot buys 20% (the minimum size) of the asset with the
strongest EMA-12/EMA-24 ratio. On a dead-flat window this costs ~0.12% in
fees and guarantees eligibility; on any normal window it never triggers.

## What it does NOT do

- No dip-buying. A previous bot on this account bought dips, made +$25.50 on
  its dev window, then lost −$142.62 in the live race by buying into a
  sustained downtrend. This bot never buys a falling asset.
- No leverage, no shorting (the protocol has no short side), no look-ahead.
- No clock, no randomness, no environment, no network. Fully deterministic:
  the same input stream produces byte-identical decisions.

## Practice-window result (1–4 Dec 2026, 288 steps)

Verified with `grade-local --driver process` (see STATUS.md):

| | score | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| This bot | **1.0349** | 1.0537 | 1.78% | 5 |
| hold (baseline) | 1.0000 | 1.0000 | 0.00% | 0 |
| momentum (baseline) | 0.6210 | 0.7880 | 21.20% | 440 |

The bot lost a little in the flat first half (−0.9% score, one small losing
RAY trade) and captured the last-day uptrend in the second half (+3.7%).

## Robustness (why these parameters, not the higher-scoring ones)

The practice window is one 3-day sample; the final window (11–14 Dec) is a
different draw. A local backtester replicating the harness fill math exactly
(validated to the micro-pBTC against `grade-local`) was used to grid-search
~1,000 configs and stress-test the winners on four scenarios: the practice
window as-is, time-reversed (trend first, flat after), return-negated (alts
fall ~7–10%), and trend-in-the-middle (up move, then flat). Ranking by
worst-case score across scenarios (a 0-trade scenario counts as 0.95, because
0 trades = ineligible for prizes):

| config | practice | reversed | negated | trend-middle | worst |
|---|---|---|---|---|---|
| **chosen: EMA 12/24, 50 bps, 30%** | 1.0349 | 0.9963 | 0.9870 | 1.0437 | **0.9870** |
| EMA 12/24, 25 bps, 50% (best on practice) | 1.0406 | 0.9456 | 0.9057 | 0.8414 | 0.8414 |
| Breakout-24, 50% (best overall on practice) | 1.0674 | 0.8835 | 0.8052 | 0.8864 | 0.8052 |
| Momentum-96, 200 bps, 30% | 1.0299 | 0.9726 | 0.9326 | 0.8772 | 0.8772 |

The highest practice scorers are buy-and-hold in disguise (they buy early and
never exit) and collapse to 0.80–0.89 when the trend is absent or reversed.
The chosen config is the best worst-case: it never scores below 0.987 in any
scenario, trades in every scenario (never ineligible), and still captures
+3.5% on the practice window. At 2× fees it keeps 1.0274 on practice
(worst 0.9835). Single-parameter perturbations all stay within ±0.035 of the
practice score.

## Implementation

`main.ts` — Node 22 erasable TypeScript, stdlib only (`node:readline`).
Money is BigInt pBTC throughout (exact integer fill math); EMAs are IEEE-754
doubles on closes, identical to the Python backtest. A shadow ledger (BTC
balance, quantities, pending orders) mirrors the harness so affordability
checks match the real fills. Malformed input lines are answered with `hold`;
the bot never crashes mid-stream and never skips an output line.

## Honest caveats

- The practice score (1.0349) is **not** a prediction for the final window.
  It is one sample. If 11–14 Dec is flat, expect ~0.99–1.00; if alts trend
  up, ~1.03–1.05; if they fall, ~0.99 (the bot stays mostly in BTC).
- The strategy captures at most one trend per asset per window and exits on
  the cross — a whipsawing window costs a few tenths of a percent per false
  entry (fees + small adverse moves).
- Only 3 prizes ($30 / $14 / $6) on a $50 pot, house bots can hold paid
  places, and the field was already 7 entries within 12 minutes of opening.
  A 1.03–1.05 may or may not make top 3 — it depends on what the other
  entries do in the same window, which is unknowable in advance.
