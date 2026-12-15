import { PublicKey } from "@solana/web3.js";
import { ALLOT_PROGRAM_ID, decodeSchedule, openRun } from "semester-escrow";
import { checkContribution, jupiterQuoter, USDC_MINT } from "semester-engine";
import { connection, coingecko, testUsdc } from "@/lib/server";
import { Refusal, checkMeta } from "@/lib/guard";
import type { PlanMeta } from "@/lib/plan";

/** Loads a schedule only if it's a real escrow account for the demo's test USDC. */
export async function loadSchedule(address: PublicKey) {
  const info = await connection.getAccountInfo(address);
  if (!info || !info.owner.equals(ALLOT_PROGRAM_ID)) throw new Refusal(404, "That isn't a Semester plan on devnet.");
  const s = decodeSchedule(info.data, address);
  if (!s.mint.equals(testUsdc())) throw new Refusal(400, "That plan doesn't use the demo's settlement token.");
  return s;
}

/** Re-runs the live check on the server for weeks still open; the client's numbers are never trusted. */
export async function runCheck(address: PublicKey, mint: PublicKey, firstPeriod: number, wanted: number, meta: PlanMeta | null) {
  const s = await loadSchedule(address);
  checkMeta(meta, Buffer.from(s.planHash).toString("hex"));
  const run = openRun(s, Math.floor(Date.now() / 1000), firstPeriod);
  if (!run || run.first !== firstPeriod) throw new Refusal(409, "That week was just taken or has already started. Pick another.");
  const m = mint.toBase58();
  const market = m === USDC_MINT ? null : await coingecko().market(m).catch(() => null);
  const check = await checkContribution({ inputMint: m, wantedWeeks: Math.min(wanted, run.count), weeklyUsdc: s.amountPerPeriod, market, quote: jupiterQuoter() });
  return { check, schedule: s, checkedAt: Math.floor(Date.now() / 1000) };
}
