import { PublicKey } from "@solana/web3.js";
import { decodeSchedule, openRun } from "allot-sdk";
import { checkContribution, jupiterQuoter, USDC_MINT } from "semester-engine";
import { connection, coingecko } from "@/lib/server";

/** Re-runs the live check on the server for the weeks still open; the client's numbers are never trusted. */
export async function runCheck(scheduleAddr: string, mint: string, firstPeriod: number, wanted: number) {
  const info = await connection.getAccountInfo(new PublicKey(scheduleAddr));
  if (!info) throw new Error("Plan not found");
  const s = decodeSchedule(info.data);
  const run = openRun(s, Math.floor(Date.now() / 1000), firstPeriod);
  if (!run || run.first !== firstPeriod) throw new Error("That week was just taken. Pick another.");
  const market = mint === USDC_MINT ? null : await coingecko().market(mint).catch(() => null);
  const check = await checkContribution({ inputMint: mint, wantedWeeks: Math.min(wanted, run.count), weeklyUsdc: s.amountPerPeriod, market, quote: jupiterQuoter() });
  return { check, schedule: s, checkedAt: Math.floor(Date.now() / 1000) };
}
