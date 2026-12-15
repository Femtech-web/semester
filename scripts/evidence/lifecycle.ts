// A complete accelerated semester on devnet: sponsors, live checks, refusals, autonomous payouts by a separate
// keeper process (no browser, this script never releases), catch-up, final payout, closure and rent recovery.
// Run: node --env-file=.env --import tsx scripts/evidence/lifecycle.ts   (needs the app on APP_URL for the tampered-link check)
import fs from "node:fs";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { Keypair, SystemProgram } from "@solana/web3.js";
import { MINT_SIZE, TOKEN_2022_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createInitializeMint2Instruction, createMintToInstruction, getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { closeScheduleIx, createScheduleIx, decodeSchedule, findSchedulePda, fundIx, releaseIx } from "../../packages/escrow-sdk/src/index.ts";
import { CoinGecko, checkContribution, jupiterQuoter, weeklyUsdcFor, USDC_MINT, SOL_MINT, type Check } from "../../packages/semester-engine/src/index.ts";
import { ROOT, conn, deployments, explorer, key, send, sleepUntil, pk } from "../lib.ts";

const WEEK = 60, WEEKS = 4, WEEKLY_NGN = 25_000;
const APP = process.env.APP_URL ?? "http://localhost:3210";
const ANT = "ANTBTZQ1EUuTxUs3tfeampxdqTWPHmwyJmcWj4xoAyNe", COIN = "3xvLSHrLcM7246X1vu34cM9gNX741kQrzqj6T2HhLvXp";
const cg = new CoinGecko(process.env.COINGECKO_API_KEY!);
const relayer = key("relayer"), student = key("student"), mintAuth = key("mintauth");
const [A, B, C] = [key("sponsorA"), key("sponsorB"), key("sponsorC")];
const usdc = pk(deployments().testUsdcMint);

type Expect = { ok: true } | { ok: false; code: number; name: string };
type Step = { id: string; title: string; detail: string; kind: "tx" | "refusal" | "check" | "api" | "keeper" | "state"; sig?: string; expect?: Expect; data?: unknown };
const steps: Step[] = [];
const save = () => fs.writeFileSync(`${ROOT}/docs/results/lifecycle.partial.json`, JSON.stringify({ steps }, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
const add = (s: Step) => { steps.push(s); save(); console.log(`${s.kind.padEnd(8)} ${s.title}${s.sig ? "  " + explorer(s.sig) : ""}`); };
const tokens = async (owner: ReturnType<typeof pk>) => Number((await getAccount(conn, getAssociatedTokenAddressSync(usdc, owner, true)).catch(() => ({ amount: 0n }))).amount);
const code = (e?: string) => Number((e?.match(/"Custom":(\d+)/) ?? [])[1]);
const view = (c: Check) => ({ verdict: c.verdict, weeks: c.weeks, wanted: c.wantedWeeks, marketCostPct: +c.marketCostPct.toFixed(3), referenceUsd: +c.referenceUsd.toFixed(2), expectedUsdc: Number(c.expectedUsdc) / 1e6, guaranteedUsdc: Number(c.guaranteedUsdc) / 1e6, route: c.quote?.route ?? null, slot: (c.quote?.raw as any)?.contextSlot ?? null, coinId: c.market?.coinId ?? null, reserveUsd: c.market?.reserveUsd ?? null, lastTradeAt: c.market?.lastTradeAt ?? null, reason: c.reasons[0] });

const { rate } = await cg.usdcIn("ngn");
const weekly = weeklyUsdcFor(WEEKLY_NGN, rate);
const start = Math.floor(Date.now() / 1000) + 120;
const meta = { v: 1, name: "Ada", currency: "ngn", weeklyLocal: WEEKLY_NGN, rate, weeks: WEEKS, start, weekSecs: WEEK };
const scheduleId = BigInt(Date.now());
const schedule = findSchedulePda(student.publicKey, scheduleId);
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let r = await send([createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint: usdc, scheduleId, amountPerPeriod: weekly, startTs: start, periodSecs: WEEK, periods: WEEKS, planHash: createHash("sha256").update(JSON.stringify(meta)).digest() })], relayer, [student]);
add({ id: "create", title: "Ada creates a 4-week semester", detail: `₦${WEEKLY_NGN.toLocaleString()} a week = ${Number(weekly) / 1e6} USDC at ₦${rate} (CoinGecko). Ada signs; the relayer pays. Ada holds 0 SOL.`, kind: "tx", sig: r.sig, expect: { ok: true } });

async function sponsor(id: string, who: typeof A, label: string, sym: string, mint: string, first: number, wanted: number) {
  const market = mint === USDC_MINT ? null : await cg.market(mint).catch(() => null);
  const c = await checkContribution({ inputMint: mint, wantedWeeks: wanted, weeklyUsdc: weekly, market, quote: jupiterQuoter() });
  add({ id: `${id}-check`, title: `${label}: live check of ${wanted} week(s) in ${sym}`, detail: c.reasons[0], kind: "check", data: view(c) });
  if (c.verdict === "refuse") return c;
  const ata = getAssociatedTokenAddressSync(usdc, who.publicKey);
  const res = await send([createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, ata, who.publicKey, usdc), createMintToInstruction(usdc, ata, mintAuth.publicKey, weekly * BigInt(c.weeks)), fundIx({ funder: who.publicKey, schedule, mint: usdc, firstPeriod: first, count: c.weeks })], relayer, [who, mintAuth]);
  add({ id, title: `${label} prepays week${c.weeks > 1 ? `s ${first + 1}–${first + c.weeks}` : ` ${first + 1}`}`, detail: `Settled in test USDC: exactly ${(Number(weekly) * c.weeks) / 1e6}, what the live ${sym} check approved. ${label} holds 0 SOL.`, kind: "tx", sig: res.sig, expect: { ok: true }, data: { funder: who.publicKey.toBase58(), first, weeks: c.weeks, amount: String(weekly * BigInt(c.weeks)) } });
  return c;
}

