// BTC Ledger bot — trend-following, capital-preservation first.
// Node 22 erasable TypeScript, stdlib only. No network, no clock, no env,
// no randomness: fully deterministic — the same input stream always yields
// the same output lines byte for byte.
//
// Strategy (see STRATEGY.md for the full reasoning):
//   * Per asset (ETH, SOL, RAY vs BTC): EMA-12 vs EMA-24 on closes (pBTC).
//   * BUY 30% of equity when EMA-12 > EMA-24 * 1.005 (50 bps of trend).
//   * SELL 100% of the position when EMA-12 < EMA-24 (trend broken), or on a
//     4% trailing stop from the peak close since entry (tail-risk net).
//   * Eligibility insurance: if zero trades by step 250, buy 20% (the
//     minimum) of the asset with the strongest EMA ratio, so the entry always
//     clears the "at least 1 filled trade" bar.
//   * Otherwise HOLD (stay in BTC). When no trend is confirmed, BTC is the
//     position: zero drawdown beats a coin-flip alt trade.
//
// Money is tracked in BigInt (pBTC) so the fill math is exact: a buy spends
// floor(E * pct / 100) of equity, fills at the NEXT candle's open, 0.3% fee.
// The bot keeps a shadow ledger (BTC balance, quantities, pending orders)
// mirroring the harness, so its affordability checks match the real fills.
import * as readline from "node:readline";

const PBTC: bigint = 1000000000000n; // 1 BTC in pBTC
const QTY: bigint = 1000000000000n; // quantity scale: 1 whole unit
const BPS: bigint = 10000n;
const FEE_BPS: bigint = 30n; // 0.3% per fill
const STEP_MS = 15 * 60 * 1000; // 15 minutes per step

const ASSETS: string[] = ["ETH", "SOL", "RAY"];

// Tuned parameters (grid-searched + stress-tested on the 1–4 Dec practice
// window; see STRATEGY.md). Do not retune without re-running the stress
// scenarios — the practice window alone rewards over-aggressive configs.
const FAST = 12;
const SLOW = 24;
const THRESH = 50 / 10000; // 50 bps: fast EMA must exceed slow EMA by this
const SIZE_PCT = 30; // buy 30% of equity per asset
const STOP_BPS = 400; // 4% trailing stop from peak close since entry
const FALLBACK_STEP = 250; // eligibility insurance trigger
const FALLBACK_PCT = 20; // minimum legal trade size

type Candle = {
  asset: string;
  t: number;
  o: bigint;
  h: bigint;
  l: bigint;
  c: bigint;
};

type Pending = { side: "buy" | "sell"; amount: bigint; tDec: number };

function afterFee(x: bigint): bigint {
  return (x * (BPS - FEE_BPS)) / BPS;
}

function value(qty: bigint, price: bigint): bigint {
  return (qty * price) / QTY;
}

class Bot {
  private btc: bigint = PBTC;
  private qty: Map<string, bigint> = new Map(
    ASSETS.map((a) => [a, 0n] as [string, bigint]),
  );
  private latest: Map<string, bigint> = new Map();
  private pending: Map<string, Pending> = new Map();
  private pendingBuySpend: bigint = 0n;
  private emaF: Map<string, number> = new Map();
  private emaS: Map<string, number> = new Map();
  private streak: Map<string, number> = new Map(
    ASSETS.map((a) => [a, 0] as [string, number]),
  );
  private peak: Map<string, number> = new Map();
  private step = -1;
  private lastT = -1;
  private tradesDone = 0;

  private equity(): bigint {
    let e = this.btc;
    for (const a of ASSETS) {
      const q = this.qty.get(a) ?? 0n;
      const p = this.latest.get(a);
      if (q > 0n && p !== undefined) e += value(q, p);
    }
    return e;
  }

  // Apply this asset's pending order, which fills at this line's open if
  // this line is exactly one step after the decision. Mirrors the harness:
  // buy spends the decided amount, fee taken, quantity = afterFee * QTY / open.
  private applyPending(cd: Candle): void {
    const pend = this.pending.get(cd.asset);
    if (pend === undefined) return;
    this.pending.delete(cd.asset);
    if (cd.t !== pend.tDec + STEP_MS) {
      // No candle at the next step: order rejected, nothing changes.
      if (pend.side === "buy") this.pendingBuySpend -= pend.amount;
      return;
    }
    if (pend.side === "buy") {
      this.pendingBuySpend -= pend.amount;
      const q = (afterFee(pend.amount) * QTY) / cd.o;
      if (q > 0n) {
        this.btc -= pend.amount;
        this.qty.set(cd.asset, (this.qty.get(cd.asset) ?? 0n) + q);
        this.peak.set(cd.asset, Number(cd.o));
      }
    } else {
      const proceeds = afterFee(value(pend.amount, cd.o));
      this.btc += proceeds;
      this.qty.set(cd.asset, (this.qty.get(cd.asset) ?? 0n) - pend.amount);
    }
  }

