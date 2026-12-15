// The contribution check: what a sponsor's tokens are worth (CoinGecko), what
// selling them actually returns (Jupiter), and how many full weeks that funds.

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SOL_MINT = "So11111111111111111111111111111111111111112";

/** A sponsor shouldn't lose more than this share of their gift to the market. Liquid tokens measured 0.0–0.15% in S2, so this only bites on thin markets. */
export const MAX_MARKET_COST = 0.02;
/** With no trade in a day, CoinGecko has no current price to compare an executable quote against. */
export const MAX_TRADE_AGE_SECS = 86_400;
/** On-chain minimum for the swap; the weeks funded are computed from this guaranteed amount. */
export const SLIPPAGE_BPS = 50;

export interface Market {
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  lastTradeAt: number | null;
  coinId: string | null;
  symbol: string | null;
  decimals: number;
  topPool?: { address: string; dex: string; reserveUsd: number; trades24h: number } | null;
  fetchedAt: number;
}

export interface Quote {
  inAmount: bigint;
  outAmount: bigint;
  minOut: bigint;
  priceImpactPct: number;
  route: string;
  raw: unknown;
}

export type QuoteFn = (inputMint: string, inAmount: bigint) => Promise<Quote | null>;

export type Verdict = "accept" | "reduce" | "refuse";

export interface Check {
  verdict: Verdict;
  weeks: number;
  wantedWeeks: number;
  inputMint: string;
  inputAmount: bigint;
  guaranteedUsdc: bigint;
  expectedUsdc: bigint;
  referenceUsd: number;
  marketCostPct: number;
  reasons: string[];
  market: Market | null;
  quote: Quote | null;
  remainingWeeks: number;
}

const usd = (micro: bigint) => Number(micro) / 1e6;
const fmt = (n: number) => `$${n.toFixed(2)}`;

/** Market cost of selling `inAmount`: share of the CoinGecko reference value that doesn't arrive. */
export function marketCost(inAmount: bigint, outUsdcMicro: bigint, priceUsd: number, decimals: number): number {
  const reference = (Number(inAmount) / 10 ** decimals) * priceUsd;
  return reference > 0 ? 1 - usd(outUsdcMicro) / reference : 1;
}

/** Input needed so the guaranteed output covers `needUsdc`, re-quoted until it does (at most 4 quotes). */
async function sizeFor(mint: string, needUsdc: bigint, m: Market, quote: QuoteFn): Promise<Quote | null> {
  let inAmount = BigInt(Math.ceil((usd(needUsdc) / m.priceUsd!) * 10 ** m.decimals * (1 + SLIPPAGE_BPS / 10_000 + 0.002)));
  for (let i = 0; i < 4; i++) {
    const q = await quote(mint, inAmount);
    if (!q) return null;
    if (q.minOut >= needUsdc) return q;
    inAmount = (inAmount * needUsdc) / (q.minOut > 0n ? q.minOut : 1n) + 1n;
    inAmount += inAmount / 1000n;
  }
  return null;
}