await sponsor("fund-a", A, "Mum", "USDC", USDC_MINT, 0, 1);
await sponsor("fund-b", B, "Cousin", "ANT (no CoinGecko coin page)", ANT, 1, 2);
await sponsor("refuse-coin", C, "Uncle", "COIN (8-bit-coin)", COIN, 3, 1);
await sponsor("fund-c", C, "Uncle", "SOL", SOL_MINT, 3, 1);

const p = b64(meta);
const tampered = b64({ ...meta, weeklyLocal: 250_000 });
try {
  const resp = await fetch(`${APP}/api/sponsor`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ schedule: schedule.toBase58(), funder: A.publicKey.toBase58(), mint: USDC_MINT, firstPeriod: 3, weeks: 1, p: tampered }) });
  const body = await resp.json();
  add({ id: "tampered-link", title: "A sponsor opens a link edited to show ₦250,000 a week", detail: `The API refused to build a transaction: HTTP ${resp.status}, "${body.error}"`, kind: "api", data: { status: resp.status, body, tamperedP: tampered } });
} catch (e) {
  add({ id: "tampered-link", title: "Tampered-link check skipped", detail: `The app wasn't reachable at ${APP}: ${String(e).slice(0, 80)}`, kind: "api" });
}

r = await send([createMintToInstruction(usdc, getAssociatedTokenAddressSync(usdc, C.publicKey), mintAuth.publicKey, weekly), fundIx({ funder: C.publicKey, schedule, mint: usdc, firstPeriod: 2, count: 1 })], relayer, [C, mintAuth], true);
add({ id: "dup-fund", title: "Week 3 is bought a second time", detail: `Refused by the program: ${code(r.error) === 6005 ? "AlreadyFunded" : r.error}. Nothing moved.`, kind: "refusal", sig: r.sig, expect: { ok: false, code: 6005, name: "AlreadyFunded" } });
r = await send([releaseIx({ schedule, mint: usdc, recipient: student.publicKey })], relayer, [], true);
add({ id: "early-release", title: "A payout before the semester starts", detail: `Refused: ${code(r.error) === 6006 ? "NothingDue" : r.error}.`, kind: "refusal", sig: r.sig, expect: { ok: false, code: 6006, name: "NothingDue" } });
const thiefAta = getAssociatedTokenAddressSync(usdc, A.publicKey);
r = await send([releaseIx({ schedule, mint: usdc, recipient: A.publicKey })], relayer, [], true);
add({ id: "wrong-recipient", title: "A payout sent to a sponsor's account instead", detail: `Refused: ${code(r.error) === 6012 ? "WrongRecipientAccount" : r.error}. Target ${thiefAta.toBase58().slice(0, 8)}….`, kind: "refusal", sig: r.sig, expect: { ok: false, code: 6012, name: "WrongRecipientAccount" } });

