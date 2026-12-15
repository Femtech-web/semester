// Looks for a real "reduce" verdict: a long-tail token that can fund some weeks but not all within the 2% limit.
// Run: node --env-file=.env --import tsx scripts/evidence/find-reduce.ts
import fs from "node:fs";
import { CoinGecko, checkContribution, jupiterQuoter, weeklyUsdcFor, USDC_MINT, SOL_MINT } from "../../packages/semester-engine/src/index.ts";

const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const { rate } = await cg.usdcIn("ngn");
const weekly = weeklyUsdcFor(25_000, rate);
const WANTED = 6;
const found: unknown[] = [];
const tried: unknown[] = [];
for (const [lo, hi] of [[20_000, 80_000], [80_000, 250_000], [8_000, 20_000]]) {
  const d = await cg.get(`/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=${lo}&reserve_in_usd_max=${hi}&h24_volume_usd_min=2000&pool_created_hour_min=720&sort=h24_volume_usd_desc&page=1`);
  for (const p of d.data.slice(0, 8)) {
    const base = p.relationships.base_token.data.id.replace("solana_", "");
    if ([USDC_MINT, SOL_MINT].includes(base)) continue;
    const market = await cg.market(base).catch(() => null);
    if (!market) continue;
    const c = await checkContribution({ inputMint: base, wantedWeeks: WANTED, weeklyUsdc: weekly, market, quote: jupiterQuoter() });
    const row = { name: p.attributes.name, mint: base, coinId: market.coinId, reserveUsd: Math.round(market.reserveUsd ?? 0), verdict: c.verdict, weeks: c.weeks, wanted: WANTED, marketCostPct: +c.marketCostPct.toFixed(2), reasons: c.reasons };
    tried.push(row);
    console.log(`${c.verdict.padEnd(7)} ${String(p.attributes.name).padEnd(22)} weeks ${c.weeks}/${WANTED} cost ${row.marketCostPct}% reserve $${row.reserveUsd}`);
    if (c.verdict === "reduce" && c.weeks < WANTED) found.push(row);
    if (found.length >= 2) break;
  }
  if (found.length >= 2) break;
}
fs.writeFileSync("docs/results/reduce-search.json", JSON.stringify({ at: new Date().toISOString(), weeklyUsdc: Number(weekly) / 1e6, wanted: WANTED, found, tried }, null, 2));
console.log(found.length ? `found ${found.length} genuine reduction(s)` : "no reduction found in this sample");