export async function checkContribution(p: {
  inputMint: string;
  wantedWeeks: number;
  weeklyUsdc: bigint;
  holding?: bigint;
  market: Market | null;
  quote: QuoteFn;
  now?: number;
}): Promise<Check> {
  const now = p.now ?? Math.floor(Date.now() / 1000);
  const base = { wantedWeeks: p.wantedWeeks, inputMint: p.inputMint, market: p.market, remainingWeeks: 0 };
  const refuse = (reasons: string[], extra: Partial<Check> = {}): Check => ({
    ...base, verdict: "refuse", weeks: 0, inputAmount: 0n, guaranteedUsdc: 0n, expectedUsdc: 0n, referenceUsd: 0, marketCostPct: 0, quote: null, remainingWeeks: p.wantedWeeks, reasons, ...extra,
  });

  if (p.inputMint === USDC_MINT) {
    const affordable = p.holding !== undefined ? Number(p.holding / p.weeklyUsdc) : p.wantedWeeks;
    const weeks = Math.min(p.wantedWeeks, affordable);
    if (weeks < 1) return refuse([`You have ${fmt(usd(p.holding ?? 0n))} in USDC; one week is ${fmt(usd(p.weeklyUsdc))}.`]);
    const amount = p.weeklyUsdc * BigInt(weeks);
    return { ...base, verdict: weeks === p.wantedWeeks ? "accept" : "reduce", weeks, inputAmount: amount, guaranteedUsdc: amount, expectedUsdc: amount, referenceUsd: usd(amount), marketCostPct: 0, quote: null, remainingWeeks: p.wantedWeeks - weeks, reasons: ["USDC goes straight in. No swap, no market cost."] };
  }

  const m = p.market;
  if (!m || !m.priceUsd) return refuse(["CoinGecko has no market price for this token, so there's no way to tell what you'd be giving."]);
  if (m.lastTradeAt === null || now - m.lastTradeAt > MAX_TRADE_AGE_SECS) {
    const age = m.lastTradeAt ? `${Math.round((now - m.lastTradeAt) / 3600)} hours` : "an unknown time";
    return refuse([`Its last trade was ${age} ago. With no live market, its price isn't a real price.`]);
  }

  let wanted = p.wantedWeeks;
  if (p.holding !== undefined) {
    const holdingUsd = (Number(p.holding) / 10 ** m.decimals) * m.priceUsd;
    wanted = Math.min(wanted, Math.floor(holdingUsd / usd(p.weeklyUsdc)));
    if (wanted < 1) return refuse([`Your tokens are worth about ${fmt(holdingUsd)}; one week is ${fmt(usd(p.weeklyUsdc))}.`]);
  }

  const tryWeeks = async (k: number) => {
    const q = await sizeFor(p.inputMint, p.weeklyUsdc * BigInt(k), m, p.quote);
    if (!q) return null;
    if (p.holding !== undefined && q.inAmount > p.holding) return null;
    return { q, cost: marketCost(q.inAmount, q.outAmount, m.priceUsd!, m.decimals) };
  };

  const full = await tryWeeks(wanted);
  const done = (k: number, r: { q: Quote; cost: number }, verdict: Verdict, reasons: string[]): Check => ({
    ...base, verdict, weeks: k, inputAmount: r.q.inAmount, guaranteedUsdc: r.q.minOut, expectedUsdc: r.q.outAmount,
    referenceUsd: (Number(r.q.inAmount) / 10 ** m.decimals) * m.priceUsd!, marketCostPct: r.cost * 100, quote: r.q, remainingWeeks: p.wantedWeeks - k, reasons,
  });

  if (full && full.cost <= MAX_MARKET_COST) {
    const extra = wanted < p.wantedWeeks ? [`That's all your balance covers; ${p.wantedWeeks - wanted} week(s) stay open.`] : [];
    return done(wanted, full, wanted === p.wantedWeeks ? "accept" : "reduce", [`Selling it returns ${fmt(usd(full.q.outAmount))} against a CoinGecko value of ${fmt((Number(full.q.inAmount) / 10 ** m.decimals) * m.priceUsd)}: a ${(full.cost * 100).toFixed(2)}% market cost.`, ...extra]);
  }

  // largest number of weeks the market can absorb within the limit
  let lo = 1, hi = wanted - 1, best: { k: number; r: { q: Quote; cost: number } } | null = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const r = await tryWeeks(mid);
    if (r && r.cost <= MAX_MARKET_COST) { best = { k: mid, r }; lo = mid + 1; } else { hi = mid - 1; }
  }
  const lost = full ? `${(full.cost * 100).toFixed(1)}%` : "too much";
  if (best) {
    return done(best.k, best.r, "reduce", [
      `Selling enough for ${wanted} weeks would lose ${lost} of its value to a thin market.`,
      `${best.k} week(s) cost ${(best.r.cost * 100).toFixed(2)}%. The other ${p.wantedWeeks - best.k} can be covered with another asset.`,
    ]);
  }
  const one = full && wanted === 1 ? full : await tryWeeks(1);
  return refuse(
    [one
      ? `Even one week (${fmt(usd(p.weeklyUsdc))}) would sell at a ${(one.cost * 100).toFixed(1)}% loss against CoinGecko's price. The market is too thin to turn this token into a reliable allowance.`
      : "No route can sell enough of this token to fund a single week."],
    one ? { quote: one.q, inputAmount: one.q.inAmount, expectedUsdc: one.q.outAmount, guaranteedUsdc: one.q.minOut, referenceUsd: (Number(one.q.inAmount) / 10 ** m.decimals) * m.priceUsd, marketCostPct: one.cost * 100 } : {}
  );
}

/** USDC per week for a local-currency need, at CoinGecko's current USDC rate. */
export function weeklyUsdcFor(localPerWeek: number, usdcInLocal: number): bigint {
  return BigInt(Math.ceil((localPerWeek / usdcInLocal) * 1e6));
}

/** Estimated local purchasing power of a USDC amount today; never a promise. */
export function localEstimate(usdcMicro: bigint, usdcInLocal: number): number {
  return usd(usdcMicro) * usdcInLocal;
}

export * from "./coingecko.ts";
export * from "./jupiter.ts";