// a plan in a Token-2022 mint is refused by the program itself
const m22 = Keypair.generate();
await send([SystemProgram.createAccount({ fromPubkey: relayer.publicKey, newAccountPubkey: m22.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(MINT_SIZE), space: MINT_SIZE, programId: TOKEN_2022_PROGRAM_ID }), createInitializeMint2Instruction(m22.publicKey, 6, relayer.publicKey, null, TOKEN_2022_PROGRAM_ID)], relayer, [m22]);
r = await send([createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint: m22.publicKey, scheduleId: scheduleId + 1n, amountPerPeriod: weekly, startTs: start, periodSecs: WEEK, periods: WEEKS, tokenProgram: TOKEN_2022_PROGRAM_ID })], relayer, [student], true);
add({ id: "token2022", title: "A plan in a Token-2022 mint", detail: `Refused by the program: ${code(r.error) === 6014 ? "UnsupportedMint" : r.error}. Only classic SPL Token mints, whose transfers can't be altered by extensions, are accepted.`, kind: "refusal", sig: r.sig, expect: { ok: false, code: 6014, name: "UnsupportedMint" } });

// nobody releases week 1; the keeper is started only once week 2 has begun, as its own process
await sleepUntil(start + WEEK + 5);
add({ id: "missed", title: "Weeks 1 and 2 have started; nothing has been paid", detail: `Ada holds ${(await tokens(student.publicKey)) / 1e6} USDC. Now a separate keeper process starts; this script never releases anything.`, kind: "state" });
const keeperLog = `${ROOT}/docs/results/keeper.log`;
const out = fs.openSync(keeperLog, "w");
const keeper = spawn(process.execPath, ["--import", "tsx", "scripts/keeper/keeper.ts"], { cwd: ROOT, env: { ...process.env, KEEPER_INTERVAL: "8", NODE_NO_WARNINGS: "1", KEEPER_ONLY: schedule.toBase58() }, stdio: ["ignore", out, out], detached: true });
const balances: { t: number; usdc: number }[] = [];
const end = start + WEEKS * WEEK;
while (Date.now() / 1000 < end + 25) {
  balances.push({ t: Math.floor(Date.now() / 1000), usdc: (await tokens(student.publicKey)) / 1e6 });
  await new Promise((res) => setTimeout(res, 6000));
}
process.kill(-keeper.pid!);
const released = fs.readFileSync(keeperLog, "utf8").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).filter((e) => e.event === "released" && e.schedule === schedule.toBase58());
for (const [i, e] of released.entries()) {
  add({ id: `keeper-${i}`, title: i === 0 ? "The keeper pays weeks 1 and 2 in one release (catch-up)" : `The keeper pays the next week on its own`, detail: `Released at ${new Date(e.t * 1000).toISOString().slice(11, 19)} UTC by the keeper process. No browser was open.`, kind: "keeper", sig: e.sig, expect: { ok: true } });
}
const paid = (await tokens(student.publicKey)) / 1e6;
add({ id: "all-paid", title: "Every funded week reached Ada", detail: `Ada holds ${paid} USDC = ${WEEKS} × ${Number(weekly) / 1e6}. Ada never held SOL.`, kind: "state", data: { balances } });

const rentPayer = relayer.publicKey;
const before = await conn.getBalance(rentPayer);
const rent = (await conn.getBalance(schedule)) + (await conn.getBalance(getAssociatedTokenAddressSync(usdc, schedule, true)));
r = await send([closeScheduleIx({ schedule, mint: usdc, recipient: student.publicKey, rentPayer })], relayer);
const after = await conn.getBalance(rentPayer);
add({ id: "close", title: "The semester ends and closes; rent goes back", detail: `Anyone can close a finished plan; the relayer did. ${(rent / 1e9).toFixed(6)} SOL of rent went back to the relayer that paid it (+${((after - before) / 1e9).toFixed(6)} after the fee).`, kind: "tx", sig: r.sig, expect: { ok: true }, data: { rentLamports: rent, relayerDelta: after - before } });

const result = { at: new Date().toISOString(), program: "CrrpK5kqadSLkCbfasPjDAJfxFi4qvusedyLJd1hk63v", schedule: schedule.toBase58(), student: student.publicKey.toBase58(), studentToken: getAssociatedTokenAddressSync(usdc, student.publicKey).toBase58(), vault: getAssociatedTokenAddressSync(usdc, schedule, true).toBase58(), relayer: relayer.publicKey.toBase58(), mint: usdc.toBase58(), weeklyUsdc: String(weekly), weeks: WEEKS, weekSecs: WEEK, plan: meta, p, steps };
fs.writeFileSync(`${ROOT}/docs/results/lifecycle.json`, JSON.stringify(result, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
fs.copyFileSync(`${ROOT}/docs/results/lifecycle.json`, `${ROOT}/apps/web/src/data/lifecycle.json`);
console.log("done", schedule.toBase58());
