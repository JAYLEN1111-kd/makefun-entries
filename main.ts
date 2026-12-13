// Pump.fun paper sprint bot (own strategy).
//
// Idea: most new curves die; a minority catch a burst of many distinct buyers
// pushing net SOL in over ~half a minute. Buy only that burst, small and
// diversified (<=0.1 SOL, <=0.6 SOL total exposure on 10 SOL capital, so the
// 50% drawdown guardrail is never in play), cut losers fast, take half off
// into strength and trail the rest. One round trip per coin, never re-buy.
// Deterministic: decisions use only slot/event data, no clock, no randomness.

import { runBot, type OrderInput } from './vendor/makefun-bot.ts';

const SOL = 1_000_000_000;
const MIN_BUY = 12_000_000n; // 0.012 SOL: clears the 0.01 round-trip bar
const MAX_STAKE = 100_000_000n; // 0.1 SOL per coin
const MAX_EXPOSURE = 600_000_000n; // 0.6 SOL at cost across all positions
const WINDOW = 90; // slots of flow history for the entry signal (~36 s)

interface Flow {
  slot: number;
  buy: boolean;
  sol: number;
  user: string;
  price: number;
}
interface Coin {
  firstPrice: number;
  createdSlot: number;
  flow: Flow[];
}
interface Held {
  sinceSlot: number;
  peak: number; // best estimated value / cost seen
  tookHalf: boolean;
  probe: boolean;
}

const coins = new Map<string, Coin>();
const held = new Map<string, Held>();
const traded = new Set<string>(); // bought once already: never again
const probeMints = new Set<string>();
const boughtBig = new Set<string>(); // filled buys >= 0.01 SOL
const doneCoins = new Set<string>(); // completed round trips (distinct coins)
let firstSlot = -1;
let firstTime = 0;
let nowTime = 0;
const WINDOW_SECS = 6 * 3600; // final replay length

function priceOf(vQuote: bigint, vToken: bigint): number {
  return vToken > 0n ? Number(vQuote) / Number(vToken) : 0;
}

/** Estimated SOL back from selling the whole position now, net of curve fees. */
function sellValue(tokens: bigint, vQuote: bigint, vToken: bigint): number {
  const t = Number(tokens);
  return (Number(vQuote) * t) / (Number(vToken) + t) * 0.9875;
}

