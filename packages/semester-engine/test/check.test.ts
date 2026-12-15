import { test } from "node:test";
import assert from "node:assert/strict";
import { checkContribution, MAX_MARKET_COST, USDC_MINT, type Market, type QuoteFn } from "../src/index.ts";

const NOW = 1_800_000_000;
const WEEK_USDC = 18_270_000n; // ₦25,000 at ₦1,368.6
const market = (over: Partial<Market> = {}): Market => ({ priceUsd: 2, reserveUsd: 1e6, volume24hUsd: 1e5, lastTradeAt: NOW - 60, coinId: null, symbol: "TKN", decimals: 6, fetchedAt: NOW, ...over });

/** A constant-product pool with `depthUsd` of USDC on one side and a 0.25% fee. */
const pool = (depthUsd: number, price = 2, decimals = 6): QuoteFn => async (_mint, inAmount) => {
  const x = depthUsd / price, y = depthUsd;
  const dx = (Number(inAmount) / 10 ** decimals) * 0.9975;
  const out = BigInt(Math.floor(((y * dx) / (x + dx)) * 1e6));
  return { inAmount, outAmount: out, minOut: (out * 9950n) / 10000n, priceImpactPct: 0, route: "test", raw: {} };
};

test("USDC goes straight in", async () => {
  const c = await checkContribution({ inputMint: USDC_MINT, wantedWeeks: 3, weeklyUsdc: WEEK_USDC, market: null, quote: pool(1), now: NOW });
  assert.equal(c.verdict, "accept");
  assert.equal(c.guaranteedUsdc, WEEK_USDC * 3n);
});

test("a deep market is accepted and the guaranteed amount covers every week", async () => {
  const c = await checkContribution({ inputMint: "TKN", wantedWeeks: 4, weeklyUsdc: WEEK_USDC, market: market(), quote: pool(5_000_000), now: NOW });
  assert.equal(c.verdict, "accept");
  assert.equal(c.weeks, 4);
  assert.ok(c.guaranteedUsdc >= WEEK_USDC * 4n);
  assert.ok(c.marketCostPct < 1);
});

test("a thin market is reduced to the weeks it can carry within the limit", async () => {
  const c = await checkContribution({ inputMint: "TKN", wantedWeeks: 8, weeklyUsdc: WEEK_USDC, market: market(), quote: pool(6_000), now: NOW });
  assert.equal(c.verdict, "reduce");
  assert.ok(c.weeks >= 1 && c.weeks < 8);
  assert.ok(c.marketCostPct <= MAX_MARKET_COST * 100);
  assert.equal(c.remainingWeeks, 8 - c.weeks);
});

test("a market too thin for one week is refused, with the real loss stated", async () => {
  const c = await checkContribution({ inputMint: "TKN", wantedWeeks: 2, weeklyUsdc: WEEK_USDC, market: market(), quote: pool(400), now: NOW });
  assert.equal(c.verdict, "refuse");
  assert.equal(c.weeks, 0);
  assert.ok(c.marketCostPct > MAX_MARKET_COST * 100);
  assert.match(c.reasons[0], /Even one week/);
});

test("a stale market or a missing price is refused before any quote", async () => {
  let quoted = 0;
  const spy: QuoteFn = async (...a) => { quoted++; return pool(1e6)(...a); };
  assert.equal((await checkContribution({ inputMint: "TKN", wantedWeeks: 1, weeklyUsdc: WEEK_USDC, market: market({ lastTradeAt: NOW - 2 * 86_400 }), quote: spy, now: NOW })).verdict, "refuse");
  assert.equal((await checkContribution({ inputMint: "TKN", wantedWeeks: 1, weeklyUsdc: WEEK_USDC, market: market({ priceUsd: null }), quote: spy, now: NOW })).verdict, "refuse");
  assert.equal(quoted, 0);
});

test("a sponsor can't promise more weeks than their balance covers", async () => {
  const c = await checkContribution({ inputMint: "TKN", wantedWeeks: 6, weeklyUsdc: WEEK_USDC, holding: 30_000_000n, market: market(), quote: pool(5_000_000), now: NOW });
  assert.equal(c.verdict, "reduce");
  assert.equal(c.weeks, 3);
  assert.ok(c.inputAmount <= 30_000_000n);
});

test("the 2% limit sits well above what liquid tokens cost", async () => {
  // S2 measured SOL, BONK, JUP and ANT at 0.0-0.15% for $10-$100
  const c = await checkContribution({ inputMint: "TKN", wantedWeeks: 5, weeklyUsdc: WEEK_USDC, market: market(), quote: pool(250_000), now: NOW });
  assert.equal(c.verdict, "accept");
  assert.ok(c.marketCostPct < MAX_MARKET_COST * 100 / 2);
});
