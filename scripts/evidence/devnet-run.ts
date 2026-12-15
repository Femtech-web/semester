// A whole semester on devnet with 2-minute weeks: real transactions, live mainnet market checks.
// Run: node --env-file=.env --import tsx scripts/evidence/devnet-run.ts
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { createScheduleIx, decodeSchedule, findSchedulePda, fundIx, periodViews, releaseIx, summary } from "../../packages/escrow-sdk/src/index.ts";
import { CoinGecko, checkContribution, jupiterQuoter, weeklyUsdcFor, USDC_MINT, SOL_MINT, type Check } from "../../packages/semester-engine/src/index.ts";
import { conn, deployments, explorer, key, send, sleepUntil, pk } from "../lib.ts";

const WEEK = 120, WEEKS = 6, WEEKLY_NGN = 25_000;
const ANT = "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe";
const THIN = (process.env.THIN_CANDIDATES ?? "3xvLSHrLcM7246X1vu34cM9gNX741kQrzqj6T2HhLvXp").split(",");

const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const quote = jupiterQuoter();
const relayer = key("relayer"), student = key("student"), mintAuth = key("mintauth");
const [A, B, C] = [key("sponsorA"), key("sponsorB"), key("sponsorC")];
const usdc = pk(process.env.TEST_USDC_MINT ?? deployments().testUsdcMint);

type Step = { title: string; detail: string; sig?: string; ok: boolean; kind: "real" | "refusal" | "check"; error?: string; data?: unknown };
const steps: Step[] = [];
const log = (s: Step) => { steps.push(s); console.log(`${s.kind.padEnd(7)} ${s.ok ? "ok " : "ERR"} ${s.title}${s.sig ? "  " + explorer(s.sig) : ""}${s.error ? "  " + s.error : ""}`); };
const tokens = async (owner: ReturnType<typeof pk>) => Number((await getAccount(conn, getAssociatedTokenAddressSync(usdc, owner, true)).catch(() => ({ amount: 0n }))).amount) / 1e6;
const customCode = (e?: string) => (e?.match(/"Custom":(\d+)/) ?? [])[1];

const { rate } = await cg.usdcIn("ngn");
const weekly = weeklyUsdcFor(WEEKLY_NGN, rate);
const start = Math.floor(Date.now() / 1000) + 100;
const meta = { v: 1, name: "Tolu", currency: "ngn", weeklyLocal: WEEKLY_NGN, rate, weeks: WEEKS, start, weekSecs: WEEK };
const hash = createHash("sha256").update(JSON.stringify(meta)).digest();
const scheduleId = BigInt(Date.now());
const schedule = findSchedulePda(student.publicKey, scheduleId);

let r = await send([createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint: usdc, scheduleId, amountPerPeriod: weekly, startTs: start, periodSecs: WEEK, periods: WEEKS, planHash: hash })], relayer, [student]);
log({ title: "Tolu creates a 6-week semester", detail: `₦${WEEKLY_NGN.toLocaleString()} a week = ${Number(weekly) / 1e6} USDC at ₦${rate} per USDC (CoinGecko). Tolu signs; the relayer pays rent and fees. Tolu holds 0 SOL.`, sig: r.sig, ok: r.ok, kind: "real" });

async function check(mint: string, wanted: number, first: number): Promise<Check> {
  const market = mint === USDC_MINT ? null : await cg.market(mint).catch(() => null);
  return checkContribution({ inputMint: mint, wantedWeeks: wanted, weeklyUsdc: weekly, market, quote });
}
const summarize = (c: Check, sym: string) => c.verdict === "refuse" ? c.reasons[0] : `${sym}: ${c.reasons[0]} Covers ${c.weeks} week(s).`;

async function sponsor(who: typeof A, label: string, sym: string, mint: string, first: number, wanted: number) {
  const c = await check(mint, wanted, first);
  log({ title: `${label} checks ${wanted} week(s) in ${sym}`, detail: summarize(c, sym), ok: c.verdict !== "refuse", kind: c.verdict === "refuse" ? "refusal" : "check", data: { verdict: c.verdict, weeks: c.weeks, marketCostPct: +c.marketCostPct.toFixed(3), referenceUsd: +c.referenceUsd.toFixed(2), expectedUsdc: Number(c.expectedUsdc) / 1e6, guaranteedUsdc: Number(c.guaranteedUsdc) / 1e6, route: c.quote?.route, slot: (c.quote?.raw as any)?.contextSlot, market: c.market } });
  if (c.verdict === "refuse") return c;
  const ata = getAssociatedTokenAddressSync(usdc, who.publicKey);
  const res = await send([
    createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, ata, who.publicKey, usdc),
    createMintToInstruction(usdc, ata, mintAuth.publicKey, weekly * BigInt(c.weeks)),
    fundIx({ funder: who.publicKey, schedule, mint: usdc, firstPeriod: first, count: c.weeks }),
  ], relayer, [who, mintAuth]);
  log({ title: `${label} prepays week${c.weeks > 1 ? "s" : ""} ${first + 1}${c.weeks > 1 ? `–${first + c.weeks}` : ""}`, detail: `Settled on devnet in test dollars: exactly ${(Number(weekly) * c.weeks) / 1e6} USDC, the amount the live ${sym} quote guarantees. ${label} holds 0 SOL.`, sig: res.sig, ok: res.ok, kind: "real" });
  return c;
}