await runBot({
  onBatch(state, batch) {
    const { caps } = state.hello;
    const tx = state.txFeeLamports();
    const orders: OrderInput[] = [];
    const touched = new Set<string>();
    if (firstSlot < 0) firstSlot = batch.slot;

    // Round-trip bookkeeping for the >=20-coin guardrail.
    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      if (f.side === 'buy' && BigInt(f.quote_lamports) >= 10_000_000n) boughtBig.add(f.mint);
      if (f.side === 'sell' && boughtBig.has(f.mint)) doneCoins.add(f.mint);
    }

    // Fold this batch's events into per-coin flow history.
    for (const e of batch.events) {
      const t = e.block_time ?? Number(e.timestamp);
      if (t > 0) {
        if (firstTime === 0) firstTime = t;
        if (t > nowTime) nowTime = t;
      }
      touched.add(e.mint);
      let coin = coins.get(e.mint);
      if (coin === undefined) {
        coin = { firstPrice: 0, createdSlot: e.slot, flow: [] };
        coins.set(e.mint, coin);
      }
      if (e.event === 'CreateEvent') {
        coin.createdSlot = e.slot;
        coin.firstPrice = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
      } else if (e.event === 'TradeEvent') {
        const price = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (coin.firstPrice === 0) coin.firstPrice = price;
        coin.flow.push({
          slot: e.slot,
          buy: e.is_buy,
          sol: Number(BigInt(e.quote_amount)) / SOL,
          user: e.user,
          price,
        });
        if (coin.flow.length > 512) {
          coin.flow = coin.flow.filter((f) => f.slot >= batch.slot - 600);
        }
      }
    }

    const elapsed = firstTime > 0 && nowTime > firstTime
      ? nowTime - firstTime
      : (batch.slot - firstSlot) * 0.4; // ~0.4 s per Solana slot
    const flatten = elapsed > WINDOW_SECS - 600; // last 10 min: close everything ourselves

    const pendingSell = new Set<string>();
    const pendingBuy = new Set<string>();
    for (const p of state.pending.values()) {
      if (p.order.side === 'sell') pendingSell.add(p.order.mint);
      else pendingBuy.add(p.order.mint);
    }

    // --- Exits first: they free slots and lock in / cut losses. ---
    for (const [mint, pos] of state.positions) {
      let h = held.get(mint);
      if (h === undefined) {
        h = { sinceSlot: batch.slot, peak: 1, tookHalf: false, probe: probeMints.has(mint) };
        held.set(mint, h);
      }
      if (pendingSell.has(mint) || orders.length >= caps.max_orders_per_batch) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const cost = Number(pos.cost_lamports);
      if (cost <= 0) continue;
      const ratio = sellValue(pos.token_amount, curve.virtual_quote_reserves, curve.virtual_token_reserves) / cost;
      if (ratio > h.peak) h.peak = ratio;
      const age = batch.slot - h.sinceSlot;

      // Recent net flow, for the reversal exit.
      let net30 = 0;
      const coin = coins.get(mint);
      if (coin !== undefined) {
        for (const f of coin.flow) if (f.slot >= batch.slot - 30) net30 += f.buy ? f.sol : -f.sol;
      }

      let sellAll = false;
      let slippage = 3000;
      if (flatten) { sellAll = true; slippage = 10000; }
      else if (h.probe && (age > 75 || ratio >= 1.07 || ratio <= 0.9)) sellAll = true; // probe: quick in/out
      else if (ratio <= 0.82) { sellAll = true; slippage = 10000; } // stop loss
      else if (h.peak >= 1.25 && ratio <= h.peak * 0.82) sellAll = true; // trailing stop
      else if (age > 1800 && ratio < 1.1) sellAll = true; // stale: ~12 min, not working
      else if (age > 4500) sellAll = true; // hard time stop ~30 min
      else if (net30 < -1 && ratio < 1.05) sellAll = true; // flow reversed against us

      if (sellAll) {
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: slippage });
        pendingSell.add(mint);
      } else if (!h.tookHalf && ratio >= 1.5) {
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount / 2n, max_slippage_bps: 3000 });
        h.tookHalf = true;
        pendingSell.add(mint);
      }
    }
    for (const mint of [...held.keys()]) {
      if (!state.positions.has(mint) && !pendingBuy.has(mint)) held.delete(mint);
    }

    // --- Entries: rank touched coins by burst strength, buy the best few. ---
    let exposure = 0n;
    for (const pos of state.positions.values()) exposure += pos.cost_lamports;
    for (const p of state.pending.values()) {
      if (p.order.side === 'buy') exposure += BigInt(p.order.quote_lamports);
    }
    let free = state.freeCashLamports();
    let slots = caps.max_open_positions - state.committedPositionCount();

    interface Cand { mint: string; score: number; amount: bigint }
    const cands: Cand[] = [];
    for (const mint of touched) {
      if (traded.has(mint) || state.positions.has(mint) || pendingBuy.has(mint)) continue;
      const curve = state.curves.get(mint);
      const coin = coins.get(mint);
      if (curve === undefined || coin === undefined || curve.complete) continue;
      if (curve.real_quote_reserves < 1_500_000_000n) continue; // <1.5 SOL real: too thin
      if (batch.slot - coin.createdSlot > 6000) continue; // only young curves
      const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (coin.firstPrice > 0 && price > coin.firstPrice * 6) continue; // already vertical

      let net = 0, buySol = 0, sellSol = 0, buys = 0, netRecent = 0;
      const buyers = new Set<string>();
      let priceThen = 0;
      for (const f of coin.flow) {
        if (f.slot < batch.slot - WINDOW) continue;
        if (priceThen === 0) priceThen = f.price;
        if (f.buy) { buySol += f.sol; buys++; buyers.add(f.user); net += f.sol; }
        else { sellSol += f.sol; net -= f.sol; }
        if (f.slot >= batch.slot - 30) netRecent += f.buy ? f.sol : -f.sol;
      }
      if (priceThen === 0) continue;
      const up = price / priceThen - 1;
      if (net < 0.8 || buys < 5 || buyers.size < 4) continue;
      if (buySol < 3 * sellSol) continue; // buyers must dominate flow
      if (up < 0.03 || up > 1.2) continue; // rising, but not a blow-off top
      if (netRecent <= 0) continue; // burst still alive

      const cap = state.maxBuyLamports(mint);
      const amount = cap < MAX_STAKE ? cap : MAX_STAKE;
      if (amount < MIN_BUY) continue;
      cands.push({ mint, score: net * Math.sqrt(buyers.size), amount });
    }
    cands.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));

    for (const c of cands) {
      if (elapsed > WINDOW_SECS - 2400) break; // no fresh main positions in the last 40 min
      if (orders.length >= caps.max_orders_per_batch || slots <= 0) break;
      if (exposure + c.amount > MAX_EXPOSURE) continue;
      if (free < c.amount + tx) continue;
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: c.amount, max_slippage_bps: 2000 });
      traded.add(c.mint);
      exposure += c.amount;
      free -= c.amount + tx;
      slots--;
    }

    // --- Pacing probe: the guardrail needs >=20 coins with a >=0.01 SOL round
    // trip. If completed + in-flight coins lag the pace for ~26 by hour five,
    // open one tiny (0.012-0.015 SOL) quick round trip on a liquid coin that
    // is not dumping. Cost of a flat probe is ~0.0006 SOL in fees. ---
    const inFlight = new Set<string>([...doneCoins, ...state.positions.keys(), ...pendingBuy]);
    const expected = 26 * Math.min(1, elapsed / (WINDOW_SECS - 3600));
    const behind = elapsed > 900 && inFlight.size < expected - 1;
    const desperate = doneCoins.size < 20 && elapsed > WINDOW_SECS - 3600;
    if ((behind || desperate) && !flatten && slots > 0 && orders.length < caps.max_orders_per_batch) {
      for (const mint of touched) {
        if (traded.has(mint) || state.positions.has(mint) || pendingBuy.has(mint)) continue;
        const curve = state.curves.get(mint);
        const coin = coins.get(mint);
        if (curve === undefined || coin === undefined || curve.complete) continue;
        if (curve.real_quote_reserves < 1_200_000_000n) continue;
        if (batch.slot - coin.createdSlot > 9000) continue;
        let net = 0, buys = 0, priceThen = 0;
        for (const f of coin.flow) {
          if (f.slot < batch.slot - WINDOW) continue;
          if (priceThen === 0) priceThen = f.price;
          net += f.buy ? f.sol : -f.sol;
          if (f.buy) buys++;
        }
        if (buys < 2 || net < -0.2) continue;
        const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
        if (priceThen > 0 && price < priceThen * 0.75) continue; // not into a dump
        const cap = state.maxBuyLamports(mint);
        const amount = cap < 15_000_000n ? cap : 15_000_000n;
        if (amount < MIN_BUY || exposure + amount > MAX_EXPOSURE || free < amount + tx) continue;
        orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: 2000 });
        traded.add(mint);
        probeMints.add(mint);
        break; // one probe per batch spreads them out
      }
    }
    return orders;
  },
});