  private shouldExit(a: string, c: number): boolean {
    // Trailing stop: 4% below the peak close since entry. Updates the peak
    // first (same order as the backtest).
    if (this.peak.has(a)) {
      const pk = Math.max(this.peak.get(a) as number, c);
      this.peak.set(a, pk);
      if (c < pk * (1 - STOP_BPS / 10000)) return true;
    } else {
      this.peak.set(a, c);
    }
    // Trend broken: fast EMA crossed back below the slow EMA.
    if ((this.emaF.get(a) as number) < (this.emaS.get(a) as number)) {
      return true;
    }
    return false;
  }

  decide(cd: Candle): string {
    const a = cd.asset;
    if (this.step < 0 || cd.t !== this.lastT) this.step += 1;
    this.lastT = cd.t;
    this.applyPending(cd);
    this.latest.set(a, cd.c);

    // EMAs on closes (float, seeded with the first close).
    const c = Number(cd.c);
    const af = 2 / (FAST + 1);
    const as = 2 / (SLOW + 1);
    const prevF = this.emaF.get(a);
    const prevS = this.emaS.get(a);
    this.emaF.set(a, prevF === undefined ? c : c * af + prevF * (1 - af));
    this.emaS.set(a, prevS === undefined ? c : c * as + prevS * (1 - as));

    const emaF = this.emaF.get(a) as number;
    const emaS = this.emaS.get(a) as number;
    const sigUp = emaF > emaS * (1 + THRESH);
    this.streak.set(a, sigUp ? (this.streak.get(a) as number) + 1 : 0);

    const held = (this.qty.get(a) ?? 0n) > 0n;
    let out = '{"action":"hold"}';

    if (held) {
      if (this.shouldExit(a, c)) {
        this.pending.set(a, {
          side: "sell",
          amount: this.qty.get(a) as bigint,
          tDec: cd.t,
        });
        this.peak.delete(a);
        out = '{"action":"sell","pct":100}';
      }
    } else if ((this.streak.get(a) as number) >= 1) {
      // Confirmed uptrend: buy 30% of equity, if affordable after pending buys.
      const spend = (this.equity() * BigInt(SIZE_PCT)) / 100n;
      if (spend <= this.btc - this.pendingBuySpend) {
        this.pending.set(a, { side: "buy", amount: spend, tDec: cd.t });
        this.pendingBuySpend += spend;
        this.tradesDone += 1;
        out = `{"action":"buy","pct":${SIZE_PCT}}`;
      }
    } else if (
      this.step >= FALLBACK_STEP &&
      this.tradesDone === 0 &&
      (this.qty.get(a) ?? 0n) === 0n
    ) {
      // Eligibility insurance: no trade all window — take one minimum-size
      // trade on the strongest asset so the entry clears the 1-trade bar.
      let best = ASSETS[0];
      let bestRatio = -Infinity;
      for (const x of ASSETS) {
        const f = this.emaF.get(x);
        const s = this.emaS.get(x);
        if (f === undefined || s === undefined) continue;
        const r = f / s;
        if (r > bestRatio) {
          bestRatio = r;
          best = x;
        }
      }
      if (a === best) {
        const spend = (this.equity() * BigInt(FALLBACK_PCT)) / 100n;
        if (spend <= this.btc - this.pendingBuySpend) {
          this.pending.set(a, { side: "buy", amount: spend, tDec: cd.t });
          this.pendingBuySpend += spend;
          this.tradesDone += 1;
          out = `{"action":"buy","pct":${FALLBACK_PCT}}`;
        }
      }
    }
    return out;
  }
}

async function main(): Promise<void> {
  const bot = new Bot();
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    let out = '{"action":"hold"}';
    try {
      const x = JSON.parse(line) as {
        asset?: unknown;
        t?: unknown;
        open?: unknown;
        high?: unknown;
        low?: unknown;
        close?: unknown;
      };
      if (
        typeof x.asset === "string" &&
        ASSETS.includes(x.asset) &&
        typeof x.t === "number" &&
        typeof x.open === "string" &&
        typeof x.high === "string" &&
        typeof x.low === "string" &&
        typeof x.close === "string"
      ) {
        out = bot.decide({
          asset: x.asset,
          t: x.t,
          o: BigInt(x.open),
          h: BigInt(x.high),
          l: BigInt(x.low),
          c: BigInt(x.close),
        });
      }
    } catch {
      // Malformed line: answer hold, never crash, never skip a line.
      out = '{"action":"hold"}';
    }
    process.stdout.write(out + "\n");
  }
}

main().catch(() => {
  // Never die mid-stream on an unexpected error.
  process.exit(0);
});
