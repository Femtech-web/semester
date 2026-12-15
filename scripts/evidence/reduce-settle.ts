// A real reduced contribution on the living demo plan: a long-tail token asked to cover more weeks than its market
// can carry within 2%, settled in test USDC for exactly the weeks the live check approved.
// Run: node --env-file=.env --import tsx scripts/evidence/reduce-settle.ts <mint> [wantedWeeks]
import fs from "node:fs";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { decodeSchedule, fundIx, openRun } from "../../packages/escrow-sdk/src/index.ts";
import { CoinGecko, checkContribution, jupiterQuoter } from "../../packages/semester-engine/src/index.ts";
import { ROOT, conn, deployments, explorer, key, send, pk } from "../lib.ts";

const mint = process.argv[2], wanted = Number(process.argv[3] ?? 5);
const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const usdc = pk(deployments().testUsdcMint);
const relayer = key("relayer"), mintAuth = key("mintauth"), sponsor = key("sponsorC");
const path = fs.readFileSync(`${ROOT}/deployments/demo-plan-path.txt`, "utf8").trim();
const schedule = pk(path.split("?")[0].split("/").pop()!);
const s = decodeSchedule((await conn.getAccountInfo(schedule))!.data, schedule);
const run = openRun(s, Math.floor(Date.now() / 1000))!;
const market = await cg.market(mint);
const c = await checkContribution({ inputMint: mint, wantedWeeks: Math.min(wanted, run.count), weeklyUsdc: s.amountPerPeriod, market, quote: jupiterQuoter() });
console.log(c.verdict, c.weeks, c.reasons);
let sig: string | null = null;
if (c.verdict !== "refuse") {
  const ata = getAssociatedTokenAddressSync(usdc, sponsor.publicKey);
  const r = await send([createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, ata, sponsor.publicKey, usdc), createMintToInstruction(usdc, ata, mintAuth.publicKey, s.amountPerPeriod * BigInt(c.weeks)), fundIx({ funder: sponsor.publicKey, schedule, mint: usdc, firstPeriod: run.first, count: c.weeks })], relayer, [sponsor, mintAuth]);
  sig = r.ok ? r.sig : null;
  console.log(r.ok ? "settled" : "failed", explorer(r.sig));
}
fs.writeFileSync(`${ROOT}/docs/results/reduce-settle.json`, JSON.stringify({
  at: new Date().toISOString(), schedule: schedule.toBase58(), mint, symbol: market.symbol, coinId: market.coinId, wanted: Math.min(wanted, run.count), verdict: c.verdict, weeks: c.weeks, firstWeek: run.first + 1,
  marketCostPct: +c.marketCostPct.toFixed(3), referenceUsd: +c.referenceUsd.toFixed(2), expectedUsdc: Number(c.expectedUsdc) / 1e6, guaranteedUsdc: Number(c.guaranteedUsdc) / 1e6, reserveUsd: market.reserveUsd, route: c.quote?.route, slot: (c.quote?.raw as any)?.contextSlot, reasons: c.reasons, settledUsdc: Number(s.amountPerPeriod * BigInt(c.weeks)) / 1e6, sig,
}, null, 2));
