// A living demo semester with real 7-day weeks, partly prepaid, so judges can prepay the rest.
// Run: node --env-file=.env --import tsx scripts/demo/seed-demo-plan.ts
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { createScheduleIx, findSchedulePda, fundIx } from "../../packages/escrow-sdk/src/index.ts";
import { CoinGecko, checkContribution, jupiterQuoter, weeklyUsdcFor, USDC_MINT, SOL_MINT } from "../../packages/semester-engine/src/index.ts";
import { deployments, explorer, key, send, pk } from "../lib.ts";

const WEEK = 604_800, WEEKS = 14, WEEKLY_NGN = 25_000;
const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const relayer = key("relayer"), student = key("student"), mintAuth = key("mintauth");
const usdc = pk(deployments().testUsdcMint);
const { rate } = await cg.usdcIn("ngn");
const weekly = weeklyUsdcFor(WEEKLY_NGN, rate);
const start = Math.floor(Date.now() / 1000) + 60;
const meta = { v: 1, name: "Tolu", currency: "ngn", weeklyLocal: WEEKLY_NGN, rate, weeks: WEEKS, start, weekSecs: WEEK };
const scheduleId = BigInt(Date.now());
const schedule = findSchedulePda(student.publicKey, scheduleId);
const out: string[] = [];

let r = await send([createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint: usdc, scheduleId, amountPerPeriod: weekly, startTs: start, periodSecs: WEEK, periods: WEEKS, planHash: createHash("sha256").update(JSON.stringify(meta)).digest() })], relayer, [student]);
out.push(`create ${explorer(r.sig)}`);
for (const [who, mint, first, count] of [[key("sponsorA"), USDC_MINT, 0, 4], [key("sponsorB"), "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe", 4, 2], [key("sponsorC"), SOL_MINT, 6, 1]] as const) {
  const market = mint === USDC_MINT ? null : await cg.market(mint);
  const c = await checkContribution({ inputMint: mint, wantedWeeks: count, weeklyUsdc: weekly, market, quote: jupiterQuoter() });
  if (c.verdict === "refuse") { out.push(`refused ${mint}: ${c.reasons[0]}`); continue; }
  const ata = getAssociatedTokenAddressSync(usdc, who.publicKey);
  r = await send([createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, ata, who.publicKey, usdc), createMintToInstruction(usdc, ata, mintAuth.publicKey, weekly * BigInt(c.weeks)), fundIx({ funder: who.publicKey, schedule, mint: usdc, firstPeriod: first, count: c.weeks })], relayer, [who, mintAuth]);
  out.push(`fund weeks ${first + 1}-${first + c.weeks} (${c.verdict}, ${c.marketCostPct.toFixed(2)}%) ${explorer(r.sig)}`);
}
const p = Buffer.from(JSON.stringify(meta)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const path = `/s/${schedule.toBase58()}?p=${p}`;
fs.writeFileSync("deployments/demo-plan-path.txt", path + "\n");
console.log(out.join("\n"));
console.log(path);
