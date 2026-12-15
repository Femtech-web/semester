// Live contribution checks on mainnet data. Run: node --env-file=.env --import tsx scripts/evidence/contribution-checks.ts
import fs from "node:fs";
import { CoinGecko, checkContribution, jupiterQuoter, localEstimate, weeklyUsdcFor, USDC_MINT, SOL_MINT } from "../../packages/semester-engine/src/index.ts";

const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const quote = jupiterQuoter();
const WEEKLY_NGN = 25_000;
const WANTED = 2;

const named: [string, string][] = [
  ["USDC", USDC_MINT],
  ["SOL", SOL_MINT],
  ["BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"],
  ["JUP", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"],
  ["ANT", "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe"],
];

// thin but living long-tail tokens: pools older than 90 days with recent trades, smallest reserves first
async function thinCandidates(): Promise<[string, string][]> {
  const d = await cg.get("/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=300&reserve_in_usd_max=8000&h24_volume_usd_min=100&pool_created_hour_min=2160&sort=h24_volume_usd_desc&page=1");
  const seen = new Set(named.map((n) => n[1]));
  const out: [string, string][] = [];
  for (const p of d.data) {
    const base = p.relationships.base_token.data.id.replace("solana_", "");
    const quoteMint = p.relationships.quote_token.data.id.replace("solana_", "");
    if (seen.has(base) || ![USDC_MINT, SOL_MINT].includes(quoteMint)) continue;
    seen.add(base);
    out.push([p.attributes.name.split(" / ")[0], base]);
    if (out.length >= 6) break;
  }
  return out;
}

const { rate, updatedAt } = await cg.usdcIn("ngn");
const weekly = weeklyUsdcFor(WEEKLY_NGN, rate);
const rows: any[] = [];
for (const [name, mint] of [...named, ...(await thinCandidates())]) {
  const market = mint === USDC_MINT ? null : await cg.market(mint).catch(() => null);
  const c = await checkContribution({ inputMint: mint, wantedWeeks: WANTED, weeklyUsdc: weekly, market, quote });
  const row = {
    token: name, mint, coinGeckoCoinId: market?.coinId ?? null, verdict: c.verdict, weeksFunded: c.weeks, wanted: WANTED,
    marketCostPct: +c.marketCostPct.toFixed(3), referenceUsd: +c.referenceUsd.toFixed(2), expectedUsdc: Number(c.expectedUsdc) / 1e6, guaranteedUsdc: Number(c.guaranteedUsdc) / 1e6,
    reserveUsd: market?.reserveUsd ? Math.round(market.reserveUsd) : null, volume24hUsd: market?.volume24hUsd ? Math.round(market.volume24hUsd) : null,
    lastTradeMinutesAgo: market?.lastTradeAt ? Math.round((Date.now() / 1000 - market.lastTradeAt) / 60) : null,
    route: c.quote?.route ?? null, quoteSlot: (c.quote?.raw as any)?.contextSlot ?? null, reasons: c.reasons,
  };
  rows.push({ ...row, market, quote: c.quote ? { ...c.quote, inAmount: String(c.quote.inAmount), outAmount: String(c.quote.outAmount), minOut: String(c.quote.minOut) } : null });
  console.log(`${row.verdict.padEnd(7)} ${name.padEnd(10)} weeks ${row.weeksFunded}/${WANTED} cost ${row.marketCostPct}% reserve $${row.reserveUsd} vol24 $${row.volume24hUsd} lastTrade ${row.lastTradeMinutesAgo}m | ${row.reasons[0]?.slice(0, 120)}`);
}
fs.mkdirSync("docs/results", { recursive: true });
const at = new Date().toISOString();
fs.writeFileSync("docs/results/contribution-checks.json", JSON.stringify({ at, plan: { weeklyNgn: WEEKLY_NGN, usdcInNgn: rate, rateUpdatedAt: updatedAt, weeklyUsdc: Number(weekly) / 1e6, weeklyNgnEstimate: localEstimate(weekly, rate) }, rule: { maxMarketCostPct: 2, maxTradeAgeHours: 24, slippageBps: 50 }, rows }, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
console.log(`weekly ₦${WEEKLY_NGN} = ${Number(weekly) / 1e6} USDC at ₦${rate} (CoinGecko, ${new Date(updatedAt * 1000).toISOString()})`);
