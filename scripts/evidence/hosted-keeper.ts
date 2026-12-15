// Proves hosted payouts: a plan with 5-minute weeks is funded, then this script only watches the chain.
// Releases come from the deployed app's /api/keeper, called by the GitHub Actions schedule. No browser, no local keeper.
// Run: APP_URL=https://semester-eta.vercel.app node --env-file=.env --import tsx scripts/evidence/hosted-keeper.ts
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { createScheduleIx, findSchedulePda, fundIx } from "../../packages/escrow-sdk/src/index.ts";
import { CoinGecko, weeklyUsdcFor } from "../../packages/semester-engine/src/index.ts";
import { ROOT, conn, deployments, explorer, key, send, pk } from "../lib.ts";

const APP = process.env.APP_URL ?? "https://semester-eta.vercel.app";
const WEEK = 300, WEEKS = 4;
const relayer = key("relayer"), student = key("student"), mintAuth = key("mintauth");
const usdc = pk(deployments().testUsdcMint);
const { rate } = await new CoinGecko(process.env.COINGECKO_API_KEY!).usdcIn("ngn");
const weekly = weeklyUsdcFor(25_000, rate);
const start = Math.floor(Date.now() / 1000) + 60;
const meta = { v: 1, name: "Bisi", currency: "ngn", weeklyLocal: 25_000, rate, weeks: WEEKS, start, weekSecs: WEEK };
const scheduleId = BigInt(Date.now());
const schedule = findSchedulePda(student.publicKey, scheduleId);
const studentAta = getAssociatedTokenAddressSync(usdc, student.publicKey).toBase58();
const out: any = { at: new Date().toISOString(), app: APP, schedule: schedule.toBase58(), student: student.publicKey.toBase58(), relayer: relayer.publicKey.toBase58(), weeklyUsdc: String(weekly), weekSecs: WEEK, weeks: WEEKS, start, setup: [], releases: [], duplicate: null, runs: [] };
const save = () => fs.writeFileSync(`${ROOT}/docs/results/${process.env.OUT ?? "hosted-keeper.json"}`, JSON.stringify(out, null, 2));

let r = await send([createScheduleIx({ payer: relayer.publicKey, recipient: student.publicKey, mint: usdc, scheduleId, amountPerPeriod: weekly, startTs: start, periodSecs: WEEK, periods: WEEKS, planHash: createHash("sha256").update(JSON.stringify(meta)).digest() })], relayer, [student]);
out.setup.push({ step: "create", sig: r.sig, ok: r.ok });
for (const [who, first, count] of [[key("sponsorA"), 0, 2], [key("sponsorB"), 2, 2]] as const) {
  const ata = getAssociatedTokenAddressSync(usdc, who.publicKey);
  r = await send([createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, ata, who.publicKey, usdc), createMintToInstruction(usdc, ata, mintAuth.publicKey, weekly * BigInt(count)), fundIx({ funder: who.publicKey, schedule, mint: usdc, firstPeriod: first, count })], relayer, [who, mintAuth]);
  out.setup.push({ step: `fund weeks ${first + 1}-${first + count}`, sig: r.sig, ok: r.ok });
}
save();
console.log("plan", schedule.toBase58(), "weeks start", new Date(start * 1000).toISOString());

const seen = new Set<string>();
const deadline = start + WEEKS * WEEK + 20 * 60;
while (Date.now() / 1000 < deadline && out.releases.reduce((n: number, x: any) => n + x.weeks, 0) < WEEKS) {
  const sigs = await conn.getSignaturesForAddress(schedule, { limit: 50 }).catch(() => []);
  for (const s of sigs.reverse()) {
    if (seen.has(s.signature) || s.err) continue;
    seen.add(s.signature);
    const t = await conn.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!t) { seen.delete(s.signature); continue; }
    const find = (l: any[] | null | undefined) => (l ?? []).find((b) => b.owner === student.publicKey.toBase58() && b.mint === usdc.toBase58());
    const delta = BigInt(find(t.meta?.postTokenBalances)?.uiTokenAmount.amount ?? "0") - BigInt(find(t.meta?.preTokenBalances)?.uiTokenAmount.amount ?? "0");
    if (delta <= 0n) continue;
    const m = t.transaction.message;
    const signers = m.staticAccountKeys.slice(0, m.header.numRequiredSignatures).map((k) => k.toBase58());
    const rel = { sig: s.signature, blockTime: t.blockTime, lateBySec: (t.blockTime ?? 0) - (start + Math.floor(((t.blockTime ?? 0) - start) / WEEK) * WEEK), weeks: Number(delta / weekly), usdc: Number(delta) / 1e6, signers, studentSigned: signers.includes(student.publicKey.toBase58()) };
    out.releases.push(rel);
    console.log(`released ${rel.weeks} week(s) at ${new Date((rel.blockTime ?? 0) * 1000).toISOString().slice(11, 19)} by ${signers.join(",").slice(0, 10)}… ${explorer(rel.sig)}`);
    if (!out.duplicate) {
      const d = await fetch(`${APP}/api/release`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ schedule: schedule.toBase58() }) });
      out.duplicate = { status: d.status, body: await d.json().catch(() => ({})), note: "asked the hosted app to release again right after a payout" };
      console.log("duplicate release request:", out.duplicate.status, out.duplicate.body.error);
    }
    save();
  }
  await new Promise((res) => setTimeout(res, 20_000));
}
try {
  out.runs = JSON.parse(execSync("gh run list --workflow keeper.yml --limit 20 --json databaseId,createdAt,conclusion,event,url", { encoding: "utf8" }));
} catch (e) { out.runs = [{ error: String(e).slice(0, 120) }]; }
out.studentAta = studentAta;
save();
console.log("done", out.releases.length, "releases");