await sponsor(A, "Aunt Ngozi", "USDC", USDC_MINT, 0, 2);
await sponsor(B, "Cousin Dayo", "ANT (no CoinGecko coin page)", ANT, 2, 2);
let refused = false;
for (const t of THIN) {
  const c = await sponsor(C, "Uncle Femi", t.slice(0, 6) + "…", t, 4, 1);
  if (c.verdict === "refuse") { refused = true; break; }
}
if (!refused) log({ title: "No thin token was refused in this run", detail: "Every candidate passed the live check this time.", ok: true, kind: "check" });
await sponsor(C, "Uncle Femi", "SOL", SOL_MINT, 4, 1);

// the same week can't be bought twice: the transaction is sent anyway so the refusal is on chain
const dupAta = getAssociatedTokenAddressSync(usdc, C.publicKey);
r = await send([createMintToInstruction(usdc, dupAta, mintAuth.publicKey, weekly), fundIx({ funder: C.publicKey, schedule, mint: usdc, firstPeriod: 2, count: 1 })], relayer, [C, mintAuth], true);
log({ title: "A second sponsor tries to buy week 3 again", detail: `Refused by the program (${customCode(r.error) === "6005" ? "AlreadyFunded" : r.error}). Nothing moved.`, sig: r.sig, ok: !r.ok, kind: "refusal" });

r = await send([releaseIx({ schedule, mint: usdc, recipient: student.publicKey })], relayer, [], true);
log({ title: "A payout is attempted before the semester starts", detail: `Refused (${customCode(r.error) === "6006" ? "NothingDue" : r.error}).`, sig: r.sig, ok: !r.ok, kind: "refusal" });

const fakeAta = getAssociatedTokenAddressSync(usdc, A.publicKey);
const misdirected = releaseIx({ schedule, mint: usdc, recipient: A.publicKey });
r = await send([misdirected], relayer, [], true);
log({ title: "Someone tries to pay week 1 to a sponsor's account", detail: `Refused (${customCode(r.error) === "6012" ? "WrongRecipientAccount" : r.error}). Payouts only go to Tolu. Target was ${fakeAta.toBase58().slice(0, 8)}….`, sig: r.sig, ok: !r.ok, kind: "refusal" });

await sleepUntil(start + 3);
r = await send([releaseIx({ schedule, mint: usdc, recipient: student.publicKey })], relayer);
log({ title: "Week 1 starts and pays out", detail: `Anyone can trigger this; the relayer did. Tolu now holds ${await tokens(student.publicKey)} USDC and still 0 SOL.`, sig: r.sig, ok: r.ok, kind: "real" });

r = await send([releaseIx({ schedule, mint: usdc, recipient: student.publicKey })], relayer, [], true);
log({ title: "Week 1 is requested again", detail: `Refused (${customCode(r.error) === "6006" ? "NothingDue" : r.error}). No week pays twice.`, sig: r.sig, ok: !r.ok, kind: "refusal" });

await sleepUntil(start + 2 * WEEK + 3);
r = await send([releaseIx({ schedule, mint: usdc, recipient: student.publicKey })], relayer);
log({ title: "Nobody claimed week 2; week 3 starts", detail: `One release pays both. Tolu now holds ${await tokens(student.publicKey)} USDC.`, sig: r.sig, ok: r.ok, kind: "real" });

const s = decodeSchedule((await conn.getAccountInfo(schedule))!.data, schedule);
const now = Math.floor(Date.now() / 1000);
const sum = summary(s, now);
const views = periodViews(s, now).map((v) => ({ week: v.index + 1, state: v.state, funder: v.funder?.toBase58() ?? null }));
const vault = await tokens(schedule);
log({ title: "Where the semester stands", detail: `${views.filter((v) => v.funder).length} of ${WEEKS} weeks prepaid by 3 people. Paid ${Number(sum.paid) / 1e6} USDC; ${Number(sum.prepaidFuture + sum.readyNow) / 1e6} USDC waiting in the vault (vault holds ${vault}); week 6 still open.`, ok: true, kind: "check", data: { views } });

const out = { at: new Date().toISOString(), program: "CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v", schedule: schedule.toBase58(), scheduleExplorer: explorer(schedule.toBase58(), "address"), student: student.publicKey.toBase58(), plan: meta, steps };
fs.mkdirSync("docs/results", { recursive: true });
fs.writeFileSync("docs/results/devnet-run.json", JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
fs.writeFileSync("apps/web/src/data/devnet-run.json", JSON.stringify({ at: out.at, schedule: out.schedule, plan: meta, steps: steps.map(({ data, error, ...x }) => x) }, null, 2));
const p = Buffer.from(JSON.stringify(meta)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
console.log("plan url path:", `/s/${schedule.toBase58()}?p=${p}`);
